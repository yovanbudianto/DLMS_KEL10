package session

import (
	"context"
	"errors"
	"time"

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

func (s *PGStore) Create(ctx context.Context, sess Session) (Session, error) {
	const q = `
		INSERT INTO sessions (id, user_id, token_hash, csrf_token, expires_at, created_at)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, user_id, token_hash, csrf_token, expires_at, revoked_at, created_at`
	var out Session
	err := s.pool.QueryRow(ctx, q, sess.ID, sess.UserID, sess.TokenHash, sess.CSRFToken, sess.ExpiresAt, sess.CreatedAt).
		Scan(&out.ID, &out.UserID, &out.TokenHash, &out.CSRFToken, &out.ExpiresAt, &out.RevokedAt, &out.CreatedAt)
	return out, err
}

func (s *PGStore) GetByTokenHash(ctx context.Context, hash string) (Session, error) {
	const q = `
		SELECT id, user_id, token_hash, csrf_token, expires_at, revoked_at, created_at
		FROM sessions WHERE token_hash = $1`
	var out Session
	err := s.pool.QueryRow(ctx, q, hash).
		Scan(&out.ID, &out.UserID, &out.TokenHash, &out.CSRFToken, &out.ExpiresAt, &out.RevokedAt, &out.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Session{}, ErrNotFound
		}
		return Session{}, err
	}
	return out, nil
}

func (s *PGStore) RevokeByTokenHash(ctx context.Context, hash string, revokedAt time.Time) error {
	const q = `UPDATE sessions SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL`
	tag, err := s.pool.Exec(ctx, q, hash, revokedAt)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PGStore) RevokeAllForUser(ctx context.Context, userID uuid.UUID, revokedAt time.Time) error {
	const q = `UPDATE sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL`
	_, err := s.pool.Exec(ctx, q, userID, revokedAt)
	return err
}

func (s *PGStore) DeleteExpired(ctx context.Context, before time.Time) (int64, error) {
	const q = `DELETE FROM sessions WHERE expires_at < $1`
	tag, err := s.pool.Exec(ctx, q, before)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}
