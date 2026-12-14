package circulation

import (
	"context"
	"errors"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
)

type Status string

const (
	StatusPending  Status = "pending"
	StatusActive   Status = "active"
	StatusReturned Status = "returned"
	StatusOverdue  Status = "overdue"
	StatusRejected Status = "rejected"
)

type IncidentType string

const (
	IncidentNone    IncidentType = ""
	IncidentDamaged IncidentType = "damaged"
	IncidentLost    IncidentType = "lost"
)

type CompensationStatus string

const (
	CompNone    CompensationStatus = "none"
	CompPending CompensationStatus = "pending"
	CompSettled CompensationStatus = "settled"
)

const (
	DefaultLoanDays       = 7
	MaxRenewals           = 1
	MaxActiveLoans        = 5
	DailyFineIDR          = 3000
	RecommendedDamagedIDR = 50000
	RecommendedLostIDR    = 150000
	MaxCompensationIDR    = 10_000_000
)

var (
	ErrNotFound           = errors.New("circulation: loan not found")
	ErrInvalidIDs         = errors.New("circulation: book_id and user_id are required")
	ErrAlreadyBorrowed    = errors.New("circulation: user already has an open loan for this book")
	ErrLoanLimitReached   = errors.New("circulation: maximum active loan limit reached (5 books)")
	ErrAlreadyReturned    = errors.New("circulation: loan is already returned")
	ErrNotPending         = errors.New("circulation: loan is not awaiting librarian approval")
	ErrNotActive          = errors.New("circulation: loan is not currently active")
	ErrMaxRenewals        = errors.New("circulation: loan has already used its 1 renewal")
	ErrCannotRenewOverdue = errors.New("circulation: overdue loans cannot be renewed")
	ErrInvalidStatus      = errors.New("circulation: invalid loan status filter")
	ErrInvalidIncident    = errors.New("circulation: incident type must be damaged or lost")
	ErrInvalidCompAmount  = errors.New("circulation: compensation amount must be from 0 to 10000000 IDR")
	ErrNoPendingComp      = errors.New("circulation: no pending compensation to settle")
	ErrIncidentExists     = errors.New("circulation: a damage/loss incident is already recorded for this loan")
	ErrInvalidCompFilter  = errors.New("circulation: invalid compensation status filter")
)

type Loan struct {
	ID                      uuid.UUID          `json:"id"`
	BookID                  uuid.UUID          `json:"book_id"`
	UserID                  uuid.UUID          `json:"user_id"`
	Status                  Status             `json:"status"`
	RequestedAt             time.Time          `json:"requested_at"`
	BorrowedAt              time.Time          `json:"borrowed_at"`
	DueAt                   time.Time          `json:"due_at"`
	ReturnedAt              *time.Time         `json:"returned_at,omitempty"`
	RenewCount              int                `json:"renew_count"`
	LateDays                int                `json:"late_days"`
	FineAmount              int                `json:"fine_amount"`
	IncidentType            IncidentType       `json:"incident_type,omitempty"`
	IncidentNote            string             `json:"incident_note,omitempty"`
	RecommendedCompensation int                `json:"recommended_compensation"`
	FinalCompensation       int                `json:"final_compensation"`
	CompensationStatus      CompensationStatus `json:"compensation_status"`
}

type ListFilter struct {
	UserID             *uuid.UUID
	Status             Status
	CompensationStatus CompensationStatus
	// Search restricts results to loans whose member is in MatchUserIDs OR whose
	// book is in MatchBookIDs (resolved from a text query by the sync layer).
	Search       bool
	MatchUserIDs []uuid.UUID
	MatchBookIDs []uuid.UUID
	// RequestedFrom / RequestedTo bound requested_at (inclusive from, exclusive to).
	RequestedFrom *time.Time
	RequestedTo   *time.Time
	Page          int
	Limit         int
	Now           time.Time
}

type ListResult struct {
	Items []Loan `json:"items"`
	Total int    `json:"total"`
	Page  int    `json:"page"`
	Limit int    `json:"limit"`
}

