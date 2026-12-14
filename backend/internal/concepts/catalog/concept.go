package catalog

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

const MaxTotalCopies = 500

var (
	ErrNotFound          = errors.New("catalog: book not found")
	ErrTagNotFound       = errors.New("catalog: tag not found")
	ErrISBNExists        = errors.New("catalog: isbn already exists")
	ErrTagExists         = errors.New("catalog: tag already exists")
	ErrInvalidISBN       = errors.New("catalog: isbn must be 10 to 20 valid characters")
	ErrInvalidTitle      = errors.New("catalog: title is required (2-200 chars)")
	ErrInvalidAuthor     = errors.New("catalog: author is required (2-150 chars)")
	ErrInvalidYear       = errors.New("catalog: published year must be between 1400 and 2100")
	ErrInvalidCopies     = errors.New("catalog: choose total copies from 0 to 500 (>= borrowed copies)")
	ErrNoAvailableCopies = errors.New("catalog: no available copies to borrow")
	ErrCopiesFull        = errors.New("catalog: available copies already match total copies")
	ErrInvalidTagName    = errors.New("catalog: tag name must be 2 to 48 characters")
	ErrInvalidColor      = errors.New("catalog: cover color must be a valid hex color")
	ErrBookHasCopiesOut  = errors.New("catalog: book still has copies on loan or held for a reservation; wait until every copy is back before deleting")
	ErrNoCopyToRemove    = errors.New("catalog: no checked-out copy to remove from inventory")
)

var (
	hexColorRe = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
	slugClean  = regexp.MustCompile(`[^a-z0-9]+`)
)

type Tag struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Slug      string    `json:"slug"`
	CreatedAt time.Time `json:"created_at"`
}

