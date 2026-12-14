package syncs

import (
	"context"
	"errors"
	"image/color"
	"testing"

	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/session"
	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
)

func withVerification(t *testing.T) fixture {
	t.Helper()
	f := newFixture(t, 2)
	f.svc.Verification = verification.New(verification.NewMemoryStore())
	return f
}

func ktp(number string) verification.Submission {
	return verification.Submission{DocType: verification.DocKTP, DocNumber: number, Image: demoCardImage(color.RGBA{37, 99, 235, 255})}
}

func TestRegisterRequiresValidDocument(t *testing.T) {
	f := withVerification(t)
	ctx := context.Background()
	cases := []struct {
		name string
		sub  verification.Submission
		want error
	}{
		{"bad NIK length", ktp("12345"), verification.ErrInvalidNIK},
		{"bad NIK province", ktp("0978014507020003"), verification.ErrInvalidNIK},
		{"bad NIK birth month", ktp("3578014513020003"), verification.ErrInvalidNIK},
		{"no photo", verification.Submission{DocType: verification.DocKTP, DocNumber: "3578014507020003"}, verification.ErrInvalidImage},
		{"fake photo", verification.Submission{DocType: verification.DocKTP, DocNumber: "3578014507020003", Image: make([]byte, 5000)}, verification.ErrInvalidImage},
		{"KTM without campus", verification.Submission{DocType: verification.DocKTM, DocNumber: "5803025003", Image: demoCardImage(color.RGBA{1, 2, 3, 255})}, verification.ErrInvalidInstitution},
		{"unknown type", verification.Submission{DocType: "sim", DocNumber: "123456", Image: demoCardImage(color.RGBA{1, 2, 3, 255})}, verification.ErrInvalidDocType},
	}
	for _, c := range cases {
		_, err := f.svc.RegisterUser(ctx, RegisterInput{Email: "x@test.local", FullName: "Xavier", Password: "Password123", Document: c.sub})
		if !errors.Is(err, c.want) {
			t.Fatalf("%s: got %v, want %v", c.name, err, c.want)
		}
	}
	// A rejected document must not leave an account behind.
	if _, err := f.svc.Identity.Authenticate(ctx, "x@test.local", "Password123"); !errors.Is(err, identity.ErrInvalidCredentials) {
		t.Fatalf("account was created despite invalid document: %v", err)
	}
}

func TestUnverifiedMemberCannotBorrowUntilApproved(t *testing.T) {
	f := withVerification(t)
	ctx := context.Background()
	res, err := f.svc.RegisterUser(ctx, RegisterInput{Email: "dina@test.local", FullName: "Dina", Password: "Password123", Document: ktp("3578014507020003")})
	if err != nil {
		t.Fatalf("register: %v", err)
	}
	dina := res.User
	if _, err := f.svc.BorrowBook(ctx, dina.ID, f.book.ID); !errors.Is(err, ErrVerificationRequired) {
		t.Fatalf("pending member borrowed: %v", err)
	}
	if _, err := f.svc.PlaceReservation(ctx, dina.ID, f.book.ID); !errors.Is(err, ErrVerificationRequired) {
		t.Fatalf("pending member reserved: %v", err)
	}
	mine, _ := f.svc.GetMyVerification(ctx, dina)
	if mine.Status != "pending" || mine.Verification.DocNumber == "3578014507020003" {
		t.Fatalf("member view should be pending and masked: %+v", mine)
	}
	// Members cannot review; staff can.
	if _, err := f.svc.ReviewVerification(ctx, dina, mine.Verification.ID, true, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("member approved own document: %v", err)
	}
	if _, err := f.svc.ReviewVerification(ctx, f.staff, mine.Verification.ID, true, ""); err != nil {
		t.Fatalf("approve: %v", err)
	}
	if _, err := f.svc.BorrowBook(ctx, dina.ID, f.book.ID); err != nil {
		t.Fatalf("verified member cannot borrow: %v", err)
	}
	snap, _, _, _ := f.svc.buildSnapshot(ctx, false)
	if snap.PendingVerifications != 0 {
		t.Fatalf("pending count = %d", snap.PendingVerifications)
	}
}

func TestRejectedMemberCanResubmitAndNumbersAreUnique(t *testing.T) {
	f := withVerification(t)
	ctx := context.Background()
	if _, err := f.svc.Verification.Submit(ctx, f.alice.ID, ktp("3578014507020003")); err != nil {
		t.Fatalf("submit: %v", err)
	}
	// Same NIK for a second account is refused.
	if _, err := f.svc.Verification.Submit(ctx, f.bob.ID, ktp("3578014507020003")); !errors.Is(err, verification.ErrDocumentInUse) {
		t.Fatalf("duplicate NIK accepted: %v", err)
	}
	mine, _ := f.svc.GetMyVerification(ctx, f.alice)
	if _, err := f.svc.ReviewVerification(ctx, f.staff, mine.Verification.ID, false, "x"); !errors.Is(err, verification.ErrInvalidReason) {
		t.Fatalf("empty reason accepted: %v", err)
	}
	if _, err := f.svc.ReviewVerification(ctx, f.staff, mine.Verification.ID, false, "Foto buram, nomor tidak terbaca"); err != nil {
		t.Fatalf("reject: %v", err)
	}
	if _, err := f.svc.ReviewVerification(ctx, f.staff, mine.Verification.ID, true, ""); !errors.Is(err, verification.ErrNotPending) {
		t.Fatalf("reviewed twice: %v", err)
	}
	again, err := f.svc.ResubmitVerification(ctx, f.alice, ktp("3578014507020003"))
	if err != nil || again.Status != "pending" {
		t.Fatalf("resubmit: %v %+v", err, again)
	}
	if _, err := f.svc.ResubmitVerification(ctx, f.alice, ktp("3578014507020003")); !errors.Is(err, verification.ErrAlreadySubmitted) {
		t.Fatalf("resubmitted while pending: %v", err)
	}
}

func TestChangePasswordRevokesOtherSessions(t *testing.T) {
	f := withVerification(t)
	ctx := context.Background()
	other, err := f.svc.Session.Create(ctx, f.alice.ID) // e.g. a phone left logged in
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.ChangePassword(ctx, f.alice, "wrong-password1", "NewPassword9"); !errors.Is(err, identity.ErrWrongPassword) {
		t.Fatalf("wrong current password accepted: %v", err)
	}
	if _, err := f.svc.ChangePassword(ctx, f.alice, "Password123!", "short"); !errors.Is(err, identity.ErrWeakPassword) {
		t.Fatalf("weak password accepted: %v", err)
	}
	if _, err := f.svc.ChangePassword(ctx, f.alice, "Password123!", "Password123!"); !errors.Is(err, identity.ErrSamePassword) {
		t.Fatalf("same password accepted: %v", err)
	}
	res, err := f.svc.ChangePassword(ctx, f.alice, "Password123!", "NewPassword9")
	if err != nil {
		t.Fatalf("change: %v", err)
	}
	if _, err := f.svc.Session.Validate(ctx, other.RawToken); !errors.Is(err, session.ErrRevoked) {
		t.Fatalf("old session still valid: %v", err)
	}
	if _, err := f.svc.Session.Validate(ctx, res.RawToken); err != nil {
		t.Fatalf("new session invalid: %v", err)
	}
	if _, err := f.svc.Identity.Authenticate(ctx, f.alice.Email, "NewPassword9"); err != nil {
		t.Fatalf("login with new password: %v", err)
	}
	if _, err := f.svc.Identity.Authenticate(ctx, f.alice.Email, "Password123!"); err == nil {
		t.Fatal("old password still works")
	}
}
