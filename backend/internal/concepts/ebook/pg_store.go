package ebook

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

const infoCols = `book_id, file_name, size_bytes, uploaded_by, uploaded_at`

func scanInfo(row pgx.Row, extra ...any) (Info, error) {
	var i Info
	dest := append([]any{&i.BookID, &i.FileName, &i.SizeBytes, &i.UploadedBy, &i.UploadedAt}, extra...)
	if err := row.Scan(dest...); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Info{}, ErrNotFound
		}
		return Info{}, err
	}
	return i, nil
}

func (s *PGStore) Put(ctx context.Context, e Ebook) (Info, error) {
	return scanInfo(s.pool.QueryRow(ctx, `
		INSERT INTO ebooks (book_id, file_name, size_bytes, content, uploaded_by, uploaded_at)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (book_id) DO UPDATE SET file_name = EXCLUDED.file_name, size_bytes = EXCLUDED.size_bytes,
			content = EXCLUDED.content, uploaded_by = EXCLUDED.uploaded_by, uploaded_at = EXCLUDED.uploaded_at
		RETURNING `+infoCols, e.BookID, e.FileName, e.SizeBytes, e.Content, e.UploadedBy, e.UploadedAt))
}

func (s *PGStore) Get(ctx context.Context, bookID uuid.UUID) (Ebook, error) {
	var e Ebook
	info, err := scanInfo(s.pool.QueryRow(ctx, `SELECT `+infoCols+`, content FROM ebooks WHERE book_id = $1`, bookID), &e.Content)
	e.Info = info
	return e, err
}

func (s *PGStore) GetInfo(ctx context.Context, bookID uuid.UUID) (Info, error) {
	return scanInfo(s.pool.QueryRow(ctx, `SELECT `+infoCols+` FROM ebooks WHERE book_id = $1`, bookID))
}

func (s *PGStore) Delete(ctx context.Context, bookID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM ebooks WHERE book_id = $1`, bookID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PGStore) ListBookIDs(ctx context.Context) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT book_id FROM ebooks`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := make([]uuid.UUID, 0)
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
