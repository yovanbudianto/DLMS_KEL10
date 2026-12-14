// Package verification is the concept that checks a member's identity document
// (KTP or student card/KTM) before the member may borrow or reserve books.
//
// Purpose: give the library a guarantee of who is borrowing its physical books.
// State:   one verification record per user (document type, number, photo, status).
// Actions: Submit (or resubmit after rejection), Approve, Reject.
package verification

import (
	"bytes"
	"context"
	"errors"
	"image"
	_ "image/jpeg" // register decoders for DecodeConfig
	_ "image/png"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

type DocType string

const (
	DocKTP DocType = "ktp" // Kartu Tanda Penduduk (NIK, 16 digits)
	DocKTM DocType = "ktm" // Kartu Tanda Mahasiswa (NIM)
)

type Status string

const (
	StatusPending  Status = "pending"
	StatusVerified Status = "verified"
	StatusRejected Status = "rejected"
)

const (
	MaxImageBytes = 2 << 20 // 2 MiB
	minImageBytes = 2 << 10 // 2 KiB: anything smaller is not a readable card photo
	minImageSide  = 300
)

var (
	ErrNotFound           = errors.New("verification: not found")
	ErrInvalidDocType     = errors.New("verification: document type must be ktp or ktm")
	ErrInvalidNIK         = errors.New("verification: NIK must be 16 digits with a valid province code and birth date")
	ErrInvalidNIM         = errors.New("verification: student number (NIM) must be 5-20 letters or digits")
	ErrInvalidInstitution = errors.New("verification: institution name must be between 3 and 120 characters")
	ErrInvalidImage       = errors.New("verification: document photo must be a clear JPG or PNG image, at least 300 pixels wide and at most 2 MB")
	ErrDocumentInUse      = errors.New("verification: this identity number is already used by another account")
	ErrAlreadySubmitted   = errors.New("verification: a document is already waiting for review or verified")
	ErrNotPending         = errors.New("verification: only pending submissions can be reviewed")
	ErrInvalidReason      = errors.New("verification: rejection reason must be between 3 and 300 characters")
	ErrInvalidIDs         = errors.New("verification: invalid identifiers")
	ErrInvalidStatus      = errors.New("verification: invalid status filter")
)

type Verification struct {
	ID           uuid.UUID  `json:"id"`
	UserID       uuid.UUID  `json:"user_id"`
	DocType      DocType    `json:"document_type"`
	DocNumber    string     `json:"document_number"`
	Institution  string     `json:"institution,omitempty"`
	ImageMime    string     `json:"-"`
	Image        []byte     `json:"-"`
	Status       Status     `json:"status"`
	RejectReason string     `json:"reject_reason,omitempty"`
	ReviewedBy   *uuid.UUID `json:"reviewed_by,omitempty"`
	SubmittedAt  time.Time  `json:"submitted_at"`
	ReviewedAt   *time.Time `json:"reviewed_at,omitempty"`
}

// Masked hides the middle of the identity number for views that do not need it.
func (v Verification) Masked() Verification {
	n := v.DocNumber
	if len(n) > 6 {
		v.DocNumber = n[:4] + strings.Repeat("•", len(n)-6) + n[len(n)-2:]
	}
	return v
}

type Submission struct {
	DocType     DocType
	DocNumber   string
	Institution string
	Image       []byte
}

type ListFilter struct {
	Status Status
	Page   int
	Limit  int
}

type ListResult struct {
	Items []Verification `json:"items"`
	Total int            `json:"total"`
	Page  int            `json:"page"`
	Limit int            `json:"limit"`
}

type Store interface {
	// Save inserts or replaces the single record owned by v.UserID.
	Save(ctx context.Context, v Verification) (Verification, error)
	GetByID(ctx context.Context, id uuid.UUID) (Verification, error)
	GetByUser(ctx context.Context, userID uuid.UUID) (Verification, error)
	// FindByDocument returns the record that uses this document number, if any.
	FindByDocument(ctx context.Context, docType DocType, number string) (Verification, error)
	SetReview(ctx context.Context, id uuid.UUID, status Status, reason string, reviewer uuid.UUID, at time.Time) (Verification, error)
	List(ctx context.Context, filter ListFilter) (ListResult, error)
	CountByStatus(ctx context.Context, status Status) (int, error)
}

type Concept struct {
	store Store
	now   func() time.Time
}

func New(store Store) *Concept {
	return &Concept{store: store, now: func() time.Time { return time.Now().UTC() }}
}

// Validate checks a submission without storing anything and returns it normalized.
func (c *Concept) Validate(ctx context.Context, userID uuid.UUID, in Submission) (Submission, error) {
	in.DocType = DocType(strings.ToLower(strings.TrimSpace(string(in.DocType))))
	in.DocNumber = strings.ToUpper(strings.Join(strings.Fields(in.DocNumber), ""))
	in.DocNumber = strings.NewReplacer("-", "", ".", "").Replace(in.DocNumber)
	in.Institution = strings.TrimSpace(in.Institution)
	switch in.DocType {
	case DocKTP:
		if !ValidNIK(in.DocNumber) {
			return in, ErrInvalidNIK
		}
		in.Institution = ""
	case DocKTM:
		if !nimPattern.MatchString(in.DocNumber) {
			return in, ErrInvalidNIM
		}
		if n := utf8.RuneCountInString(in.Institution); n < 3 || n > 120 {
			return in, ErrInvalidInstitution
		}
	default:
		return in, ErrInvalidDocType
	}
	if _, err := ImageMime(in.Image); err != nil {
		return in, err
	}
	existing, err := c.store.FindByDocument(ctx, in.DocType, in.DocNumber)
	if err == nil && existing.UserID != userID {
		return in, ErrDocumentInUse
	}
	if err != nil && !errors.Is(err, ErrNotFound) {
		return in, err
	}
	return in, nil
}

// Submit stores a document for review. A user may resubmit only when they have
// no record yet or their last one was rejected.
func (c *Concept) Submit(ctx context.Context, userID uuid.UUID, in Submission) (Verification, error) {
	if userID == uuid.Nil {
		return Verification{}, ErrInvalidIDs
	}
	cur, err := c.store.GetByUser(ctx, userID)
	switch {
	case err == nil && cur.Status != StatusRejected:
		return Verification{}, ErrAlreadySubmitted
	case err != nil && !errors.Is(err, ErrNotFound):
		return Verification{}, err
	}
	in, err = c.Validate(ctx, userID, in)
	if err != nil {
		return Verification{}, err
	}
	mime, _ := ImageMime(in.Image)
	v := Verification{
		ID:          uuid.New(),
		UserID:      userID,
		DocType:     in.DocType,
		DocNumber:   in.DocNumber,
		Institution: in.Institution,
		ImageMime:   mime,
		Image:       in.Image,
		Status:      StatusPending,
		SubmittedAt: c.now(),
	}
	if cur.ID != uuid.Nil {
		v.ID = cur.ID
	}
	return c.store.Save(ctx, v)
}

func (c *Concept) Approve(ctx context.Context, id, reviewer uuid.UUID) (Verification, error) {
	return c.review(ctx, id, reviewer, StatusVerified, "")
}

func (c *Concept) Reject(ctx context.Context, id, reviewer uuid.UUID, reason string) (Verification, error) {
	reason = strings.TrimSpace(reason)
	if n := utf8.RuneCountInString(reason); n < 3 || n > 300 {
		return Verification{}, ErrInvalidReason
	}
	return c.review(ctx, id, reviewer, StatusRejected, reason)
}

func (c *Concept) review(ctx context.Context, id, reviewer uuid.UUID, status Status, reason string) (Verification, error) {
	if id == uuid.Nil || reviewer == uuid.Nil {
		return Verification{}, ErrInvalidIDs
	}
	cur, err := c.store.GetByID(ctx, id)
	if err != nil {
		return Verification{}, err
	}
	if cur.Status != StatusPending {
		return Verification{}, ErrNotPending
	}
	return c.store.SetReview(ctx, id, status, reason, reviewer, c.now())
}

func (c *Concept) GetByUser(ctx context.Context, userID uuid.UUID) (Verification, error) {
	return c.store.GetByUser(ctx, userID)
}

func (c *Concept) GetByID(ctx context.Context, id uuid.UUID) (Verification, error) {
	return c.store.GetByID(ctx, id)
}

// IsVerified reports whether the user has an approved document.
func (c *Concept) IsVerified(ctx context.Context, userID uuid.UUID) (bool, error) {
	v, err := c.store.GetByUser(ctx, userID)
	if errors.Is(err, ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return v.Status == StatusVerified, nil
}

func (c *Concept) List(ctx context.Context, f ListFilter) (ListResult, error) {
	switch f.Status {
	case "", StatusPending, StatusVerified, StatusRejected:
	default:
		return ListResult{}, ErrInvalidStatus
	}
	if f.Page < 1 {
		f.Page = 1
	}
	if f.Limit < 1 || f.Limit > 100 {
		f.Limit = 20
	}
	return c.store.List(ctx, f)
}

func (c *Concept) CountPending(ctx context.Context) (int, error) {
	return c.store.CountByStatus(ctx, StatusPending)
}

var nimPattern = regexp.MustCompile(`^[A-Z0-9]{5,20}$`)

// ValidNIK checks the structure of an Indonesian NIK: 16 digits, a province
// code 11-94, and a birth date DDMMYY where women add 40 to the day.
func ValidNIK(nik string) bool {
	if len(nik) != 16 {
		return false
	}
	for _, r := range nik {
		if r < '0' || r > '9' {
			return false
		}
	}
	prov, _ := strconv.Atoi(nik[0:2])
	if prov < 11 || prov > 94 {
		return false
	}
	day, _ := strconv.Atoi(nik[6:8])
	month, _ := strconv.Atoi(nik[8:10])
	if day > 40 {
		day -= 40
	}
	if day < 1 || day > 31 || month < 1 || month > 12 {
		return false
	}
	return nik[12:16] != "0000"
}

// ImageMime checks that b is a real JPG or PNG photo of a sensible size and
// returns its content type. The type is sniffed from the bytes, never trusted
// from the client.
func ImageMime(b []byte) (string, error) {
	if len(b) < minImageBytes || len(b) > MaxImageBytes {
		return "", ErrInvalidImage
	}
	mime := http.DetectContentType(b)
	if mime != "image/jpeg" && mime != "image/png" {
		return "", ErrInvalidImage
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil || cfg.Width < minImageSide || cfg.Height < minImageSide/2 || cfg.Width > 8000 || cfg.Height > 8000 {
		return "", ErrInvalidImage
	}
	return mime, nil
}
