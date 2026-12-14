package reservation

import (
	"context"
	"errors"
	"fmt"
	"strings"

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

func (s *PGStore) Create(ctx context.Context, r Reservation) (Reservation, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Reservation{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, r.BookID.String()); err != nil {
		return Reservation{}, err
	}

	var alreadyOpen bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM reservations
			WHERE user_id = $1 AND book_id = $2 AND status IN ('waiting', 'ready')
		)`, r.UserID, r.BookID).Scan(&alreadyOpen); err != nil {
		return Reservation{}, err
	}
	if alreadyOpen {
		return Reservation{}, ErrAlreadyReserved
	}

	var userOpenCount int
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*) FROM reservations
		WHERE user_id = $1 AND status IN ('waiting', 'ready')`, r.UserID).Scan(&userOpenCount); err != nil {
		return Reservation{}, err
	}
	if userOpenCount >= MaxActiveReservations {
		return Reservation{}, ErrReservationLimitReached
	}

	var bookOpenCount int
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*) FROM reservations
		WHERE book_id = $1 AND status IN ('waiting', 'ready')`, r.BookID).Scan(&bookOpenCount); err != nil {
		return Reservation{}, err
	}
	r.QueuePosition = bookOpenCount + 1

	const q = `
		INSERT INTO reservations (id, book_id, user_id, status, queue_position, created_at, ready_at, expires_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
		RETURNING id, book_id, user_id, status, queue_position, created_at, ready_at, expires_at`
	out, err := scanRes(tx.QueryRow(ctx, q, r.ID, r.BookID, r.UserID, string(r.Status), r.QueuePosition, r.CreatedAt, r.ReadyAt, r.ExpiresAt))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return Reservation{}, ErrAlreadyReserved
		}
		return Reservation{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Reservation{}, err
	}
	return out, nil
}

func (s *PGStore) GetByID(ctx context.Context, id uuid.UUID) (Reservation, error) {
	const q = `SELECT id, book_id, user_id, status, queue_position, created_at, ready_at, expires_at FROM reservations WHERE id = $1`
	out, err := scanRes(s.pool.QueryRow(ctx, q, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Reservation{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) GetOpenByUserAndBook(ctx context.Context, userID, bookID uuid.UUID) (Reservation, error) {
	const q = `
		SELECT id, book_id, user_id, status, queue_position, created_at, ready_at, expires_at
		FROM reservations WHERE user_id = $1 AND book_id = $2 AND status IN ('waiting', 'ready') LIMIT 1`
	out, err := scanRes(s.pool.QueryRow(ctx, q, userID, bookID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Reservation{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) CountOpenByUser(ctx context.Context, userID uuid.UUID) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM reservations WHERE user_id = $1 AND status IN ('waiting', 'ready')`, userID).Scan(&n)
	return n, err
}

func (s *PGStore) CountOpenForBook(ctx context.Context, bookID uuid.UUID) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM reservations WHERE book_id = $1 AND status IN ('waiting', 'ready')`, bookID).Scan(&n)
	return n, err
}

func (s *PGStore) Update(ctx context.Context, r Reservation) (Reservation, error) {
	const q = `
		UPDATE reservations SET status=$2, queue_position=$3, ready_at=$4, expires_at=$5
		WHERE id=$1
		RETURNING id, book_id, user_id, status, queue_position, created_at, ready_at, expires_at`
	out, err := scanRes(s.pool.QueryRow(ctx, q, r.ID, string(r.Status), r.QueuePosition, r.ReadyAt, r.ExpiresAt))
	if errors.Is(err, pgx.ErrNoRows) {
		return Reservation{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) GetNextWaitingForBook(ctx context.Context, bookID uuid.UUID) (Reservation, error) {
	const q = `
		SELECT id, book_id, user_id, status, queue_position, created_at, ready_at, expires_at
		FROM reservations WHERE book_id = $1 AND status = 'waiting'
		ORDER BY queue_position ASC, created_at ASC LIMIT 1`
	out, err := scanRes(s.pool.QueryRow(ctx, q, bookID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Reservation{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) RebalanceQueue(ctx context.Context, bookID uuid.UUID) error {
	const q = `
		WITH ranked AS (
			SELECT id, ROW_NUMBER() OVER (ORDER BY CASE WHEN status = 'ready' THEN 0 ELSE 1 END, created_at ASC) AS pos
			FROM reservations
			WHERE book_id = $1 AND status IN ('waiting', 'ready')
		)
		UPDATE reservations r
		SET queue_position = ranked.pos
		FROM ranked
		WHERE r.id = ranked.id`
	_, err := s.pool.Exec(ctx, q, bookID)
	return err
}

func (s *PGStore) List(ctx context.Context, filter ListFilter) ([]Reservation, error) {
	conds := []string{"1=1"}
	args := []any{}
	idx := 1
	if filter.UserID != nil {
		conds = append(conds, fmt.Sprintf("user_id = $%d", idx))
		args = append(args, *filter.UserID)
		idx++
	}
	if filter.Status != "" {
		conds = append(conds, fmt.Sprintf("status = $%d", idx))
		args = append(args, string(filter.Status))
		idx++
	}
	q := fmt.Sprintf(`
		SELECT id, book_id, user_id, status, queue_position, created_at, ready_at, expires_at
		FROM reservations WHERE %s ORDER BY created_at DESC`, strings.Join(conds, " AND "))
	rows, err := s.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Reservation, 0)
	for rows.Next() {
		var r Reservation
		var st string
		if err := rows.Scan(&r.ID, &r.BookID, &r.UserID, &st, &r.QueuePosition, &r.CreatedAt, &r.ReadyAt, &r.ExpiresAt); err != nil {
			return nil, err
		}
		r.Status = Status(st)
		out = append(out, r)
	}
	return out, rows.Err()
}

func scanRes(row pgx.Row) (Reservation, error) {
	var r Reservation
	var st string
	err := row.Scan(&r.ID, &r.BookID, &r.UserID, &st, &r.QueuePosition, &r.CreatedAt, &r.ReadyAt, &r.ExpiresAt)
	r.Status = Status(st)
	return r, err
}

func (s *PGStore) DeleteByBook(ctx context.Context, bookID uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM reservations WHERE book_id = $1`, bookID)
	return err
}
