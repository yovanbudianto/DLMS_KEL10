package identity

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

func (s *PGStore) Create(ctx context.Context, u User) (User, error) {
	const q = `
		INSERT INTO users (id, email, full_name, password_hash, role, is_active, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id, email, full_name, password_hash, role, is_active, created_at, updated_at`
	var out User
	var roleStr string
	err := s.pool.QueryRow(ctx, q, u.ID, u.Email, u.FullName, u.PasswordHash, string(u.Role), u.IsActive, u.CreatedAt, u.UpdatedAt).
		Scan(&out.ID, &out.Email, &out.FullName, &out.PasswordHash, &roleStr, &out.IsActive, &out.CreatedAt, &out.UpdatedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return User{}, ErrEmailExists
		}
		return User{}, err
	}
	out.Role = Role(roleStr)
	return out, nil
}

func (s *PGStore) GetByID(ctx context.Context, id uuid.UUID) (User, error) {
	const q = `
		SELECT id, email, full_name, password_hash, role, is_active, created_at, updated_at
		FROM users WHERE id = $1`
	return s.scanOne(ctx, q, id)
}

func (s *PGStore) GetByEmail(ctx context.Context, email string) (User, error) {
	const q = `
		SELECT id, email, full_name, password_hash, role, is_active, created_at, updated_at
		FROM users WHERE lower(email) = lower($1)`
	return s.scanOne(ctx, q, email)
}

func (s *PGStore) UpdateProfile(ctx context.Context, id uuid.UUID, fullName string, updatedAt time.Time) (User, error) {
	const q = `
		UPDATE users SET full_name = $2, updated_at = $3
		WHERE id = $1
		RETURNING id, email, full_name, password_hash, role, is_active, created_at, updated_at`
	return s.scanOne(ctx, q, id, fullName, updatedAt)
}

func (s *PGStore) UpdateRole(ctx context.Context, id uuid.UUID, role Role, updatedAt time.Time) (User, error) {
	const q = `
		UPDATE users SET role = $2, updated_at = $3
		WHERE id = $1
		RETURNING id, email, full_name, password_hash, role, is_active, created_at, updated_at`
	return s.scanOne(ctx, q, id, string(role), updatedAt)
}

func (s *PGStore) SetActive(ctx context.Context, id uuid.UUID, active bool, updatedAt time.Time) (User, error) {
	const q = `
		UPDATE users SET is_active = $2, updated_at = $3
		WHERE id = $1
		RETURNING id, email, full_name, password_hash, role, is_active, created_at, updated_at`
	return s.scanOne(ctx, q, id, active, updatedAt)
}

func (s *PGStore) UpdatePassword(ctx context.Context, id uuid.UUID, passwordHash string, updatedAt time.Time) error {
	tag, err := s.pool.Exec(ctx, `UPDATE users SET password_hash = $2, updated_at = $3 WHERE id = $1`, id, passwordHash, updatedAt)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PGStore) CreatePasswordReset(ctx context.Context, r PasswordReset) error {
	_, _ = s.pool.Exec(ctx, `UPDATE password_resets SET used_at = $2 WHERE user_id = $1 AND used_at IS NULL`, r.UserID, r.CreatedAt)
	const q = `
		INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
		VALUES ($1, $2, $3, $4, $5)`
	_, err := s.pool.Exec(ctx, q, r.ID, r.UserID, r.TokenHash, r.ExpiresAt, r.CreatedAt)
	return err
}

func (s *PGStore) GetPasswordResetByHash(ctx context.Context, tokenHash string) (PasswordReset, error) {
	const q = `
		SELECT id, user_id, token_hash, expires_at, used_at, created_at
		FROM password_resets WHERE token_hash = $1`
	var out PasswordReset
	err := s.pool.QueryRow(ctx, q, tokenHash).
		Scan(&out.ID, &out.UserID, &out.TokenHash, &out.ExpiresAt, &out.UsedAt, &out.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return PasswordReset{}, ErrNotFound
		}
		return PasswordReset{}, err
	}
	return out, nil
}

func (s *PGStore) MarkPasswordResetUsed(ctx context.Context, id uuid.UUID, usedAt time.Time) error {
	_, err := s.pool.Exec(ctx, `UPDATE password_resets SET used_at = $2 WHERE id = $1`, id, usedAt)
	return err
}

func (s *PGStore) List(ctx context.Context, filter ListFilter) (ListResult, error) {
	conds := []string{"1=1"}
	args := []any{}
	idx := 1

	if q := strings.TrimSpace(filter.Query); q != "" {
		conds = append(conds, fmt.Sprintf("(email ILIKE $%d OR full_name ILIKE $%d)", idx, idx))
		args = append(args, "%"+q+"%")
		idx++
	}
	if filter.Role != "" {
		conds = append(conds, fmt.Sprintf("role = $%d", idx))
		args = append(args, string(filter.Role))
		idx++
	}

	where := strings.Join(conds, " AND ")
	var total int
	if err := s.pool.QueryRow(ctx, "SELECT COUNT(*) FROM users WHERE "+where, args...).Scan(&total); err != nil {
		return ListResult{}, err
	}

	offset := (filter.Page - 1) * filter.Limit
	listQuery := fmt.Sprintf(`
		SELECT id, email, full_name, password_hash, role, is_active, created_at, updated_at
		FROM users WHERE %s
		ORDER BY created_at DESC
		LIMIT $%d OFFSET $%d`, where, idx, idx+1)
	args = append(args, filter.Limit, offset)

	rows, err := s.pool.Query(ctx, listQuery, args...)
	if err != nil {
		return ListResult{}, err
	}
	defer rows.Close()

	items := make([]User, 0)
	for rows.Next() {
		var u User
		var roleStr string
		if err := rows.Scan(&u.ID, &u.Email, &u.FullName, &u.PasswordHash, &roleStr, &u.IsActive, &u.CreatedAt, &u.UpdatedAt); err != nil {
			return ListResult{}, err
		}
		u.Role = Role(roleStr)
		items = append(items, u)
	}
	if err := rows.Err(); err != nil {
		return ListResult{}, err
	}
	return ListResult{Items: items, Total: total, Page: filter.Page, Limit: filter.Limit}, nil
}

func (s *PGStore) scanOne(ctx context.Context, query string, args ...any) (User, error) {
	var u User
	var roleStr string
	err := s.pool.QueryRow(ctx, query, args...).
		Scan(&u.ID, &u.Email, &u.FullName, &u.PasswordHash, &roleStr, &u.IsActive, &u.CreatedAt, &u.UpdatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return User{}, ErrNotFound
		}
		return User{}, err
	}
	u.Role = Role(roleStr)
	return u, nil
}
