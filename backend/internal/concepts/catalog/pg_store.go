package catalog

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PGStore struct {
	pool *pgxpool.Pool
}

func NewPGStore(pool *pgxpool.Pool) *PGStore {
	return &PGStore{pool: pool}
}

func (s *PGStore) CreateBook(ctx context.Context, b Book) (Book, error) {
	const q = `
		INSERT INTO books (id, isbn, title, author, publisher, published_year, call_number, description, cover_color, total_copies, available_copies, avg_rating, review_count, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
		RETURNING id, isbn, title, author, publisher, published_year, call_number, description, cover_color, total_copies, available_copies, avg_rating, review_count, created_at, updated_at`
	out, err := scanBook(s.pool.QueryRow(ctx, q,
		b.ID, b.ISBN, b.Title, b.Author, b.Publisher, b.PublishedYear, b.CallNumber,
		b.Description, b.CoverColor, b.TotalCopies, b.AvailableCopies, b.AvgRating, b.ReviewCount,
		b.CreatedAt, b.UpdatedAt,
	))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return Book{}, ErrISBNExists
		}
		return Book{}, err
	}
	out.Tags = []Tag{}
	return out, nil
}

func (s *PGStore) GetBook(ctx context.Context, id uuid.UUID) (Book, error) {
	const q = `
		SELECT id, isbn, title, author, publisher, published_year, call_number, description, cover_color, total_copies, available_copies, avg_rating, review_count, created_at, updated_at
		FROM books WHERE id = $1`
	out, err := scanBook(s.pool.QueryRow(ctx, q, id))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Book{}, ErrNotFound
		}
		return Book{}, err
	}
	out.Tags = []Tag{}
	return out, nil
}

func (s *PGStore) UpdateBook(ctx context.Context, b Book) (Book, error) {
	const q = `
		UPDATE books
		SET title=$2, author=$3, publisher=$4, published_year=$5, call_number=$6, description=$7, cover_color=$8, total_copies=$9, available_copies=$10, updated_at=$11
		WHERE id=$1
		RETURNING id, isbn, title, author, publisher, published_year, call_number, description, cover_color, total_copies, available_copies, avg_rating, review_count, created_at, updated_at`
	out, err := scanBook(s.pool.QueryRow(ctx, q,
		b.ID, b.Title, b.Author, b.Publisher, b.PublishedYear, b.CallNumber, b.Description,
		b.CoverColor, b.TotalCopies, b.AvailableCopies, b.UpdatedAt,
	))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Book{}, ErrNotFound
		}
		return Book{}, err
	}
	out.Tags = []Tag{}
	return out, nil
}

func (s *PGStore) DeleteBook(ctx context.Context, id uuid.UUID) error {
	// Only delete when every copy is on the shelf; otherwise ON DELETE CASCADE
	// would silently wipe open loans and their fines/compensation records.
	tag, err := s.pool.Exec(ctx, `DELETE FROM books WHERE id = $1 AND available_copies = total_copies`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		if _, gErr := s.GetBook(ctx, id); errors.Is(gErr, ErrNotFound) {
			return ErrNotFound
		} else if gErr != nil {
			return gErr
		}
		return ErrBookHasCopiesOut
	}
	return nil
}

func (s *PGStore) RemoveCopy(ctx context.Context, id uuid.UUID, updatedAt time.Time) (Book, error) {
	const q = `
		UPDATE books SET total_copies = total_copies - 1, updated_at = $2
		WHERE id = $1 AND total_copies > available_copies
		RETURNING id, isbn, title, author, publisher, published_year, call_number, description, cover_color, total_copies, available_copies, avg_rating, review_count, created_at, updated_at`
	out, err := scanBook(s.pool.QueryRow(ctx, q, id, updatedAt))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if _, gErr := s.GetBook(ctx, id); errors.Is(gErr, ErrNotFound) {
				return Book{}, ErrNotFound
			}
			return Book{}, ErrNoCopyToRemove
		}
		return Book{}, err
	}
	return out, nil
}

