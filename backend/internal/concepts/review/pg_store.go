package review

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PGStore struct {
	pool *pgxpool.Pool
}

func NewPGStore(pool *pgxpool.Pool) *PGStore {
	return &PGStore{pool: pool}
}

func (s *PGStore) Upsert(ctx context.Context, r Review) (Review, error) {
	const q = `
		INSERT INTO reviews (id, book_id, user_id, rating, comment, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		ON CONFLICT (book_id, user_id)
		DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, updated_at = EXCLUDED.updated_at
		RETURNING id, book_id, user_id, rating, comment, created_at, updated_at`
	var out Review
	err := s.pool.QueryRow(ctx, q, r.ID, r.BookID, r.UserID, r.Rating, r.Comment, r.CreatedAt, r.UpdatedAt).
		Scan(&out.ID, &out.BookID, &out.UserID, &out.Rating, &out.Comment, &out.CreatedAt, &out.UpdatedAt)
	return out, err
}

func (s *PGStore) GetByID(ctx context.Context, id uuid.UUID) (Review, error) {
	const q = `SELECT id, book_id, user_id, rating, comment, created_at, updated_at FROM reviews WHERE id = $1`
	var out Review
	err := s.pool.QueryRow(ctx, q, id).
		Scan(&out.ID, &out.BookID, &out.UserID, &out.Rating, &out.Comment, &out.CreatedAt, &out.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Review{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) Delete(ctx context.Context, id uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM reviews WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PGStore) ListByBook(ctx context.Context, bookID uuid.UUID) ([]Review, error) {
	const q = `SELECT id, book_id, user_id, rating, comment, created_at, updated_at FROM reviews WHERE book_id = $1 ORDER BY updated_at DESC`
	rows, err := s.pool.Query(ctx, q, bookID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Review, 0)
	for rows.Next() {
		var r Review
		if err := rows.Scan(&r.ID, &r.BookID, &r.UserID, &r.Rating, &r.Comment, &r.CreatedAt, &r.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *PGStore) DeleteByBook(ctx context.Context, bookID uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM reviews WHERE book_id = $1`, bookID)
	return err
}
