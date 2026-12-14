package api

import (
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"

	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/circulation"
	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/readinglist"
	"github.com/dlms-project/dlms/backend/internal/concepts/reservation"
	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
	"github.com/dlms-project/dlms/backend/internal/syncs"
)

type Config struct {
	FrontendOrigin  string
	CookieSecure    bool
	TrustProxy      bool
	SessionTTL      time.Duration
	RateLimitPerMin int
	AuthRatePerMin  int
	OpenAPISpecPath string
	HealthCheck     func() error
}

type Server struct {
	syncs       *syncs.Services
	cfg         Config
	router      chi.Router
	authLimiter *ipRateLimiter
	apiLimiter  *ipRateLimiter
}

func NewServer(svc *syncs.Services, cfg Config) *Server {
	if cfg.SessionTTL <= 0 {
		cfg.SessionTTL = 7 * 24 * time.Hour
	}
	if cfg.RateLimitPerMin <= 0 {
		cfg.RateLimitPerMin = 120
	}
	if cfg.AuthRatePerMin <= 0 {
		cfg.AuthRatePerMin = 20
	}

	s := &Server{
		syncs:       svc,
		cfg:         cfg,
		authLimiter: newIPRateLimiter(cfg.AuthRatePerMin, time.Minute, cfg.TrustProxy),
		apiLimiter:  newIPRateLimiter(cfg.RateLimitPerMin, time.Minute, cfg.TrustProxy),
	}
	s.router = s.buildRouter()
	return s
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.router.ServeHTTP(w, r)
}

func (s *Server) buildRouter() chi.Router {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(15 * time.Second))
	r.Use(securityHeadersMiddleware)
	r.Use(corsMiddleware(s.cfg.FrontendOrigin))

	r.Get("/healthz", s.handleHealthz)
	r.Get("/docs", s.handleDocsUI)
	r.Get("/docs/openapi.yaml", s.handleOpenAPISpec)

	r.Route("/api/v1", func(r chi.Router) {
		r.Use(s.apiLimiter.middleware)

		// Auth endpoints (rate-limited for login/register/password reset)
		r.Group(func(r chi.Router) {
			r.Use(s.authLimiter.middleware)
			r.Post("/auth/register", s.handleRegister)
			r.Post("/auth/login", s.handleLogin)
			r.Post("/auth/forgot-password", s.handleForgotPassword)
			r.Post("/auth/reset-password", s.handleResetPassword)
		})

		// Public read endpoints (with optional session for viewer context)
		r.Group(func(r chi.Router) {
			r.Use(s.optionalAuthMiddleware)
			r.Get("/books", s.handleListBooks)
			r.Get("/books/{id}", s.handleGetBookDetail)
			r.Get("/books/{id}/reviews", s.handleListBookReviews)
			r.Get("/tags", s.handleListTags)
		})

		// Authenticated endpoints (member, librarian, admin)
		r.Group(func(r chi.Router) {
			r.Use(s.requireAuthMiddleware)

			r.Post("/auth/logout", s.handleLogout)
			r.Get("/auth/me", s.handleGetMe)
			r.Patch("/auth/me", s.handleUpdateMe)
			r.Get("/dashboard", s.handleGetDashboard)

			// Password change: authenticated and rate-limited like login.
			r.Group(func(r chi.Router) {
				r.Use(s.authLimiter.middleware)
				r.Post("/auth/password", s.handleChangePassword)
			})

			// E-book: read online (verified members, librarians, admins)
			r.Get("/books/{id}/ebook", s.handleReadEbook)

			// Identity verification (member side)
			r.Get("/verification/me", s.handleGetMyVerification)
			r.Post("/verification/me", s.handleResubmitVerification)

			// Circulation
			r.Get("/loans", s.handleListLoans)
			r.Post("/loans", s.handleBorrowBook)
			r.Post("/loans/{id}/renew", s.handleRenewLoan)

			// Reservations
			r.Get("/reservations", s.handleListReservations)
			r.Post("/reservations", s.handlePlaceReservation)
			r.Post("/reservations/{id}/cancel", s.handleCancelReservation)
			r.Post("/reservations/{id}/claim", s.handleClaimReservation)

			// Reviews
			r.Post("/books/{id}/reviews", s.handleSubmitReview)
			r.Delete("/reviews/{id}", s.handleDeleteReview)

			// Reading Lists
			r.Get("/lists", s.handleListReadingLists)
			r.Post("/lists", s.handleCreateReadingList)
			r.Get("/lists/{id}", s.handleGetReadingListDetail)
			r.Patch("/lists/{id}", s.handleUpdateReadingList)
			r.Delete("/lists/{id}", s.handleDeleteReadingList)
			r.Post("/lists/{id}/items", s.handleAddReadingListItem)
			r.Delete("/lists/{id}/items/{bookId}", s.handleRemoveReadingListItem)

			// Librarian & Admin endpoints
			r.Group(func(r chi.Router) {
				r.Use(requireRoles(identity.RoleLibrarian, identity.RoleAdmin))
				r.Post("/books", s.handleCreateBook)
				r.Patch("/books/{id}", s.handleUpdateBook)
				r.Delete("/books/{id}", s.handleDeleteBook)
				r.Post("/tags", s.handleCreateTag)
				r.Put("/books/{id}/tags", s.handleSetBookTags)
				r.Post("/loans/{id}/handover", s.handleConfirmHandover)
				r.Post("/loans/{id}/reject", s.handleRejectLoan)
				r.Post("/loans/{id}/return", s.handleReturnBook)
				r.Post("/loans/{id}/incident", s.handleRecordIncident)
				r.Patch("/loans/{id}/compensation", s.handleSettleCompensation)
				r.Get("/staff/overview", s.handleStaffOverview)
				r.Put("/books/{id}/ebook", s.handleUploadEbook)
				r.Delete("/books/{id}/ebook", s.handleDeleteEbook)
				r.Get("/verifications", s.handleListVerifications)
				r.Get("/verifications/{id}/document", s.handleVerificationDocument)
				r.Post("/verifications/{id}/approve", s.handleApproveVerification)
				r.Post("/verifications/{id}/reject", s.handleRejectVerification)
			})

			// Admin-only endpoints
			r.Group(func(r chi.Router) {
				r.Use(requireRoles(identity.RoleAdmin))
				r.Get("/users", s.handleListUsers)
				r.Get("/reports/summary", s.handleReportSummary)
				r.Get("/reports/loans.csv", s.handleReportLoansCSV)
				r.Patch("/users/{id}/role", s.handleUpdateUserRole)
				r.Patch("/users/{id}/status", s.handleUpdateUserStatus)
			})
		})
	})

	return r
}

