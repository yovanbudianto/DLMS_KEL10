package main

import (
	"context"
	"log/slog"
	"os"
	"time"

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
	logger := slog.New(slog.NewTextHandler(os.Stdout, nil))
	ctx := context.Background()

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		logger.Error("DATABASE_URL is required")
		os.Exit(1)
	}

	pool, err := db.OpenPool(ctx, dbURL)
	if err != nil {
		logger.Error("failed to open database", "error", err)
		os.Exit(1)
	}
	defer pool.Close()

	if err := db.RunMigrations(ctx, pool, migrations.FS, "."); err != nil {
		logger.Error("failed to apply migrations", "error", err)
		os.Exit(1)
	}

	svc := &syncs.Services{
		Identity:     identity.New(identity.NewPGStore(pool)),
		Session:      session.New(session.NewPGStore(pool), 7*24*time.Hour),
		Catalog:      catalog.New(catalog.NewPGStore(pool)),
		Circulation:  circulation.New(circulation.NewPGStore(pool)),
		Reservation:  reservation.New(reservation.NewPGStore(pool)),
		Review:       review.New(review.NewPGStore(pool)),
		ReadingList:  readinglist.New(readinglist.NewPGStore(pool)),
		Verification: verification.New(verification.NewPGStore(pool)),
		Ebook:        ebook.New(ebook.NewPGStore(pool)),
		Notifier:     integrations.NewLogNotifier(logger),
	}

	if err := syncs.SeedDemoData(ctx, svc, logger); err != nil {
		logger.Error("seed failed", "error", err)
		os.Exit(1)
	}
}