type Store interface {
	Create(ctx context.Context, l Loan) (Loan, error)
	GetByID(ctx context.Context, id uuid.UUID) (Loan, error)
	GetActiveByUserAndBook(ctx context.Context, userID, bookID uuid.UUID) (Loan, error)
	CountActiveByUser(ctx context.Context, userID uuid.UUID) (int, error)
	// HasBorrowed: the user physically received this book at least once
	// (loan handed over: active, overdue or returned).
	HasBorrowed(ctx context.Context, userID, bookID uuid.UUID) (bool, error)
	Update(ctx context.Context, l Loan) (Loan, error)
	List(ctx context.Context, filter ListFilter) (ListResult, error)
}

type Concept struct {
	store Store
	now   func() time.Time
}

func New(store Store) *Concept {
	return &Concept{
		store: store,
		now:   func() time.Time { return time.Now().UTC() },
	}
}

// RequestLoan creates a pending loan request; the 7-day loan clock starts only
// after a librarian confirms physical handover.
func (c *Concept) RequestLoan(ctx context.Context, userID, bookID uuid.UUID) (Loan, error) {
	if userID == uuid.Nil || bookID == uuid.Nil {
		return Loan{}, ErrInvalidIDs
	}

	if _, err := c.store.GetActiveByUserAndBook(ctx, userID, bookID); err == nil {
		return Loan{}, ErrAlreadyBorrowed
	} else if !errors.Is(err, ErrNotFound) {
		return Loan{}, err
	}

	activeCount, err := c.store.CountActiveByUser(ctx, userID)
	if err != nil {
		return Loan{}, err
	}
	if activeCount >= MaxActiveLoans {
		return Loan{}, ErrLoanLimitReached
	}

	now := c.now()
	loan := Loan{
		ID:                 uuid.New(),
		BookID:             bookID,
		UserID:             userID,
		Status:             StatusPending,
		RequestedAt:        now,
		BorrowedAt:         now,
		DueAt:              now,
		RenewCount:         0,
		CompensationStatus: CompNone,
	}
	return c.store.Create(ctx, loan)
}

// CreateLoan creates an immediately active loan (used by seed data and direct unit tests).
func (c *Concept) CreateLoan(ctx context.Context, userID, bookID uuid.UUID, loanDays int) (Loan, error) {
	if userID == uuid.Nil || bookID == uuid.Nil {
		return Loan{}, ErrInvalidIDs
	}
	if loanDays <= 0 {
		loanDays = DefaultLoanDays
	}

	if _, err := c.store.GetActiveByUserAndBook(ctx, userID, bookID); err == nil {
		return Loan{}, ErrAlreadyBorrowed
	} else if !errors.Is(err, ErrNotFound) {
		return Loan{}, err
	}

	activeCount, err := c.store.CountActiveByUser(ctx, userID)
	if err != nil {
		return Loan{}, err
	}
	if activeCount >= MaxActiveLoans {
		return Loan{}, ErrLoanLimitReached
	}

	now := c.now()
	loan := Loan{
		ID:                 uuid.New(),
		BookID:             bookID,
		UserID:             userID,
		Status:             StatusActive,
		RequestedAt:        now,
		BorrowedAt:         now,
		DueAt:              now.Add(time.Duration(loanDays) * 24 * time.Hour),
		RenewCount:         0,
		CompensationStatus: CompNone,
	}
	return c.store.Create(ctx, loan)
}

// ConfirmHandover approves a pending loan and starts the 7-day borrowing period.
func (c *Concept) ConfirmHandover(ctx context.Context, id uuid.UUID, loanDays int) (Loan, error) {
	if id == uuid.Nil {
		return Loan{}, ErrNotFound
	}
	if loanDays <= 0 {
		loanDays = DefaultLoanDays
	}
	existing, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Loan{}, err
	}
	if existing.Status != StatusPending {
		return Loan{}, ErrNotPending
	}
	now := c.now()
	existing.Status = StatusActive
	existing.BorrowedAt = now
	existing.DueAt = now.Add(time.Duration(loanDays) * 24 * time.Hour)
	return c.store.Update(ctx, existing)
}