func (s *Server) handleHealthz(w http.ResponseWriter, _ *http.Request) {
	if s.cfg.HealthCheck != nil {
		if err := s.cfg.HealthCheck(); err != nil {
			writeError(w, http.StatusServiceUnavailable, "unhealthy", "database unavailable")
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "service": "dlms-api"})
}

func (s *Server) handleDocsUI(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>DLMS OpenAPI Documentation</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #f7f4ee; color: #1b1d1a; }
    header { padding: 16px 24px; background: #1e4d3b; color: #fffdf9; display: flex; justify-content: space-between; align-items: center; }
    a { color: #fffdf9; }
    main { max-width: 960px; margin: 24px auto; padding: 0 24px; }
    pre { background: #fffdf9; border: 1px solid #d8d1c5; padding: 16px; overflow: auto; border-radius: 6px; font-size: 13px; }
  </style>
</head>
<body>
  <header>
    <strong>DLMS REST API: OpenAPI 3.0</strong>
    <a href="/docs/openapi.yaml">Download openapi.yaml</a>
  </header>
  <main>
    <p>Specification served from <code>/docs/openapi.yaml</code>.</p>
    <pre id="spec">Loading OpenAPI specification...</pre>
  </main>
  <script>
    fetch('/docs/openapi.yaml').then(r => r.text()).then(t => {
      document.getElementById('spec').textContent = t;
    }).catch(() => {
      document.getElementById('spec').textContent = 'Failed to load OpenAPI specification.';
    });
  </script>
</body>
</html>`))
}

func (s *Server) handleOpenAPISpec(w http.ResponseWriter, _ *http.Request) {
	path := s.cfg.OpenAPISpecPath
	if path == "" {
		path = "../docs/openapi.yaml"
	}
	data, err := os.ReadFile(path)
	if err != nil {
		writeError(w, http.StatusNotFound, "spec_not_found", "OpenAPI specification file not found")
		return
	}
	w.Header().Set("Content-Type", "application/yaml; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email          string `json:"email"`
		FullName       string `json:"full_name"`
		Password       string `json:"password"`
		DocumentType   string `json:"document_type"`
		DocumentNumber string `json:"document_number"`
		Institution    string `json:"institution"`
		DocumentImage  string `json:"document_image"`
	}
	if err := decodeJSONLimit(w, r, &req, MaxUploadBodyBytes); err != nil {
		writeDomainError(w, err)
		return
	}
	img, err := decodeImagePayload(req.DocumentImage)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	res, err := s.syncs.RegisterUser(r.Context(), syncs.RegisterInput{
		Email: req.Email, FullName: req.FullName, Password: req.Password,
		Document: verification.Submission{
			DocType: verification.DocType(req.DocumentType), DocNumber: req.DocumentNumber,
			Institution: req.Institution, Image: img,
		},
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	s.setSessionCookies(w, res.RawToken, res.CSRFToken)
	writeJSON(w, http.StatusCreated, res)
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	res, err := s.syncs.LoginUser(r.Context(), req.Email, req.Password)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	s.setSessionCookies(w, res.RawToken, res.CSRFToken)
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleForgotPassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	rawToken, expiresAt, found, err := s.syncs.RequestPasswordReset(r.Context(), req.Email)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	resp := map[string]any{
		"message": "If an active account exists for that email, password reset instructions have been prepared.",
	}
	if found {
		slog.Info("password reset requested", "email", req.Email, "expires_at", expiresAt.Format(time.RFC3339))
		if !s.cfg.CookieSecure {
			// Local development mode without SMTP: return token so the reset flow can be completed in-browser.
			resp["dev_reset_token"] = rawToken
			resp["expires_at"] = expiresAt.Format(time.RFC3339)
		}
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleResetPassword(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Token       string `json:"token"`
		NewPassword string `json:"new_password"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	if err := s.syncs.ResetPassword(r.Context(), req.Token, req.NewPassword); err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	_ = s.syncs.LogoutUser(r.Context(), actor.RawToken)
	s.clearSessionCookies(w)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleGetMe(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	writeJSON(w, http.StatusOK, syncs.AuthResult{
		User:      actor.User,
		CSRFToken: actor.Session.CSRFToken,
	})
}

func (s *Server) handleUpdateMe(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	var req struct {
		FullName string `json:"full_name"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	u, err := s.syncs.Identity.UpdateProfile(r.Context(), actor.User.ID, req.FullName)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func (s *Server) handleGetDashboard(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	summary, err := s.syncs.GetDashboard(r.Context(), actor.User)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, summary)
}

func (s *Server) handleListBooks(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, err := parseBoundedIntParam(q.Get("page"), 1, 1, 10000, "page")
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_error", err.Error())
		return
	}
	limit, err := parseBoundedIntParam(q.Get("limit"), 12, 1, 50, "limit")
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_error", err.Error())
		return
	}
	filter := catalog.ListFilter{
		Query:         q.Get("q"),
		TagSlug:       q.Get("tag"),
		AvailableOnly: q.Get("available") == "true",
		Sort:          q.Get("sort"),
		Page:          page,
		Limit:         limit,
	}
	res, err := s.syncs.ListBooks(r.Context(), filter, q.Get("ebook") == "true")
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleCreateBook(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ISBN          string      `json:"isbn"`
		Title         string      `json:"title"`
		Author        string      `json:"author"`
		Publisher     string      `json:"publisher"`
		PublishedYear int         `json:"published_year"`
		CallNumber    string      `json:"call_number"`
		Description   string      `json:"description"`
		CoverColor    string      `json:"cover_color"`
		TotalCopies   int         `json:"total_copies"`
		TagIDs        []uuid.UUID `json:"tag_ids"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	book, err := s.syncs.Catalog.CreateBook(r.Context(), catalog.CreateBookInput{
		ISBN:          req.ISBN,
		Title:         req.Title,
		Author:        req.Author,
		Publisher:     req.Publisher,
		PublishedYear: req.PublishedYear,
		CallNumber:    req.CallNumber,
		Description:   req.Description,
		CoverColor:    req.CoverColor,
		TotalCopies:   req.TotalCopies,
		TagIDs:        req.TagIDs,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, book)
}

func (s *Server) handleGetBookDetail(w http.ResponseWriter, r *http.Request) {
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var viewerID *uuid.UUID
	if actor, ok := actorFromContext(r.Context()); ok {
		id := actor.User.ID
		viewerID = &id
	}
	detail, err := s.syncs.GetBookDetail(r.Context(), bookID, viewerID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleUpdateBook(w http.ResponseWriter, r *http.Request) {
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		Title         *string `json:"title"`
		Author        *string `json:"author"`
		Publisher     *string `json:"publisher"`
		PublishedYear *int    `json:"published_year"`
		CallNumber    *string `json:"call_number"`
		Description   *string `json:"description"`
		CoverColor    *string `json:"cover_color"`
		TotalCopies   *int    `json:"total_copies"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	book, err := s.syncs.UpdateBook(r.Context(), bookID, catalog.UpdateBookInput{
		Title:         req.Title,
		Author:        req.Author,
		Publisher:     req.Publisher,
		PublishedYear: req.PublishedYear,
		CallNumber:    req.CallNumber,
		Description:   req.Description,
		CoverColor:    req.CoverColor,
		TotalCopies:   req.TotalCopies,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, book)
}

func (s *Server) handleDeleteBook(w http.ResponseWriter, r *http.Request) {
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	if err := s.syncs.DeleteBook(r.Context(), bookID); err != nil {
		writeDomainError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleListTags(w http.ResponseWriter, r *http.Request) {
	tags, err := s.syncs.Catalog.ListTags(r.Context())
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": tags})
}

func (s *Server) handleCreateTag(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	tag, err := s.syncs.Catalog.CreateTag(r.Context(), req.Name)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, tag)
}

func (s *Server) handleSetBookTags(w http.ResponseWriter, r *http.Request) {
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		TagIDs []uuid.UUID `json:"tag_ids"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	tags, err := s.syncs.Catalog.SetBookTags(r.Context(), bookID, req.TagIDs)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": tags})
}

func (s *Server) handleListLoans(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	q := r.URL.Query()
	page, err := parseBoundedIntParam(q.Get("page"), 1, 1, 10000, "page")
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_error", err.Error())
		return
	}
	limit, err := parseBoundedIntParam(q.Get("limit"), 20, 1, 100, "limit")
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_error", err.Error())
		return
	}
	filter := circulation.ListFilter{
		Status:             circulation.Status(q.Get("status")),
		CompensationStatus: circulation.CompensationStatus(q.Get("compensation")),
		Page:               page,
		Limit:              limit,
	}
	if q.Get("from") != "" || q.Get("to") != "" {
		period, pErr := syncs.ParseReportPeriod(q.Get("from"), q.Get("to"))
		if pErr != nil {
			writeDomainError(w, pErr)
			return
		}
		filter.RequestedFrom, filter.RequestedTo = &period.From, &period.To
	}
	if err := s.syncs.ApplyLoanSearch(r.Context(), &filter, q.Get("q")); err != nil {
		writeDomainError(w, err)
		return
	}
	res, err := s.syncs.ListLoansForActor(r.Context(), actor.User, q.Get("scope") == "all", filter)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleBorrowBook(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	var req struct {
		BookID uuid.UUID `json:"book_id"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	loan, err := s.syncs.BorrowBook(r.Context(), actor.User.ID, req.BookID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, loan)
}

func (s *Server) handleConfirmHandover(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	loanID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	loan, err := s.syncs.ConfirmHandover(r.Context(), actor.User, loanID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, loan)
}

func (s *Server) handleRejectLoan(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	loanID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	loan, err := s.syncs.RejectLoan(r.Context(), actor.User, loanID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, loan)
}

func (s *Server) handleRecordIncident(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	loanID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		IncidentType      string `json:"incident_type"`
		IncidentNote      string `json:"incident_note"`
		FinalCompensation *int   `json:"final_compensation"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	loan, err := s.syncs.RecordLoanIncident(r.Context(), actor.User, loanID, circulation.IncidentType(req.IncidentType), req.IncidentNote, req.FinalCompensation)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, loan)
}

func (s *Server) handleSettleCompensation(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	loanID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	loan, err := s.syncs.SettleLoanCompensation(r.Context(), actor.User, loanID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, loan)
}

func (s *Server) handleReturnBook(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	loanID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	loan, promoted, err := s.syncs.ReturnBook(r.Context(), actor.User, loanID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"loan":                 loan,
		"promoted_reservation": promoted,
	})
}

func (s *Server) handleRenewLoan(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	loanID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	loan, err := s.syncs.RenewLoan(r.Context(), actor.User, loanID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, loan)
}

func (s *Server) handleListReservations(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	q := r.URL.Query()
	filter := reservation.ListFilter{
		Status: reservation.Status(q.Get("status")),
	}
	items, err := s.syncs.ListReservationsForActor(r.Context(), actor.User, q.Get("scope") == "all", filter)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handlePlaceReservation(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	var req struct {
		BookID uuid.UUID `json:"book_id"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	res, err := s.syncs.PlaceReservation(r.Context(), actor.User.ID, req.BookID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, res)
}

func (s *Server) handleCancelReservation(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	resID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	res, err := s.syncs.CancelReservation(r.Context(), actor.User, resID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleClaimReservation(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	resID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	loan, err := s.syncs.ClaimReservation(r.Context(), actor.User, resID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, loan)
}

func (s *Server) handleListBookReviews(w http.ResponseWriter, r *http.Request) {
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var viewerID *uuid.UUID
	if actor, ok := actorFromContext(r.Context()); ok {
		id := actor.User.ID
		viewerID = &id
	}
	detail, err := s.syncs.GetBookDetail(r.Context(), bookID, viewerID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": detail.Reviews})
}

func (s *Server) handleSubmitReview(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		Rating  int    `json:"rating"`
		Comment string `json:"comment"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	rev, err := s.syncs.SubmitReview(r.Context(), actor.User, bookID, req.Rating, req.Comment)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, rev)
}

func (s *Server) handleDeleteReview(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	reviewID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	if err := s.syncs.DeleteReview(r.Context(), actor.User, reviewID); err != nil {
		writeDomainError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleListReadingLists(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	lists, err := s.syncs.ListReadingLists(r.Context(), actor.User)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": lists})
}

func (s *Server) handleCreateReadingList(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	var req struct {
		Title       string `json:"title"`
		Description string `json:"description"`
		IsPublic    bool   `json:"is_public"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	rl, err := s.syncs.CreateReadingList(r.Context(), actor.User, req.Title, req.Description, req.IsPublic)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, rl)
}

func (s *Server) handleGetReadingListDetail(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	listID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	u := actor.User
	detail, err := s.syncs.GetReadingListDetail(r.Context(), &u, listID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleUpdateReadingList(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	listID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		Title       *string `json:"title"`
		Description *string `json:"description"`
		IsPublic    *bool   `json:"is_public"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	rl, err := s.syncs.UpdateReadingList(r.Context(), actor.User, listID, readinglist.UpdateInput{
		Title:       req.Title,
		Description: req.Description,
		IsPublic:    req.IsPublic,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, rl)
}

func (s *Server) handleDeleteReadingList(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	listID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	allowAdmin := actor.User.Role == identity.RoleAdmin
	if err := s.syncs.ReadingList.DeleteList(r.Context(), actor.User.ID, listID, allowAdmin); err != nil {
		writeDomainError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleAddReadingListItem(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	listID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		BookID uuid.UUID `json:"book_id"`
		Note   string    `json:"note"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	entry, err := s.syncs.AddBookToReadingList(r.Context(), actor.User.ID, listID, req.BookID, req.Note)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, entry)
}

func (s *Server) handleRemoveReadingListItem(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	listID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	bookID, err := parseUUIDParam(chi.URLParam(r, "bookId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	if err := s.syncs.ReadingList.RemoveItem(r.Context(), actor.User.ID, listID, bookID); err != nil {
		writeDomainError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleListUsers(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, err := parseBoundedIntParam(q.Get("page"), 1, 1, 10000, "page")
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_error", err.Error())
		return
	}
	limit, err := parseBoundedIntParam(q.Get("limit"), 20, 1, 100, "limit")
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_error", err.Error())
		return
	}
	res, err := s.syncs.Identity.ListUsers(r.Context(), identity.ListFilter{
		Query: q.Get("q"),
		Role:  identity.Role(q.Get("role")),
		Page:  page,
		Limit: limit,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleUpdateUserRole(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	targetID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		Role identity.Role `json:"role"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	u, err := s.syncs.Identity.UpdateRole(r.Context(), actor.User.ID, targetID, req.Role)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func (s *Server) handleUpdateUserStatus(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	targetID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		IsActive bool `json:"is_active"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	u, err := s.syncs.SetUserStatus(r.Context(), actor.User.ID, targetID, req.IsActive)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func parseBoundedIntParam(raw string, fallback, minVal, maxVal int, name string) (int, error) {
	if raw == "" {
		return fallback, nil
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < minVal || v > maxVal {
		return 0, fmt.Errorf("choose %s from %d to %d", name, minVal, maxVal)
	}
	return v, nil
}
