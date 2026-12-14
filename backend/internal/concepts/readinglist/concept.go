package readinglist

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

const DuplicateWindow = 2 * time.Minute

var (
	ErrNotFound      = errors.New("readinglist: list not found")
	ErrItemNotFound  = errors.New("readinglist: item not in list")
	ErrInvalidUserID = errors.New("readinglist: user id is required")
	ErrInvalidBookID = errors.New("readinglist: book id is required")
	ErrInvalidTitle  = errors.New("readinglist: title must be between 2 and 120 characters")
	ErrNoteTooLong   = errors.New("readinglist: note must be at most 500 characters")
	ErrForbidden     = errors.New("readinglist: caller does not own this reading list")
	ErrDuplicate     = errors.New("readinglist: already created, duplicate list within 2 minutes")
)

type ReadingList struct {
	ID          uuid.UUID `json:"id"`
	UserID      uuid.UUID `json:"user_id"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	IsPublic    bool      `json:"is_public"`
	ItemCount   int       `json:"item_count"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type ListItem struct {
	ListID  uuid.UUID `json:"list_id"`
	BookID  uuid.UUID `json:"book_id"`
	Note    string    `json:"note"`
	AddedAt time.Time `json:"added_at"`
}

type UpdateInput struct {
	Title       *string
	Description *string
	IsPublic    *bool
}

type Store interface {
	Create(ctx context.Context, rl ReadingList) (ReadingList, error)
	GetByID(ctx context.Context, id uuid.UUID) (ReadingList, error)
	Update(ctx context.Context, rl ReadingList) (ReadingList, error)
	Delete(ctx context.Context, id uuid.UUID) error
	ListAccessible(ctx context.Context, userID uuid.UUID) ([]ReadingList, error)
	AddItem(ctx context.Context, item ListItem) (ListItem, error)
	RemoveItem(ctx context.Context, listID, bookID uuid.UUID) error
	ListItems(ctx context.Context, listID uuid.UUID) ([]ListItem, error)
	RemoveItemEverywhere(ctx context.Context, bookID uuid.UUID) error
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

func (c *Concept) CreateList(ctx context.Context, userID uuid.UUID, title, description string, isPublic bool) (ReadingList, error) {
	if userID == uuid.Nil {
		return ReadingList{}, ErrInvalidUserID
	}
	cleanTitle := strings.TrimSpace(title)
	if len(cleanTitle) < 2 || len(cleanTitle) > 120 {
		return ReadingList{}, ErrInvalidTitle
	}
	now := c.now()
	rl := ReadingList{
		ID:          uuid.New(),
		UserID:      userID,
		Title:       cleanTitle,
		Description: strings.TrimSpace(description),
		IsPublic:    isPublic,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	return c.store.Create(ctx, rl)
}

func (c *Concept) GetList(ctx context.Context, id uuid.UUID) (ReadingList, error) {
	if id == uuid.Nil {
		return ReadingList{}, ErrNotFound
	}
	return c.store.GetByID(ctx, id)
}

func (c *Concept) UpdateList(ctx context.Context, actorID, id uuid.UUID, in UpdateInput) (ReadingList, error) {
	if id == uuid.Nil {
		return ReadingList{}, ErrNotFound
	}
	rl, err := c.store.GetByID(ctx, id)
	if err != nil {
		return ReadingList{}, err
	}
	if rl.UserID != actorID {
		return ReadingList{}, ErrForbidden
	}
	if in.Title != nil {
		cleanTitle := strings.TrimSpace(*in.Title)
		if len(cleanTitle) < 2 || len(cleanTitle) > 120 {
			return ReadingList{}, ErrInvalidTitle
		}
		rl.Title = cleanTitle
	}
	if in.Description != nil {
		rl.Description = strings.TrimSpace(*in.Description)
	}
	if in.IsPublic != nil {
		rl.IsPublic = *in.IsPublic
	}
	rl.UpdatedAt = c.now()
	return c.store.Update(ctx, rl)
}

func (c *Concept) DeleteList(ctx context.Context, actorID, id uuid.UUID, allowAdmin bool) error {
	if id == uuid.Nil {
		return ErrNotFound
	}
	rl, err := c.store.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if rl.UserID != actorID && !allowAdmin {
		return ErrForbidden
	}
	return c.store.Delete(ctx, id)
}

func (c *Concept) ListAccessible(ctx context.Context, userID uuid.UUID) ([]ReadingList, error) {
	return c.store.ListAccessible(ctx, userID)
}

func (c *Concept) AddItem(ctx context.Context, actorID, listID, bookID uuid.UUID, note string) (ListItem, error) {
	if listID == uuid.Nil {
		return ListItem{}, ErrNotFound
	}
	if bookID == uuid.Nil {
		return ListItem{}, ErrInvalidBookID
	}
	cleanNote := strings.TrimSpace(note)
	if len(cleanNote) > 500 {
		return ListItem{}, ErrNoteTooLong
	}
	rl, err := c.store.GetByID(ctx, listID)
	if err != nil {
		return ListItem{}, err
	}
	if rl.UserID != actorID {
		return ListItem{}, ErrForbidden
	}
	return c.store.AddItem(ctx, ListItem{
		ListID:  listID,
		BookID:  bookID,
		Note:    cleanNote,
		AddedAt: c.now(),
	})
}

func (c *Concept) RemoveItem(ctx context.Context, actorID, listID, bookID uuid.UUID) error {
	if listID == uuid.Nil {
		return ErrNotFound
	}
	if bookID == uuid.Nil {
		return ErrInvalidBookID
	}
	rl, err := c.store.GetByID(ctx, listID)
	if err != nil {
		return err
	}
	if rl.UserID != actorID {
		return ErrForbidden
	}
	return c.store.RemoveItem(ctx, listID, bookID)
}

func (c *Concept) ListItems(ctx context.Context, listID uuid.UUID) ([]ListItem, error) {
	if listID == uuid.Nil {
		return nil, ErrNotFound
	}
	return c.store.ListItems(ctx, listID)
}

// RemoveItemEverywhere takes an item that no longer exists out of every list.
func (c *Concept) RemoveItemEverywhere(ctx context.Context, bookID uuid.UUID) error {
	if bookID == uuid.Nil {
		return nil
	}
	return c.store.RemoveItemEverywhere(ctx, bookID)
}