// RejectLoan rejects a pending loan request.
func (c *Concept) RejectLoan(ctx context.Context, id uuid.UUID) (Loan, error) {
	if id == uuid.Nil {
		return Loan{}, ErrNotFound
	}
	existing, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Loan{}, err
	}
	if existing.Status != StatusPending {
		return Loan{}, ErrNotPending
	}
	existing.Status = StatusRejected
	return c.store.Update(ctx, existing)
}

func (c *Concept) GetLoan(ctx context.Context, id uuid.UUID) (Loan, error) {
	if id == uuid.Nil {
		return Loan{}, ErrNotFound
	}
	l, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Loan{}, err
	}
	return c.withEffectiveStatus(l), nil
}

// HasBorrowed reports whether the member has ever received this book from the desk.
// Pending requests and rejected loans do not count.
func (c *Concept) HasBorrowed(ctx context.Context, userID, bookID uuid.UUID) (bool, error) {
	if userID == uuid.Nil || bookID == uuid.Nil {
		return false, nil
	}
	return c.store.HasBorrowed(ctx, userID, bookID)
}

func (c *Concept) GetActiveLoanForBook(ctx context.Context, userID, bookID uuid.UUID) (*Loan, error) {
	if userID == uuid.Nil || bookID == uuid.Nil {
		return nil, nil
	}
	l, err := c.store.GetActiveByUserAndBook(ctx, userID, bookID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, nil
		}
		return nil, err
	}
	eff := c.withEffectiveStatus(l)
	return &eff, nil
}

// MarkReturned confirms physical return and computes late days & Rp3.000/day fine.
func (c *Concept) MarkReturned(ctx context.Context, id uuid.UUID) (Loan, error) {
	if id == uuid.Nil {
		return Loan{}, ErrNotFound
	}
	existing, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Loan{}, err
	}
	if existing.Status == StatusReturned {
		return Loan{}, ErrAlreadyReturned
	}
	if existing.Status != StatusActive && existing.Status != StatusOverdue {
		return Loan{}, ErrNotActive
	}
	c.closeLoan(&existing)
	return c.store.Update(ctx, existing)
}

// closeLoan marks a loan as finished now and computes late days & Rp3.000/day fine.
func (c *Concept) closeLoan(l *Loan) {
	now := c.now()
	lateDays := 0
	if now.After(l.DueAt) {
		lateDays = int(math.Ceil(now.Sub(l.DueAt).Hours() / 24.0))
		if lateDays < 1 {
			lateDays = 1
		}
	}
	l.Status = StatusReturned
	l.ReturnedAt = &now
	l.LateDays = lateDays
	l.FineAmount = lateDays * DailyFineIDR
}

// RenewLoan extends an active non-overdue loan by 7 days (max 1 renewal).
func (c *Concept) RenewLoan(ctx context.Context, id uuid.UUID, extendDays int) (Loan, error) {
	if id == uuid.Nil {
		return Loan{}, ErrNotFound
	}
	if extendDays <= 0 {
		extendDays = DefaultLoanDays
	}
	existing, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Loan{}, err
	}
	if existing.Status == StatusReturned {
		return Loan{}, ErrAlreadyReturned
	}
	if existing.Status != StatusActive && existing.Status != StatusOverdue {
		return Loan{}, ErrNotActive
	}
	if existing.Status == StatusOverdue || c.now().After(existing.DueAt) {
		return Loan{}, ErrCannotRenewOverdue
	}
	if existing.RenewCount >= MaxRenewals {
		return Loan{}, ErrMaxRenewals
	}
	existing.DueAt = existing.DueAt.Add(time.Duration(extendDays) * 24 * time.Hour)
	existing.RenewCount++
	existing.Status = StatusActive
	return c.store.Update(ctx, existing)
}

