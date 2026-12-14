package readinglist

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

func (s *PGStore) Create(ctx context.Context, rl ReadingList) (ReadingList, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return ReadingList{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, rl.UserID.String()); err != nil {
		return ReadingList{}, err
	}
	var dup bool
	cutoff := rl.CreatedAt.Add(-DuplicateWindow)
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM reading_lists
			WHERE user_id = $1 AND LOWER(title) = LOWER($2) AND created_at > $3
		)`, rl.UserID, rl.Title, cutoff).Scan(&dup); err != nil {
		return ReadingList{}, err
	}
	if dup {
		return ReadingList{}, ErrDuplicate
	}

	const q = `
		INSERT INTO reading_lists (id, user_id, title, description, is_public, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		RETURNING id, user_id, title, description, is_public, created_at, updated_at`
	var out ReadingList
	if err := tx.QueryRow(ctx, q, rl.ID, rl.UserID, rl.Title, rl.Description, rl.IsPublic, rl.CreatedAt, rl.UpdatedAt).
		Scan(&out.ID, &out.UserID, &out.Title, &out.Description, &out.IsPublic, &out.CreatedAt, &out.UpdatedAt); err != nil {
		return ReadingList{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return ReadingList{}, err
	}
	return out, nil
}

func (s *PGStore) GetByID(ctx context.Context, id uuid.UUID) (ReadingList, error) {
	const q = `
		SELECT rl.id, rl.user_id, rl.title, rl.description, rl.is_public,
		       (SELECT COUNT(*) FROM reading_list_items rli WHERE rli.list_id = rl.id) AS item_count,
		       rl.created_at, rl.updated_at
		FROM reading_lists rl WHERE rl.id = $1`
	var out ReadingList
	err := s.pool.QueryRow(ctx, q, id).
		Scan(&out.ID, &out.UserID, &out.Title, &out.Description, &out.IsPublic, &out.ItemCount, &out.CreatedAt, &out.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return ReadingList{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) Update(ctx context.Context, rl ReadingList) (ReadingList, error) {
	const q = `
		UPDATE reading_lists SET title=$2, description=$3, is_public=$4, updated_at=$5
		WHERE id=$1
		RETURNING id, user_id, title, description, is_public, created_at, updated_at`
	var out ReadingList
	err := s.pool.QueryRow(ctx, q, rl.ID, rl.Title, rl.Description, rl.IsPublic, rl.UpdatedAt).
		Scan(&out.ID, &out.UserID, &out.Title, &out.Description, &out.IsPublic, &out.CreatedAt, &out.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return ReadingList{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) Delete(ctx context.Context, id uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM reading_lists WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PGStore) ListAccessible(ctx context.Context, userID uuid.UUID) ([]ReadingList, error) {
	const q = `
		SELECT rl.id, rl.user_id, rl.title, rl.description, rl.is_public,
		       (SELECT COUNT(*) FROM reading_list_items rli WHERE rli.list_id = rl.id) AS item_count,
		       rl.created_at, rl.updated_at
		FROM reading_lists rl
		WHERE rl.user_id = $1 OR rl.is_public = TRUE
		ORDER BY rl.updated_at DESC`
	rows, err := s.pool.Query(ctx, q, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]ReadingList, 0)
	for rows.Next() {
		var rl ReadingList
		if err := rows.Scan(&rl.ID, &rl.UserID, &rl.Title, &rl.Description, &rl.IsPublic, &rl.ItemCount, &rl.CreatedAt, &rl.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, rl)
	}
	return out, rows.Err()
}

func (s *PGStore) AddItem(ctx context.Context, item ListItem) (ListItem, error) {
	const q = `
		INSERT INTO reading_list_items (list_id, book_id, note, added_at)
		VALUES ($1,$2,$3,$4)
		ON CONFLICT (list_id, book_id) DO UPDATE SET note = EXCLUDED.note
		RETURNING list_id, book_id, note, added_at`
	var out ListItem
	err := s.pool.QueryRow(ctx, q, item.ListID, item.BookID, item.Note, item.AddedAt).
		Scan(&out.ListID, &out.BookID, &out.Note, &out.AddedAt)
	return out, err
}

func (s *PGStore) RemoveItem(ctx context.Context, listID, bookID uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM reading_list_items WHERE list_id = $1 AND book_id = $2`, listID, bookID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrItemNotFound
	}
	return nil
}

func (s *PGStore) ListItems(ctx context.Context, listID uuid.UUID) ([]ListItem, error) {
	const q = `SELECT list_id, book_id, note, added_at FROM reading_list_items WHERE list_id = $1 ORDER BY added_at DESC`
	rows, err := s.pool.Query(ctx, q, listID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]ListItem, 0)
	for rows.Next() {
		var it ListItem
		if err := rows.Scan(&it.ListID, &it.BookID, &it.Note, &it.AddedAt); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, rows.Err()
}

func (s *PGStore) RemoveItemEverywhere(ctx context.Context, bookID uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM reading_list_items WHERE book_id = $1`, bookID)
	return err
}
