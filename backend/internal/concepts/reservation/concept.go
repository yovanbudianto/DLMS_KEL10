package reservation

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

type Status string

const (
	StatusWaiting   Status = "waiting"
	StatusReady     Status = "ready"
	StatusClaimed   Status = "claimed"
	StatusCancelled Status = "cancelled"
)

const (
	HoldClaimWindow       = 48 * time.Hour
	MaxActiveReservations = 3
)

var (
	ErrNotFound                = errors.New("reservation: hold not found")
	ErrInvalidIDs              = errors.New("reservation: book_id and user_id are required")
	ErrAlreadyReserved         = errors.New("reservation: user already holds a reservation for this book")
	ErrReservationLimitReached = errors.New("reservation: maximum active reservation limit reached (3 holds)")
	ErrNotClaimable            = errors.New("reservation: hold is not ready to claim")
	ErrNotCancellable          = errors.New("reservation: hold is already claimed or cancelled")
	ErrNoWaitingHold           = errors.New("reservation: no waiting holds in queue")
	ErrInvalidStatus           = errors.New("reservation: invalid status filter")
)

type Reservation struct {
	ID            uuid.UUID  `json:"id"`
	BookID        uuid.UUID  `json:"book_id"`
	UserID        uuid.UUID  `json:"user_id"`
	Status        Status     `json:"status"`
	QueuePosition int        `json:"queue_position"`
	CreatedAt     time.Time  `json:"created_at"`
	ReadyAt       *time.Time `json:"ready_at,omitempty"`
	ExpiresAt     *time.Time `json:"expires_at,omitempty"`
}

type ListFilter struct {
	UserID *uuid.UUID
	Status Status
}

type Store interface {
	Create(ctx context.Context, r Reservation) (Reservation, error)
	GetByID(ctx context.Context, id uuid.UUID) (Reservation, error)
	GetOpenByUserAndBook(ctx context.Context, userID, bookID uuid.UUID) (Reservation, error)
	CountOpenByUser(ctx context.Context, userID uuid.UUID) (int, error)
	CountOpenForBook(ctx context.Context, bookID uuid.UUID) (int, error)
	Update(ctx context.Context, r Reservation) (Reservation, error)
	GetNextWaitingForBook(ctx context.Context, bookID uuid.UUID) (Reservation, error)
	RebalanceQueue(ctx context.Context, bookID uuid.UUID) error
	List(ctx context.Context, filter ListFilter) ([]Reservation, error)
	DeleteByBook(ctx context.Context, bookID uuid.UUID) error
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

func (c *Concept) Create(ctx context.Context, userID, bookID uuid.UUID) (Reservation, error) {
	if userID == uuid.Nil || bookID == uuid.Nil {
		return Reservation{}, ErrInvalidIDs
	}
	if _, err := c.store.GetOpenByUserAndBook(ctx, userID, bookID); err == nil {
		return Reservation{}, ErrAlreadyReserved
	} else if !errors.Is(err, ErrNotFound) {
		return Reservation{}, err
	}

	userOpenCount, err := c.store.CountOpenByUser(ctx, userID)
	if err != nil {
		return Reservation{}, err
	}
	if userOpenCount >= MaxActiveReservations {
		return Reservation{}, ErrReservationLimitReached
	}

	openCount, err := c.store.CountOpenForBook(ctx, bookID)
	if err != nil {
		return Reservation{}, err
	}
	r := Reservation{
		ID:            uuid.New(),
		BookID:        bookID,
		UserID:        userID,
		Status:        StatusWaiting,
		QueuePosition: openCount + 1,
		CreatedAt:     c.now(),
	}
	return c.store.Create(ctx, r)
}

func (c *Concept) Get(ctx context.Context, id uuid.UUID) (Reservation, error) {
	if id == uuid.Nil {
		return Reservation{}, ErrNotFound
	}
	return c.store.GetByID(ctx, id)
}

// GetOpenForUserAndBook returns the caller's waiting/ready hold for a book, or nil.
func (c *Concept) GetOpenForUserAndBook(ctx context.Context, userID, bookID uuid.UUID) (*Reservation, error) {
	if userID == uuid.Nil || bookID == uuid.Nil {
		return nil, nil
	}
	r, err := c.store.GetOpenByUserAndBook(ctx, userID, bookID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &r, nil
}

// ListExpiredReady returns ready holds whose 48-hour claim window has passed.
func (c *Concept) ListExpiredReady(ctx context.Context) ([]Reservation, error) {
	ready, err := c.store.List(ctx, ListFilter{Status: StatusReady})
	if err != nil {
		return nil, err
	}
	now := c.now()
	out := make([]Reservation, 0)
	for _, r := range ready {
		if r.ExpiresAt != nil && now.After(*r.ExpiresAt) {
			out = append(out, r)
		}
	}
	return out, nil
}

func (c *Concept) Cancel(ctx context.Context, id uuid.UUID) (Reservation, error) {
	if id == uuid.Nil {
		return Reservation{}, ErrNotFound
	}
	r, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Reservation{}, err
	}
	if r.Status == StatusClaimed || r.Status == StatusCancelled {
		return Reservation{}, ErrNotCancellable
	}
	r.Status = StatusCancelled
	r.QueuePosition = 0
	updated, err := c.store.Update(ctx, r)
	if err != nil {
		return Reservation{}, err
	}
	if err := c.store.RebalanceQueue(ctx, r.BookID); err != nil {
		return Reservation{}, err
	}
	return updated, nil
}

func (c *Concept) PromoteNextInQueue(ctx context.Context, bookID uuid.UUID) (*Reservation, error) {
	if bookID == uuid.Nil {
		return nil, ErrInvalidIDs
	}
	next, err := c.store.GetNextWaitingForBook(ctx, bookID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, nil
		}
		return nil, err
	}
	now := c.now()
	exp := now.Add(HoldClaimWindow)
	next.Status = StatusReady
	next.QueuePosition = 1
	next.ReadyAt = &now
	next.ExpiresAt = &exp
	updated, err := c.store.Update(ctx, next)
	if err != nil {
		return nil, err
	}
	if err := c.store.RebalanceQueue(ctx, bookID); err != nil {
		return nil, err
	}
	if fresh, err := c.store.GetByID(ctx, updated.ID); err == nil {
		updated = fresh
	}
	return &updated, nil
}

