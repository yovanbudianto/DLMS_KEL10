package session

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
)

var (
	ErrInvalidUserID = errors.New("session: user id is required")
	ErrInvalidTTL    = errors.New("session: ttl must be positive")
	ErrEmptyToken    = errors.New("session: token is required")
	ErrNotFound      = errors.New("session: session not found")
	ErrExpired       = errors.New("session: session expired")
	ErrRevoked       = errors.New("session: session revoked")
)

type Session struct {
	ID        uuid.UUID  `json:"id"`
	UserID    uuid.UUID  `json:"user_id"`
	TokenHash string     `json:"-"`
	CSRFToken string     `json:"csrf_token"`
	ExpiresAt time.Time  `json:"expires_at"`
	RevokedAt *time.Time `json:"revoked_at,omitempty"`
	CreatedAt time.Time  `json:"created_at"`
}

type CreatedSession struct {
	Session  Session
	RawToken string
}

type Store interface {
	Create(ctx context.Context, s Session) (Session, error)
	GetByTokenHash(ctx context.Context, hash string) (Session, error)
	RevokeByTokenHash(ctx context.Context, hash string, revokedAt time.Time) error
	RevokeAllForUser(ctx context.Context, userID uuid.UUID, revokedAt time.Time) error
	DeleteExpired(ctx context.Context, before time.Time) (int64, error)
}

type Concept struct {
	store Store
	ttl   time.Duration
	now   func() time.Time
}

func New(store Store, ttl time.Duration) *Concept {
	if ttl <= 0 {
		ttl = 7 * 24 * time.Hour
	}
	return &Concept{
		store: store,
		ttl:   ttl,
		now:   func() time.Time { return time.Now().UTC() },
	}
}

func (c *Concept) Create(ctx context.Context, userID uuid.UUID) (CreatedSession, error) {
	if userID == uuid.Nil {
		return CreatedSession{}, ErrInvalidUserID
	}
	rawToken, err := randomToken(32)
	if err != nil {
		return CreatedSession{}, err
	}
	csrfToken, err := randomToken(24)
	if err != nil {
		return CreatedSession{}, err
	}
	now := c.now()
	sess := Session{
		ID:        uuid.New(),
		UserID:    userID,
		TokenHash: HashToken(rawToken),
		CSRFToken: csrfToken,
		ExpiresAt: now.Add(c.ttl),
		CreatedAt: now,
	}
	created, err := c.store.Create(ctx, sess)
	if err != nil {
		return CreatedSession{}, err
	}
	return CreatedSession{Session: created, RawToken: rawToken}, nil
}

func (c *Concept) Validate(ctx context.Context, rawToken string) (Session, error) {
	if rawToken == "" {
		return Session{}, ErrEmptyToken
	}
	sess, err := c.store.GetByTokenHash(ctx, HashToken(rawToken))
	if err != nil {
		return Session{}, err
	}
	if sess.RevokedAt != nil {
		return Session{}, ErrRevoked
	}
	if !sess.ExpiresAt.After(c.now()) {
		return Session{}, ErrExpired
	}
	return sess, nil
}

func (c *Concept) Revoke(ctx context.Context, rawToken string) error {
	if rawToken == "" {
		return ErrEmptyToken
	}
	return c.store.RevokeByTokenHash(ctx, HashToken(rawToken), c.now())
}

func (c *Concept) RevokeAllForUser(ctx context.Context, userID uuid.UUID) error {
	if userID == uuid.Nil {
		return ErrInvalidUserID
	}
	return c.store.RevokeAllForUser(ctx, userID, c.now())
}

func (c *Concept) CleanupExpired(ctx context.Context) (int64, error) {
	return c.store.DeleteExpired(ctx, c.now())
}

func HashToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func randomToken(numBytes int) (string, error) {
	buf := make([]byte, numBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("generate random token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}
