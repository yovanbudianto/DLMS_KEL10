package circulation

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

const loanSelectCols = `id, book_id, user_id, status, requested_at, borrowed_at, due_at, returned_at, renew_count, late_days, fine_amount, incident_type, incident_note, recommended_compensation, final_compensation, compensation_status`

func (s *PGStore) Create(ctx context.Context, l Loan) (Loan, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Loan{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, l.UserID.String()); err != nil {
		return Loan{}, err
	}

	var alreadyOpen bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM loans
			WHERE user_id = $1 AND book_id = $2 AND status IN ('pending', 'active', 'overdue')
		)`, l.UserID, l.BookID).Scan(&alreadyOpen); err != nil {
		return Loan{}, err
	}
	if alreadyOpen {
		return Loan{}, ErrAlreadyBorrowed
	}

	var activeCount int
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*) FROM loans
		WHERE user_id = $1 AND status IN ('pending', 'active', 'overdue')`, l.UserID).Scan(&activeCount); err != nil {
		return Loan{}, err
	}
	if activeCount >= MaxActiveLoans {
		return Loan{}, ErrLoanLimitReached
	}

	const q = `
		INSERT INTO loans (
			id, book_id, user_id, status, requested_at, borrowed_at, due_at,
			renew_count, late_days, fine_amount, incident_type, incident_note,
			recommended_compensation, final_compensation, compensation_status
		)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
		RETURNING ` + loanSelectCols
	out, err := scanLoan(tx.QueryRow(ctx, q,
		l.ID, l.BookID, l.UserID, string(l.Status), l.RequestedAt, l.BorrowedAt, l.DueAt,
		l.RenewCount, l.LateDays, l.FineAmount, string(l.IncidentType), l.IncidentNote,
		l.RecommendedCompensation, l.FinalCompensation, string(l.CompensationStatus),
	))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return Loan{}, ErrAlreadyBorrowed
		}
		return Loan{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Loan{}, err
	}
	return out, nil
}

