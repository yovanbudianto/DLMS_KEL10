package syncs

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/png"
	"log/slog"

	"github.com/google/uuid"

	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
)

// ErrVerificationRequired: a member must have an approved KTP/KTM before
// borrowing or reserving (sync between Verification and Circulation/Reservation).
// ErrReviewRequiresLoan: ratings come only from readers who borrowed the book.
var ErrReviewRequiresLoan = errors.New("only members who have borrowed this book can rate or review it")

var ErrVerificationRequired = errors.New("your identity document (KTP/KTM) must be verified by library staff before you can borrow or reserve books")

type RegisterInput struct {
	Email    string
	FullName string
	Password string
	Document verification.Submission
}

// RegisterUser: Identity.Register + Verification.Submit + Session.Create.
// The document is validated before the account is created so that a bad
// document never leaves an account behind.
func (s *Services) RegisterUser(ctx context.Context, in RegisterInput) (AuthResult, error) {
	if s.Verification != nil {
		if _, err := s.Verification.Validate(ctx, uuid.Nil, in.Document); err != nil {
			return AuthResult{}, err
		}
	}
	u, err := s.Identity.Register(ctx, in.Email, in.FullName, in.Password, identity.RoleMember)
	if err != nil {
		return AuthResult{}, err
	}
	if s.Verification != nil {
		if _, err := s.Verification.Submit(ctx, u.ID, in.Document); err != nil {
			// The account exists; the member can resubmit from the profile page.
			slog.Default().Warn("registration document could not be stored", "user_id", u.ID.String(), "error", err)
		}
	}
	sess, err := s.Session.Create(ctx, u.ID)
	if err != nil {
		return AuthResult{}, err
	}
	return AuthResult{User: u, CSRFToken: sess.Session.CSRFToken, RawToken: sess.RawToken}, nil
}

// ChangePassword: Identity.ChangePassword, then Session.RevokeAllForUser so a
// stolen session elsewhere stops working, then a fresh session for this browser.
func (s *Services) ChangePassword(ctx context.Context, actor identity.User, current, next string) (AuthResult, error) {
	if err := s.Identity.ChangePassword(ctx, actor.ID, current, next); err != nil {
		return AuthResult{}, err
	}
	if err := s.Session.RevokeAllForUser(ctx, actor.ID); err != nil {
		return AuthResult{}, err
	}
	sess, err := s.Session.Create(ctx, actor.ID)
	if err != nil {
		return AuthResult{}, err
	}
	u, err := s.Identity.GetByID(ctx, actor.ID)
	if err != nil {
		return AuthResult{}, err
	}
	return AuthResult{User: u, CSRFToken: sess.Session.CSRFToken, RawToken: sess.RawToken}, nil
}

// MyVerification is what a member sees about their own document.
type MyVerification struct {
	Status       string                     `json:"status"` // none | pending | verified | rejected | not_required
	Verification *verification.Verification `json:"verification,omitempty"`
}

func (s *Services) GetMyVerification(ctx context.Context, actor identity.User) (MyVerification, error) {
	if actor.Role != identity.RoleMember {
		return MyVerification{Status: "not_required"}, nil
	}
	v, err := s.Verification.GetByUser(ctx, actor.ID)
	if errors.Is(err, verification.ErrNotFound) {
		return MyVerification{Status: "none"}, nil
	}
	if err != nil {
		return MyVerification{}, err
	}
	m := v.Masked()
	return MyVerification{Status: string(v.Status), Verification: &m}, nil
}

func (s *Services) ResubmitVerification(ctx context.Context, actor identity.User, sub verification.Submission) (MyVerification, error) {
	if actor.Role != identity.RoleMember {
		return MyVerification{}, ErrForbidden
	}
	if _, err := s.Verification.Submit(ctx, actor.ID, sub); err != nil {
		return MyVerification{}, err
	}
	return s.GetMyVerification(ctx, actor)
}

// VerificationWithUser is a staff view of a submission.
type VerificationWithUser struct {
	verification.Verification
	UserName     string `json:"user_name"`
	UserEmail    string `json:"user_email"`
	ReviewerName string `json:"reviewer_name,omitempty"`
}

type VerificationPage struct {
	Items []VerificationWithUser `json:"items"`
	Total int                    `json:"total"`
	Page  int                    `json:"page"`
	Limit int                    `json:"limit"`
}

func isStaff(u identity.User) bool {
	return u.Role == identity.RoleLibrarian || u.Role == identity.RoleAdmin
}

func (s *Services) ListVerifications(ctx context.Context, actor identity.User, f verification.ListFilter) (VerificationPage, error) {
	if !isStaff(actor) {
		return VerificationPage{}, ErrForbidden
	}
	res, err := s.Verification.List(ctx, f)
	if err != nil {
		return VerificationPage{}, err
	}
	out := VerificationPage{Items: make([]VerificationWithUser, 0, len(res.Items)), Total: res.Total, Page: res.Page, Limit: res.Limit}
	for _, v := range res.Items {
		out.Items = append(out.Items, s.withUser(ctx, v))
	}
	return out, nil
}

func (s *Services) withUser(ctx context.Context, v verification.Verification) VerificationWithUser {
	row := VerificationWithUser{Verification: v, UserName: "(akun dihapus)"}
	if u, err := s.Identity.GetByID(ctx, v.UserID); err == nil {
		row.UserName, row.UserEmail = u.FullName, u.Email
	}
	if v.ReviewedBy != nil {
		if r, err := s.Identity.GetByID(ctx, *v.ReviewedBy); err == nil {
			row.ReviewerName = r.FullName
		}
	}
	return row
}

func (s *Services) ReviewVerification(ctx context.Context, actor identity.User, id uuid.UUID, approve bool, reason string) (VerificationWithUser, error) {
	if !isStaff(actor) {
		return VerificationWithUser{}, ErrForbidden
	}
	var v verification.Verification
	var err error
	if approve {
		v, err = s.Verification.Approve(ctx, id, actor.ID)
	} else {
		v, err = s.Verification.Reject(ctx, id, actor.ID, reason)
	}
	if err != nil {
		return VerificationWithUser{}, err
	}
	slog.Default().Info("identity verification reviewed", "verification_id", id.String(), "status", string(v.Status), "reviewer", actor.ID.String())
	return s.withUser(ctx, v), nil
}

// VerificationDocument returns the stored photo for staff to inspect.
func (s *Services) VerificationDocument(ctx context.Context, actor identity.User, id uuid.UUID) ([]byte, string, error) {
	if !isStaff(actor) {
		return nil, "", ErrForbidden
	}
	v, err := s.Verification.GetByID(ctx, id)
	if err != nil {
		return nil, "", err
	}
	return v.Image, v.ImageMime, nil
}

// demoCardImage draws a plain placeholder "card" for seeded demo members.
func demoCardImage(accent color.RGBA) []byte {
	const w, h = 640, 400
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	fill := func(x0, y0, x1, y1 int, c color.RGBA) {
		for y := y0; y < y1; y++ {
			for x := x0; x < x1; x++ {
				d := uint8((x*7 + y*13) % 9)
				img.SetRGBA(x, y, color.RGBA{c.R - d, c.G - d, c.B - d, 255})
			}
		}
	}
	fill(0, 0, w, h, color.RGBA{238, 242, 247, 255})
	fill(0, 0, w, 70, accent)
	fill(40, 110, 200, 320, color.RGBA{190, 198, 210, 255}) // photo box
	for i := 0; i < 6; i++ {                                // text lines
		fill(230, 120+i*34, 230+300-i*25, 136+i*34, color.RGBA{120, 130, 148, 255})
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	return buf.Bytes()
}