type Book struct {
	ID              uuid.UUID `json:"id"`
	ISBN            string    `json:"isbn"`
	Title           string    `json:"title"`
	Author          string    `json:"author"`
	Publisher       string    `json:"publisher"`
	PublishedYear   int       `json:"published_year"`
	CallNumber      string    `json:"call_number"`
	Description     string    `json:"description"`
	CoverColor      string    `json:"cover_color"`
	TotalCopies     int       `json:"total_copies"`
	AvailableCopies int       `json:"available_copies"`
	AvgRating       float64   `json:"avg_rating"`
	ReviewCount     int       `json:"review_count"`
	Tags            []Tag     `json:"tags"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

type CreateBookInput struct {
	ISBN          string
	Title         string
	Author        string
	Publisher     string
	PublishedYear int
	CallNumber    string
	Description   string
	CoverColor    string
	TotalCopies   int
	TagIDs        []uuid.UUID
}

type UpdateBookInput struct {
	Title         *string
	Author        *string
	Publisher     *string
	PublishedYear *int
	CallNumber    *string
	Description   *string
	CoverColor    *string
	TotalCopies   *int
}

type ListFilter struct {
	Query         string
	TagSlug       string
	AvailableOnly bool
	// RestrictIDs limits results to OnlyIDs (resolved by a sync, e.g. books that have an e-book).
	RestrictIDs bool
	OnlyIDs     []uuid.UUID
	Sort        string
	Page        int
	Limit       int
}

type ListResult struct {
	Items []Book `json:"items"`
	Total int    `json:"total"`
	Page  int    `json:"page"`
	Limit int    `json:"limit"`
}

type Store interface {
	CreateBook(ctx context.Context, b Book) (Book, error)
	GetBook(ctx context.Context, id uuid.UUID) (Book, error)
	UpdateBook(ctx context.Context, b Book) (Book, error)
	DeleteBook(ctx context.Context, id uuid.UUID) error
	ListBooks(ctx context.Context, filter ListFilter) (ListResult, error)
	DecrementAvailable(ctx context.Context, id uuid.UUID, updatedAt time.Time) (Book, error)
	IncrementAvailable(ctx context.Context, id uuid.UUID, updatedAt time.Time) (Book, error)
	// RemoveCopy permanently drops one checked-out copy from inventory (e.g. a lost book):
	// total_copies decreases while available_copies stays the same.
	RemoveCopy(ctx context.Context, id uuid.UUID, updatedAt time.Time) (Book, error)
	UpdateRatingSummary(ctx context.Context, id uuid.UUID, avg float64, count int, updatedAt time.Time) (Book, error)
	CreateTag(ctx context.Context, t Tag) (Tag, error)
	ListTags(ctx context.Context) ([]Tag, error)
	SetBookTags(ctx context.Context, bookID uuid.UUID, tagIDs []uuid.UUID) ([]Tag, error)
	GetBookTags(ctx context.Context, bookID uuid.UUID) ([]Tag, error)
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

func (c *Concept) CreateBook(ctx context.Context, in CreateBookInput) (Book, error) {
	isbn := strings.TrimSpace(in.ISBN)
	if len(isbn) < 10 || len(isbn) > 20 {
		return Book{}, ErrInvalidISBN
	}
	title := strings.TrimSpace(in.Title)
	if len(title) < 2 || len(title) > 200 {
		return Book{}, ErrInvalidTitle
	}
	author := strings.TrimSpace(in.Author)
	if len(author) < 2 || len(author) > 150 {
		return Book{}, ErrInvalidAuthor
	}
	if in.PublishedYear < 1400 || in.PublishedYear > 2100 {
		return Book{}, ErrInvalidYear
	}
	if in.TotalCopies < 0 || in.TotalCopies > MaxTotalCopies {
		return Book{}, ErrInvalidCopies
	}
	color := strings.TrimSpace(in.CoverColor)
	if color == "" {
		color = "#1E4D3B"
	}
	if !hexColorRe.MatchString(color) {
		return Book{}, ErrInvalidColor
	}

	now := c.now()
	b := Book{
		ID:              uuid.New(),
		ISBN:            isbn,
		Title:           title,
		Author:          author,
		Publisher:       strings.TrimSpace(in.Publisher),
		PublishedYear:   in.PublishedYear,
		CallNumber:      strings.TrimSpace(in.CallNumber),
		Description:     strings.TrimSpace(in.Description),
		CoverColor:      color,
		TotalCopies:     in.TotalCopies,
		AvailableCopies: in.TotalCopies,
		Tags:            []Tag{},
		CreatedAt:       now,
		UpdatedAt:       now,
	}
	created, err := c.store.CreateBook(ctx, b)
	if err != nil {
		return Book{}, err
	}
	if len(in.TagIDs) > 0 {
		tags, err := c.store.SetBookTags(ctx, created.ID, in.TagIDs)
		if err != nil {
			return Book{}, err
		}
		created.Tags = tags
	}
	return created, nil
}

func (c *Concept) GetBook(ctx context.Context, id uuid.UUID) (Book, error) {
	if id == uuid.Nil {
		return Book{}, ErrNotFound
	}
	b, err := c.store.GetBook(ctx, id)
	if err != nil {
		return Book{}, err
	}
	tags, err := c.store.GetBookTags(ctx, id)
	if err != nil {
		return Book{}, err
	}
	b.Tags = tags
	return b, nil
}

func (c *Concept) UpdateBook(ctx context.Context, id uuid.UUID, in UpdateBookInput) (Book, error) {
	if id == uuid.Nil {
		return Book{}, ErrNotFound
	}
	existing, err := c.store.GetBook(ctx, id)
	if err != nil {
		return Book{}, err
	}

	if in.Title != nil {
		title := strings.TrimSpace(*in.Title)
		if len(title) < 2 || len(title) > 200 {
			return Book{}, ErrInvalidTitle
		}
		existing.Title = title
	}
	if in.Author != nil {
		author := strings.TrimSpace(*in.Author)
		if len(author) < 2 || len(author) > 150 {
			return Book{}, ErrInvalidAuthor
		}
		existing.Author = author
	}
	if in.Publisher != nil {
		existing.Publisher = strings.TrimSpace(*in.Publisher)
	}
	if in.PublishedYear != nil {
		if *in.PublishedYear < 1400 || *in.PublishedYear > 2100 {
			return Book{}, ErrInvalidYear
		}
		existing.PublishedYear = *in.PublishedYear
	}
	if in.CallNumber != nil {
		existing.CallNumber = strings.TrimSpace(*in.CallNumber)
	}
	if in.Description != nil {
		existing.Description = strings.TrimSpace(*in.Description)
	}
	if in.CoverColor != nil {
		color := strings.TrimSpace(*in.CoverColor)
		if !hexColorRe.MatchString(color) {
			return Book{}, ErrInvalidColor
		}
		existing.CoverColor = color
	}
	if in.TotalCopies != nil {
		borrowed := existing.TotalCopies - existing.AvailableCopies
		if *in.TotalCopies < 0 || *in.TotalCopies > MaxTotalCopies || *in.TotalCopies < borrowed {
			return Book{}, ErrInvalidCopies
		}
		existing.TotalCopies = *in.TotalCopies
		existing.AvailableCopies = *in.TotalCopies - borrowed
	}
	existing.UpdatedAt = c.now()

	updated, err := c.store.UpdateBook(ctx, existing)
	if err != nil {
		return Book{}, err
	}
	tags, err := c.store.GetBookTags(ctx, id)
	if err != nil {
		return Book{}, err
	}
	updated.Tags = tags
	return updated, nil
}

// DeleteBook removes a catalog record. It is refused while any copy is still out
// (on loan, awaiting handover, or set aside for a ready reservation), because
// deleting the book would also cascade-delete those loan records.
func (c *Concept) DeleteBook(ctx context.Context, id uuid.UUID) error {
	if id == uuid.Nil {
		return ErrNotFound
	}
	return c.store.DeleteBook(ctx, id)
}

// RemoveLostCopy drops a checked-out copy that will never come back.
func (c *Concept) RemoveLostCopy(ctx context.Context, id uuid.UUID) (Book, error) {
	if id == uuid.Nil {
		return Book{}, ErrNotFound
	}
	return c.store.RemoveCopy(ctx, id, c.now())
}

func (c *Concept) ListBooks(ctx context.Context, filter ListFilter) (ListResult, error) {
	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.Limit < 1 {
		filter.Limit = 12
	}
	if filter.Limit > 50 {
		filter.Limit = 50
	}
	switch filter.Sort {
	case "", "newest", "title", "rating", "year":
	default:
		filter.Sort = "newest"
	}
	return c.store.ListBooks(ctx, filter)
}

func (c *Concept) DecrementAvailable(ctx context.Context, id uuid.UUID) (Book, error) {
	if id == uuid.Nil {
		return Book{}, ErrNotFound
	}
	return c.store.DecrementAvailable(ctx, id, c.now())
}

func (c *Concept) IncrementAvailable(ctx context.Context, id uuid.UUID) (Book, error) {
	if id == uuid.Nil {
		return Book{}, ErrNotFound
	}
	return c.store.IncrementAvailable(ctx, id, c.now())
}

func (c *Concept) UpdateRatingSummary(ctx context.Context, id uuid.UUID, avg float64, count int) (Book, error) {
	if id == uuid.Nil {
		return Book{}, ErrNotFound
	}
	if count < 0 || avg < 0 || avg > 5 {
		return Book{}, errors.New("catalog: invalid rating summary")
	}
	return c.store.UpdateRatingSummary(ctx, id, avg, count, c.now())
}

func (c *Concept) CreateTag(ctx context.Context, name string) (Tag, error) {
	clean := strings.TrimSpace(name)
	if len(clean) < 2 || len(clean) > 48 {
		return Tag{}, ErrInvalidTagName
	}
	slug := makeSlug(clean)
	if slug == "" {
		return Tag{}, ErrInvalidTagName
	}
	t := Tag{
		ID:        uuid.New(),
		Name:      clean,
		Slug:      slug,
		CreatedAt: c.now(),
	}
	return c.store.CreateTag(ctx, t)
}

func (c *Concept) ListTags(ctx context.Context) ([]Tag, error) {
	return c.store.ListTags(ctx)
}

func (c *Concept) SetBookTags(ctx context.Context, bookID uuid.UUID, tagIDs []uuid.UUID) ([]Tag, error) {
	if bookID == uuid.Nil {
		return nil, ErrNotFound
	}
	if _, err := c.store.GetBook(ctx, bookID); err != nil {
		return nil, err
	}
	return c.store.SetBookTags(ctx, bookID, tagIDs)
}

func makeSlug(s string) string {
	lower := strings.ToLower(strings.TrimSpace(s))
	slug := slugClean.ReplaceAllString(lower, "-")
	return strings.Trim(slug, "-")
}
