package review

import (
	"context"
	"errors"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
)

var (
	ErrNotFound       = errors.New("review: review not found")
	ErrInvalidIDs     = errors.New("review: book_id and user_id are required")
	ErrInvalidRating  = errors.New("review: rating must be between 1 and 5")
	ErrCommentTooLong = errors.New("review: comment must be at most 1500 characters")
)

type Review struct {
	ID        uuid.UUID `json:"id"`
	BookID    uuid.UUID `json:"book_id"`
	UserID    uuid.UUID `json:"user_id"`
	Rating    int       `json:"rating"`
	Comment   string    `json:"comment"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type RatingStats struct {
	Average float64
	Count   int
}

type Store interface {
	Upsert(ctx context.Context, r Review) (Review, error)
	GetByID(ctx context.Context, id uuid.UUID) (Review, error)
	Delete(ctx context.Context, id uuid.UUID) error
	ListByBook(ctx context.Context, bookID uuid.UUID) ([]Review, error)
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

func (c *Concept) UpsertReview(ctx context.Context, userID, bookID uuid.UUID, rating int, comment string) (Review, error) {
	if userID == uuid.Nil || bookID == uuid.Nil {
		return Review{}, ErrInvalidIDs
	}
	if rating < 1 || rating > 5 {
		return Review{}, ErrInvalidRating
	}
	cleanComment := strings.TrimSpace(comment)
	if len(cleanComment) > 1500 {
		return Review{}, ErrCommentTooLong
	}
	now := c.now()
	r := Review{
		ID:        uuid.New(),
		BookID:    bookID,
		UserID:    userID,
		Rating:    rating,
		Comment:   cleanComment,
		CreatedAt: now,
		UpdatedAt: now,
	}
	return c.store.Upsert(ctx, r)
}

func (c *Concept) GetReview(ctx context.Context, id uuid.UUID) (Review, error) {
	if id == uuid.Nil {
		return Review{}, ErrNotFound
	}
	return c.store.GetByID(ctx, id)
}

func (c *Concept) DeleteReview(ctx context.Context, id uuid.UUID) error {
	if id == uuid.Nil {
		return ErrNotFound
	}
	return c.store.Delete(ctx, id)
}

func (c *Concept) ListByBook(ctx context.Context, bookID uuid.UUID) ([]Review, error) {
	if bookID == uuid.Nil {
		return nil, ErrInvalidIDs
	}
	return c.store.ListByBook(ctx, bookID)
}

func (c *Concept) GetBookRatingStats(ctx context.Context, bookID uuid.UUID) (RatingStats, error) {
	if bookID == uuid.Nil {
		return RatingStats{}, ErrInvalidIDs
	}
	items, err := c.store.ListByBook(ctx, bookID)
	if err != nil {
		return RatingStats{}, err
	}
	if len(items) == 0 {
		return RatingStats{Average: 0, Count: 0}, nil
	}
	sum := 0
	for _, r := range items {
		sum += r.Rating
	}
	avg := math.Round((float64(sum)/float64(len(items)))*100) / 100
	return RatingStats{Average: avg, Count: len(items)}, nil
}

// RemoveAllForItem deletes every review of an item that no longer exists.
func (c *Concept) RemoveAllForItem(ctx context.Context, bookID uuid.UUID) error {
	if bookID == uuid.Nil {
		return nil
	}
	return c.store.DeleteByBook(ctx, bookID)
}