// escapeLike makes user input match literally inside an ILIKE pattern.
func escapeLike(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}

func (s *PGStore) ListBooks(ctx context.Context, filter ListFilter) (ListResult, error) {
	conds := []string{"1=1"}
	args := []any{}
	idx := 1

	if q := strings.TrimSpace(filter.Query); q != "" {
		conds = append(conds, fmt.Sprintf("(b.title ILIKE $%d OR b.author ILIKE $%d OR b.isbn ILIKE $%d OR b.call_number ILIKE $%d)", idx, idx, idx, idx))
		args = append(args, "%"+escapeLike(q)+"%")
		idx++
	}
	if filter.AvailableOnly {
		conds = append(conds, "b.available_copies > 0")
	}
	if filter.RestrictIDs {
		ids := make([]string, 0, len(filter.OnlyIDs))
		for _, id := range filter.OnlyIDs {
			ids = append(ids, id.String())
		}
		conds = append(conds, fmt.Sprintf("b.id = ANY($%d::uuid[])", idx))
		args = append(args, ids)
		idx++
	}
	if slug := strings.TrimSpace(filter.TagSlug); slug != "" {
		conds = append(conds, fmt.Sprintf("EXISTS (SELECT 1 FROM book_tags bt JOIN tags t ON t.id = bt.tag_id WHERE bt.book_id = b.id AND t.slug = $%d)", idx))
		args = append(args, slug)
		idx++
	}

	where := strings.Join(conds, " AND ")
	var total int
	if err := s.pool.QueryRow(ctx, "SELECT COUNT(*) FROM books b WHERE "+where, args...).Scan(&total); err != nil {
		return ListResult{}, err
	}

	orderBy := "b.created_at DESC"
	switch filter.Sort {
	case "title":
		orderBy = "b.title ASC"
	case "rating":
		orderBy = "b.avg_rating DESC, b.review_count DESC"
	case "year":
		orderBy = "b.published_year DESC"
	}

	offset := (filter.Page - 1) * filter.Limit
	listQuery := fmt.Sprintf(`
		SELECT b.id, b.isbn, b.title, b.author, b.publisher, b.published_year, b.call_number, b.description, b.cover_color, b.total_copies, b.available_copies, b.avg_rating, b.review_count, b.created_at, b.updated_at
		FROM books b
		WHERE %s
		ORDER BY %s
		LIMIT $%d OFFSET $%d`, where, orderBy, idx, idx+1)
	args = append(args, filter.Limit, offset)

	rows, err := s.pool.Query(ctx, listQuery, args...)
	if err != nil {
		return ListResult{}, err
	}
	defer rows.Close()

	items := make([]Book, 0)
	for rows.Next() {
		var b Book
		if err := rows.Scan(&b.ID, &b.ISBN, &b.Title, &b.Author, &b.Publisher, &b.PublishedYear, &b.CallNumber, &b.Description, &b.CoverColor, &b.TotalCopies, &b.AvailableCopies, &b.AvgRating, &b.ReviewCount, &b.CreatedAt, &b.UpdatedAt); err != nil {
			return ListResult{}, err
		}
		b.Tags = []Tag{}
		items = append(items, b)
	}
	if err := rows.Err(); err != nil {
		return ListResult{}, err
	}

	for i := range items {
		tags, err := s.GetBookTags(ctx, items[i].ID)
		if err != nil {
			return ListResult{}, err
		}
		items[i].Tags = tags
	}

	return ListResult{Items: items, Total: total, Page: filter.Page, Limit: filter.Limit}, nil
}

func (s *PGStore) DecrementAvailable(ctx context.Context, id uuid.UUID, updatedAt time.Time) (Book, error) {
	const q = `
		UPDATE books SET available_copies = available_copies - 1, updated_at = $2
		WHERE id = $1 AND available_copies > 0
		RETURNING id, isbn, title, author, publisher, published_year, call_number, description, cover_color, total_copies, available_copies, avg_rating, review_count, created_at, updated_at`
	out, err := scanBook(s.pool.QueryRow(ctx, q, id, updatedAt))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if _, gErr := s.GetBook(ctx, id); errors.Is(gErr, ErrNotFound) {
				return Book{}, ErrNotFound
			}
			return Book{}, ErrNoAvailableCopies
		}
		return Book{}, err
	}
	return out, nil
}