// RecordIncident logs a damaged or lost book with recommended & librarian-overridable compensation.
// Only open (checked-out) loans can get an incident, and only once. A lost book never
// comes back, so the loan is closed immediately (late fine included); a damaged book
// stays on loan until the librarian confirms its physical return.
func (c *Concept) RecordIncident(ctx context.Context, id uuid.UUID, kind IncidentType, note string, overrideAmount *int) (Loan, error) {
	if id == uuid.Nil {
		return Loan{}, ErrNotFound
	}
	if kind != IncidentDamaged && kind != IncidentLost {
		return Loan{}, ErrInvalidIncident
	}
	existing, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Loan{}, err
	}
	if existing.Status != StatusActive && existing.Status != StatusOverdue {
		return Loan{}, ErrNotActive
	}
	if existing.CompensationStatus != CompNone && existing.CompensationStatus != "" {
		return Loan{}, ErrIncidentExists
	}
	recommended := RecommendedDamagedIDR
	if kind == IncidentLost {
		recommended = RecommendedLostIDR
	}
	finalAmt := recommended
	if overrideAmount != nil {
		if *overrideAmount < 0 || *overrideAmount > MaxCompensationIDR {
			return Loan{}, ErrInvalidCompAmount
		}
		finalAmt = *overrideAmount
	}
	existing.IncidentType = kind
	existing.IncidentNote = strings.TrimSpace(note)
	existing.RecommendedCompensation = recommended
	existing.FinalCompensation = finalAmt
	existing.CompensationStatus = CompPending
	if kind == IncidentLost {
		c.closeLoan(&existing)
	}
	return c.store.Update(ctx, existing)
}

// SettleCompensation marks a pending damage/loss compensation as settled.
func (c *Concept) SettleCompensation(ctx context.Context, id uuid.UUID) (Loan, error) {
	if id == uuid.Nil {
		return Loan{}, ErrNotFound
	}
	existing, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Loan{}, err
	}
	if existing.CompensationStatus != CompPending {
		return Loan{}, ErrNoPendingComp
	}
	existing.CompensationStatus = CompSettled
	return c.store.Update(ctx, existing)
}

func (c *Concept) ListLoans(ctx context.Context, filter ListFilter) (ListResult, error) {
	if filter.Status != "" &&
		filter.Status != StatusPending &&
		filter.Status != StatusActive &&
		filter.Status != StatusReturned &&
		filter.Status != StatusOverdue &&
		filter.Status != StatusRejected {
		return ListResult{}, ErrInvalidStatus
	}
	if filter.CompensationStatus != "" &&
		filter.CompensationStatus != CompNone &&
		filter.CompensationStatus != CompPending &&
		filter.CompensationStatus != CompSettled {
		return ListResult{}, ErrInvalidCompFilter
	}
	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.Limit < 1 {
		filter.Limit = 20
	}
	if filter.Limit > 100 {
		filter.Limit = 100
	}
	if filter.Now.IsZero() {
		filter.Now = c.now()
	}
	if filter.Search && len(filter.MatchUserIDs) == 0 && len(filter.MatchBookIDs) == 0 {
		return ListResult{Items: []Loan{}, Total: 0, Page: filter.Page, Limit: filter.Limit}, nil
	}
	res, err := c.store.List(ctx, filter)
	if err != nil {
		return ListResult{}, err
	}
	for i := range res.Items {
		res.Items[i] = c.withEffectiveStatus(res.Items[i])
	}
	return res, nil
}

func (c *Concept) withEffectiveStatus(l Loan) Loan {
	if l.Status == StatusActive && c.now().After(l.DueAt) {
		l.Status = StatusOverdue
		lateDays := int(math.Ceil(c.now().Sub(l.DueAt).Hours() / 24.0))
		if lateDays < 1 {
			lateDays = 1
		}
		l.LateDays = lateDays
		l.FineAmount = lateDays * DailyFineIDR
	}
	return l
}
