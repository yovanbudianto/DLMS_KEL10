package verification

import (
	"context"
	"errors"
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

const cols = `id, user_id, document_type, document_number, institution, image_mime, status,
	reject_reason, reviewed_by, submitted_at, reviewed_at`

func scan(row pgx.Row, withImage bool) (Verification, error) {
	var v Verification
	var docType, status string
	dest := []any{&v.ID, &v.UserID, &docType, &v.DocNumber, &v.Institution, &v.ImageMime, &status,
		&v.RejectReason, &v.ReviewedBy, &v.SubmittedAt, &v.ReviewedAt}
	if withImage {
		dest = append(dest, &v.Image)
	}
	if err := row.Scan(dest...); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Verification{}, ErrNotFound
		}
		return Verification{}, err
	}
	v.DocType, v.Status = DocType(docType), Status(status)
	return v, nil
}

func (s *PGStore) Save(ctx context.Context, v Verification) (Verification, error) {
	const q = `
		INSERT INTO identity_verifications
			(id, user_id, document_type, document_number, institution, image_mime, image, status,
			 reject_reason, reviewed_by, submitted_at, reviewed_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '', NULL, $9, NULL)
		ON CONFLICT (user_id) DO UPDATE SET
			id = EXCLUDED.id, document_type = EXCLUDED.document_type,
			document_number = EXCLUDED.document_number, institution = EXCLUDED.institution,
			image_mime = EXCLUDED.image_mime, image = EXCLUDED.image, status = EXCLUDED.status,
			reject_reason = '', reviewed_by = NULL, submitted_at = EXCLUDED.submitted_at, reviewed_at = NULL
		RETURNING ` + cols
	out, err := scan(s.pool.QueryRow(ctx, q, v.ID, v.UserID, string(v.DocType), v.DocNumber, v.Institution,
		v.ImageMime, v.Image, string(v.Status), v.SubmittedAt), false)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return Verification{}, ErrDocumentInUse
		}
		return Verification{}, err
	}
	return out, nil
}

func (s *PGStore) GetByID(ctx context.Context, id uuid.UUID) (Verification, error) {
	return scan(s.pool.QueryRow(ctx, `SELECT `+cols+`, image FROM identity_verifications WHERE id = $1`, id), true)
}

func (s *PGStore) GetByUser(ctx context.Context, userID uuid.UUID) (Verification, error) {
	return scan(s.pool.QueryRow(ctx, `SELECT `+cols+` FROM identity_verifications WHERE user_id = $1`, userID), false)
}

func (s *PGStore) FindByDocument(ctx context.Context, docType DocType, number string) (Verification, error) {
	return scan(s.pool.QueryRow(ctx, `SELECT `+cols+` FROM identity_verifications
		WHERE document_type = $1 AND document_number = $2`, string(docType), number), false)
}

func (s *PGStore) SetReview(ctx context.Context, id uuid.UUID, status Status, reason string, reviewer uuid.UUID, at time.Time) (Verification, error) {
	return scan(s.pool.QueryRow(ctx, `UPDATE identity_verifications
		SET status = $2, reject_reason = $3, reviewed_by = $4, reviewed_at = $5
		WHERE id = $1 RETURNING `+cols, id, string(status), reason, reviewer, at), false)
}

func (s *PGStore) List(ctx context.Context, f ListFilter) (ListResult, error) {
	order := "submitted_at DESC"
	if f.Status == StatusPending {
		order = "submitted_at ASC"
	}
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM identity_verifications
		WHERE ($1 = '' OR status = $1)`, string(f.Status)).Scan(&total); err != nil {
		return ListResult{}, err
	}
	rows, err := s.pool.Query(ctx, `SELECT `+cols+` FROM identity_verifications
		WHERE ($1 = '' OR status = $1) ORDER BY `+order+` LIMIT $2 OFFSET $3`,
		string(f.Status), f.Limit, (f.Page-1)*f.Limit)
	if err != nil {
		return ListResult{}, err
	}
	defer rows.Close()
	items := make([]Verification, 0)
	for rows.Next() {
		v, err := scan(rows, false)
		if err != nil {
			return ListResult{}, err
		}
		items = append(items, v)
	}
	return ListResult{Items: items, Total: total, Page: f.Page, Limit: f.Limit}, rows.Err()
}

func (s *PGStore) CountByStatus(ctx context.Context, status Status) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `SELECT count(*) FROM identity_verifications WHERE status = $1`, string(status)).Scan(&n)
	return n, err
}