func (c *Concept) Claim(ctx context.Context, id uuid.UUID) (Reservation, error) {
	if id == uuid.Nil {
		return Reservation{}, ErrNotFound
	}
	r, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Reservation{}, err
	}
	if r.Status != StatusReady {
		return Reservation{}, ErrNotClaimable
	}
	if r.ExpiresAt != nil && c.now().After(*r.ExpiresAt) {
		return Reservation{}, ErrNotClaimable
	}
	r.Status = StatusClaimed
	r.QueuePosition = 0
	updated, err := c.store.Update(ctx, r)
	if err != nil {
		return Reservation{}, err
	}
	if err := c.store.RebalanceQueue(ctx, r.BookID); err != nil {
		return Reservation{}, err
	}
	return updated, nil
}

func (c *Concept) CountWaitingForBook(ctx context.Context, bookID uuid.UUID) (int, error) {
	if bookID == uuid.Nil {
		return 0, ErrInvalidIDs
	}
	return c.store.CountOpenForBook(ctx, bookID)
}

func (c *Concept) List(ctx context.Context, filter ListFilter) ([]Reservation, error) {
	if filter.Status != "" &&
		filter.Status != StatusWaiting &&
		filter.Status != StatusReady &&
		filter.Status != StatusClaimed &&
		filter.Status != StatusCancelled {
		return nil, ErrInvalidStatus
	}
	return c.store.List(ctx, filter)
}

// RemoveAllForItem deletes every hold (open or historical) for an item that no longer exists.
func (c *Concept) RemoveAllForItem(ctx context.Context, bookID uuid.UUID) error {
	if bookID == uuid.Nil {
		return nil
	}
	return c.store.DeleteByBook(ctx, bookID)
}
