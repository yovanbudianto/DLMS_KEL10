package syncs

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/session"
)

func TestPasswordResetFlow(t *testing.T) {
	ctx := context.Background()
	idSvc := identity.New(identity.NewMemoryStore())
	sessSvc := session.New(session.NewMemoryStore(), time.Hour)
	svc := &Services{
		Identity: idSvc,
		Session:  sessSvc,
	}

	u, err := idSvc.Register(ctx, "reader@example.com", "Reader One", "OldPass123", identity.RoleMember)
	if err != nil {
		t.Fatalf("register failed: %v", err)
	}

	loginRes, err := svc.LoginUser(ctx, u.Email, "OldPass123")
	if err != nil {
		t.Fatalf("login failed: %v", err)
	}

	// Unknown email must not leak existence or error.
	_, _, found, err := svc.RequestPasswordReset(ctx, "nobody@example.com")
	if err != nil || found {
		t.Fatalf("expected unknown email to return found=false, err=nil; got found=%v, err=%v", found, err)
	}

	// Known email issues a valid token.
	token, expiresAt, found, err := svc.RequestPasswordReset(ctx, u.Email)
	if err != nil || !found || token == "" || !expiresAt.After(time.Now().UTC()) {
		t.Fatalf("expected valid reset token; got found=%v, err=%v", found, err)
	}

	// Reset password succeeds and revokes prior sessions.
	if err := svc.ResetPassword(ctx, token, "NewPass456"); err != nil {
		t.Fatalf("reset password failed: %v", err)
	}

	// Prior session must be revoked.
	if _, err := svc.AuthenticateSession(ctx, loginRes.RawToken); err == nil {
		t.Fatalf("expected previous session to be revoked after password reset")
	}

	// Token cannot be reused.
	if err := svc.ResetPassword(ctx, token, "Another789"); !errors.Is(err, identity.ErrInvalidResetToken) {
		t.Fatalf("expected ErrInvalidResetToken on reuse; got %v", err)
	}

	// Old password fails, new password succeeds.
	if _, err := svc.LoginUser(ctx, u.Email, "OldPass123"); !errors.Is(err, identity.ErrInvalidCredentials) {
		t.Fatalf("expected old password to fail; got %v", err)
	}
	if _, err := svc.LoginUser(ctx, u.Email, "NewPass456"); err != nil {
		t.Fatalf("expected new password to succeed; got %v", err)
	}
}
