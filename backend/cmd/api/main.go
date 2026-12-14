package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/dlms-project/dlms/backend/internal/api"
	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/circulation"
	"github.com/dlms-project/dlms/backend/internal/concepts/ebook"
	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/readinglist"
	"github.com/dlms-project/dlms/backend/internal/concepts/reservation"
	"github.com/dlms-project/dlms/backend/internal/concepts/review"
	"github.com/dlms-project/dlms/backend/internal/concepts/session"
	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
	"github.com/dlms-project/dlms/backend/internal/db"
	"github.com/dlms-project/dlms/backend/internal/integrations"
	"github.com/dlms-project/dlms/backend/internal/syncs"
	"github.com/dlms-project/dlms/backend/migrations"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	port := envOr("PORT", "8080")
	dbURL := os.Getenv("DATABASE_URL")
	frontendOrigin := envOr("FRONTEND_ORIGIN", "http://localhost:3000")
	cookieSecure := envOr("COOKIE_SECURE", "false") == "true"
	trustProxy := envOr("TRUST_PROXY", "false") == "true"
	sessionHours := envInt("SESSION_TTL_HOURS", 168)
	rateLimit := envInt("RATE_LIMIT_PER_MIN", 120)
	authRateLimit := envInt("AUTH_RATE_LIMIT_PER_MIN", 20)
	openAPIPath := envOr("OPENAPI_SPEC_PATH", "../docs/openapi.yaml")

	if dbURL == "" {
		logger.Error("DATABASE_URL is required (use a postgres:// URL or 'memory' for local preview)")
		os.Exit(1)
	}

	ttl := time.Duration(sessionHours) * time.Hour
	var svc *syncs.Services
	var healthCheck func() error

	if dbURL == "memory" {
		logger.Warn("starting in local in-memory preview mode with demo seed data")
		svc = &syncs.Services{
			Identity:     identity.New(identity.NewMemoryStore()),
			Session:      session.New(session.NewMemoryStore(), ttl),
			Catalog:      catalog.New(catalog.NewMemoryStore()),
			Circulation:  circulation.New(circulation.NewMemoryStore()),
			Reservation:  reservation.New(reservation.NewMemoryStore()),
			Review:       review.New(review.NewMemoryStore()),
			ReadingList:  readinglist.New(readinglist.NewMemoryStore()),
			Verification: verification.New(verification.NewMemoryStore()),
			Ebook:        ebook.New(ebook.NewMemoryStore()),
			Notifier:     integrations.NewLogNotifier(logger),
		}
		if err := syncs.SeedDemoData(ctx, svc, logger); err != nil {
			logger.Error("failed to seed in-memory demo data", "error", err)
			os.Exit(1)
		}
		healthCheck = func() error { return nil }
	} else {
		pool, err := db.OpenPool(ctx, dbURL)
		if err != nil {
			logger.Error("failed to connect to PostgreSQL", "error", err)
			os.Exit(1)
		}
		defer pool.Close()

		if err := db.RunMigrations(ctx, pool, migrations.FS, "."); err != nil {
			logger.Error("failed to run migrations", "error", err)
			os.Exit(1)
		}
		logger.Info("database migrations applied")

		svc = &syncs.Services{
			Identity:     identity.New(identity.NewPGStore(pool)),
			Session:      session.New(session.NewPGStore(pool), ttl),
			Catalog:      catalog.New(catalog.NewPGStore(pool)),
			Circulation:  circulation.New(circulation.NewPGStore(pool)),
			Reservation:  reservation.New(reservation.NewPGStore(pool)),
			Review:       review.New(review.NewPGStore(pool)),
			ReadingList:  readinglist.New(readinglist.NewPGStore(pool)),
			Verification: verification.New(verification.NewPGStore(pool)),
			Ebook:        ebook.New(ebook.NewPGStore(pool)),
			Notifier:     integrations.NewLogNotifier(logger),
		}
		healthCheck = func() error {
			hCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			return pool.Ping(hCtx)
		}
	}

	srv := api.NewServer(svc, api.Config{
		FrontendOrigin:  frontendOrigin,
		CookieSecure:    cookieSecure,
		TrustProxy:      trustProxy,
		SessionTTL:      ttl,
		RateLimitPerMin: rateLimit,
		AuthRatePerMin:  authRateLimit,
		OpenAPISpecPath: openAPIPath,
		HealthCheck:     healthCheck,
	})

	httpServer := &http.Server{
		Addr:              ":" + port,
		Handler:           srv,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      20 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	// Release ready holds whose 48-hour claim window has passed, so the set-aside
	// copy moves on to the next member (or back to the shelf) even when nobody
	// happens to open the reservations page.
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if n, err := svc.ExpireStaleHolds(ctx); err != nil {
					logger.Error("expire stale holds failed", "error", err)
				} else if n > 0 {
					logger.Info("expired stale holds", "count", n)
				}
			}
		}
	}()

	go func() {
		logger.Info("DLMS API listening", "port", port)
		if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server error", "error", err)
			stop()
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := httpServer.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "error", err)
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envInt(key string, fallback int) int {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}