func (s *PGStore) IncrementAvailable(ctx context.Context, id uuid.UUID, updatedAt time.Time) (Book, error) {
	const q = `
		UPDATE books SET available_copies = available_copies + 1, updated_at = $2
		WHERE id = $1 AND available_copies < total_copies
		RETURNING id, isbn, title, author, publisher, published_year, call_number, description, cover_color, total_copies, available_copies, avg_rating, review_count, created_at, updated_at`
	out, err := scanBook(s.pool.QueryRow(ctx, q, id, updatedAt))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if _, gErr := s.GetBook(ctx, id); errors.Is(gErr, ErrNotFound) {
				return Book{}, ErrNotFound
			}
			return Book{}, ErrCopiesFull
		}
		return Book{}, err
	}
	return out, nil
}

func (s *PGStore) UpdateRatingSummary(ctx context.Context, id uuid.UUID, avg float64, count int, updatedAt time.Time) (Book, error) {
	const q = `
		UPDATE books SET avg_rating = $2, review_count = $3, updated_at = $4
		WHERE id = $1
		RETURNING id, isbn, title, author, publisher, published_year, call_number, description, cover_color, total_copies, available_copies, avg_rating, review_count, created_at, updated_at`
	out, err := scanBook(s.pool.QueryRow(ctx, q, id, avg, count, updatedAt))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Book{}, ErrNotFound
		}
		return Book{}, err
	}
	return out, nil
}

func (s *PGStore) CreateTag(ctx context.Context, t Tag) (Tag, error) {
	const q = `INSERT INTO tags (id, name, slug, created_at) VALUES ($1,$2,$3,$4) RETURNING id, name, slug, created_at`
	var out Tag
	err := s.pool.QueryRow(ctx, q, t.ID, t.Name, t.Slug, t.CreatedAt).Scan(&out.ID, &out.Name, &out.Slug, &out.CreatedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return Tag{}, ErrTagExists
		}
		return Tag{}, err
	}
	return out, nil
}

func (s *PGStore) ListTags(ctx context.Context) ([]Tag, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, name, slug, created_at FROM tags ORDER BY name ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Tag, 0)
	for rows.Next() {
		var t Tag
		if err := rows.Scan(&t.ID, &t.Name, &t.Slug, &t.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *PGStore) SetBookTags(ctx context.Context, bookID uuid.UUID, tagIDs []uuid.UUID) ([]Tag, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `DELETE FROM book_tags WHERE book_id = $1`, bookID); err != nil {
		return nil, err
	}
	for _, tid := range tagIDs {
		if _, err := tx.Exec(ctx, `INSERT INTO book_tags (book_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, bookID, tid); err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23503" {
				return nil, ErrTagNotFound
			}
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetBookTags(ctx, bookID)
}

func (s *PGStore) GetBookTags(ctx context.Context, bookID uuid.UUID) ([]Tag, error) {
	const q = `
		SELECT t.id, t.name, t.slug, t.created_at
		FROM tags t
		JOIN book_tags bt ON bt.tag_id = t.id
		WHERE bt.book_id = $1
		ORDER BY t.name ASC`
	rows, err := s.pool.Query(ctx, q, bookID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Tag, 0)
	for rows.Next() {
		var t Tag
		if err := rows.Scan(&t.ID, &t.Name, &t.Slug, &t.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func scanBook(row pgx.Row) (Book, error) {
	var b Book
	err := row.Scan(
		&b.ID, &b.ISBN, &b.Title, &b.Author, &b.Publisher, &b.PublishedYear, &b.CallNumber,
		&b.Description, &b.CoverColor, &b.TotalCopies, &b.AvailableCopies, &b.AvgRating,
		&b.ReviewCount, &b.CreatedAt, &b.UpdatedAt,
	)
	return b, err
}