func (s *PGStore) GetByID(ctx context.Context, id uuid.UUID) (Loan, error) {
	const q = `SELECT ` + loanSelectCols + ` FROM loans WHERE id = $1`
	out, err := scanLoan(s.pool.QueryRow(ctx, q, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Loan{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) GetActiveByUserAndBook(ctx context.Context, userID, bookID uuid.UUID) (Loan, error) {
	const q = `
		SELECT ` + loanSelectCols + `
		FROM loans WHERE user_id = $1 AND book_id = $2 AND status IN ('pending', 'active', 'overdue')
		LIMIT 1`
	out, err := scanLoan(s.pool.QueryRow(ctx, q, userID, bookID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Loan{}, ErrNotFound
	}
	return out, err
}

func (s *PGStore) HasBorrowed(ctx context.Context, userID, bookID uuid.UUID) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM loans WHERE user_id = $1 AND book_id = $2
		AND status IN ('active', 'overdue', 'returned'))`, userID, bookID).Scan(&ok)
	return ok, err
}

func (s *PGStore) CountActiveByUser(ctx context.Context, userID uuid.UUID) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM loans WHERE user_id = $1 AND status IN ('pending', 'active', 'overdue')`, userID).Scan(&n)
	return n, err
}

func (s *PGStore) Update(ctx context.Context, l Loan) (Loan, error) {
	const q = `
		UPDATE loans
		SET status = $2, borrowed_at = $3, due_at = $4, returned_at = $5,
		    renew_count = $6, late_days = $7, fine_amount = $8,
		    incident_type = $9, incident_note = $10,
		    recommended_compensation = $11, final_compensation = $12,
		    compensation_status = $13
		WHERE id = $1
		RETURNING ` + loanSelectCols
	out, err := scanLoan(s.pool.QueryRow(ctx, q,
		l.ID, string(l.Status), l.BorrowedAt, l.DueAt, l.ReturnedAt,
		l.RenewCount, l.LateDays, l.FineAmount,
		string(l.IncidentType), l.IncidentNote,
		l.RecommendedCompensation, l.FinalCompensation,
		string(l.CompensationStatus),
	))
	if errors.Is(err, pgx.ErrNoRows) {
		return Loan{}, ErrNotFound
	}
	return out, err
}

func uuidStrings(ids []uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	return out
}

func (s *PGStore) List(ctx context.Context, filter ListFilter) (ListResult, error) {
	conds := []string{"1=1"}
	args := []any{}
	idx := 1

	if filter.UserID != nil {
		conds = append(conds, fmt.Sprintf("user_id = $%d", idx))
		args = append(args, *filter.UserID)
		idx++
	}
	if filter.Status != "" {
		if filter.Status == StatusOverdue {
			now := filter.Now
			if now.IsZero() {
				now = time.Now().UTC()
			}
			conds = append(conds, fmt.Sprintf("(status = 'overdue' OR (status = 'active' AND due_at < $%d))", idx))
			args = append(args, now)
			idx++
		} else {
			conds = append(conds, fmt.Sprintf("status = $%d", idx))
			args = append(args, string(filter.Status))
			idx++
		}
	}

	if filter.CompensationStatus != "" {
		conds = append(conds, fmt.Sprintf("compensation_status = $%d", idx))
		args = append(args, string(filter.CompensationStatus))
		idx++
	}
	if filter.Search {
		conds = append(conds, fmt.Sprintf("(user_id = ANY($%d::uuid[]) OR book_id = ANY($%d::uuid[]))", idx, idx+1))
		args = append(args, uuidStrings(filter.MatchUserIDs), uuidStrings(filter.MatchBookIDs))
		idx += 2
	}
	if filter.RequestedFrom != nil {
		conds = append(conds, fmt.Sprintf("requested_at >= $%d", idx))
		args = append(args, *filter.RequestedFrom)
		idx++
	}
	if filter.RequestedTo != nil {
		conds = append(conds, fmt.Sprintf("requested_at < $%d", idx))
		args = append(args, *filter.RequestedTo)
		idx++
	}

	where := strings.Join(conds, " AND ")
	var total int
	if err := s.pool.QueryRow(ctx, "SELECT COUNT(*) FROM loans WHERE "+where, args...).Scan(&total); err != nil {
		return ListResult{}, err
	}

	offset := (filter.Page - 1) * filter.Limit
	q := fmt.Sprintf(`
		SELECT %s
		FROM loans WHERE %s ORDER BY requested_at DESC LIMIT $%d OFFSET $%d`, loanSelectCols, where, idx, idx+1)
	args = append(args, filter.Limit, offset)

	rows, err := s.pool.Query(ctx, q, args...)
	if err != nil {
		return ListResult{}, err
	}
	defer rows.Close()

	items := make([]Loan, 0)
	for rows.Next() {
		l, err := scanLoanRow(rows)
		if err != nil {
			return ListResult{}, err
		}
		items = append(items, l)
	}
	return ListResult{Items: items, Total: total, Page: filter.Page, Limit: filter.Limit}, rows.Err()
}

func scanLoan(row pgx.Row) (Loan, error) {
	var l Loan
	var st, inc, comp string
	err := row.Scan(
		&l.ID, &l.BookID, &l.UserID, &st, &l.RequestedAt, &l.BorrowedAt, &l.DueAt, &l.ReturnedAt,
		&l.RenewCount, &l.LateDays, &l.FineAmount, &inc, &l.IncidentNote,
		&l.RecommendedCompensation, &l.FinalCompensation, &comp,
	)
	l.Status = Status(st)
	l.IncidentType = IncidentType(inc)
	l.CompensationStatus = CompensationStatus(comp)
	return l, err
}

func scanLoanRow(rows pgx.Rows) (Loan, error) {
	var l Loan
	var st, inc, comp string
	err := rows.Scan(
		&l.ID, &l.BookID, &l.UserID, &st, &l.RequestedAt, &l.BorrowedAt, &l.DueAt, &l.ReturnedAt,
		&l.RenewCount, &l.LateDays, &l.FineAmount, &inc, &l.IncidentNote,
		&l.RecommendedCompensation, &l.FinalCompensation, &comp,
	)
	l.Status = Status(st)
	l.IncidentType = IncidentType(inc)
	l.CompensationStatus = CompensationStatus(comp)
	return l, err
}
