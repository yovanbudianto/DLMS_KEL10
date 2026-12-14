package identity

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
	"golang.org/x/crypto/argon2"
)

type Role string

const (
	RoleMember    Role = "member"
	RoleLibrarian Role = "librarian"
	RoleAdmin     Role = "admin"
)

func ValidRole(r Role) bool {
	switch r {
	case RoleMember, RoleLibrarian, RoleAdmin:
		return true
	default:
		return false
	}
}

var (
	ErrNotFound           = errors.New("identity: user not found")
	ErrEmailExists        = errors.New("identity: email already registered")
	ErrInvalidEmail       = errors.New("identity: invalid email address")
	ErrInvalidFullName    = errors.New("identity: full name must be between 2 and 120 characters")
	ErrWeakPassword       = errors.New("identity: password must be 8-128 characters and contain at least one letter and one digit")
	ErrInvalidCredentials = errors.New("identity: invalid email or password")
	ErrAccountInactive    = errors.New("identity: account is inactive")
	ErrInvalidRole        = errors.New("identity: invalid role")
	ErrCannotSelfDemote   = errors.New("identity: admin cannot change own role or deactivate self")
	ErrWrongPassword      = errors.New("identity: current password is incorrect")
	ErrSamePassword       = errors.New("identity: new password must be different from the current password")
	ErrInvalidResetToken  = errors.New("identity: password reset token is invalid or already used")
	ErrExpiredResetToken  = errors.New("identity: password reset token has expired")
)

type PasswordReset struct {
	ID        uuid.UUID
	UserID    uuid.UUID
	TokenHash string
	ExpiresAt time.Time
	UsedAt    *time.Time
	CreatedAt time.Time
}

type User struct {
	ID           uuid.UUID `json:"id"`
	Email        string    `json:"email"`
	FullName     string    `json:"full_name"`
	PasswordHash string    `json:"-"`
	Role         Role      `json:"role"`
	IsActive     bool      `json:"is_active"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type ListFilter struct {
	Query string
	Role  Role
	Page  int
	Limit int
}

type ListResult struct {
	Items []User `json:"items"`
	Total int    `json:"total"`
	Page  int    `json:"page"`
	Limit int    `json:"limit"`
}

type Store interface {
	Create(ctx context.Context, u User) (User, error)
	GetByID(ctx context.Context, id uuid.UUID) (User, error)
	GetByEmail(ctx context.Context, email string) (User, error)
	UpdateProfile(ctx context.Context, id uuid.UUID, fullName string, updatedAt time.Time) (User, error)
	UpdateRole(ctx context.Context, id uuid.UUID, role Role, updatedAt time.Time) (User, error)
	SetActive(ctx context.Context, id uuid.UUID, active bool, updatedAt time.Time) (User, error)
	UpdatePassword(ctx context.Context, id uuid.UUID, passwordHash string, updatedAt time.Time) error
	CreatePasswordReset(ctx context.Context, r PasswordReset) error
	GetPasswordResetByHash(ctx context.Context, tokenHash string) (PasswordReset, error)
	MarkPasswordResetUsed(ctx context.Context, id uuid.UUID, usedAt time.Time) error
	List(ctx context.Context, filter ListFilter) (ListResult, error)
}

type Concept struct {
	store Store
	now   func() time.Time
}

func New(store Store) *Concept {
	return &Concept{
		store: store,
		now:   func() time.Time { return time.Now().UTC() },
	}
}

func (c *Concept) Register(ctx context.Context, email, fullName, password string, role Role) (User, error) {
	normEmail, err := normalizeEmail(email)
	if err != nil {
		return User{}, err
	}
	name := strings.TrimSpace(fullName)
	if len(name) < 2 || len(name) > 120 {
		return User{}, ErrInvalidFullName
	}
	if err := ValidatePassword(password); err != nil {
		return User{}, err
	}
	if role == "" {
		role = RoleMember
	}
	if !ValidRole(role) {
		return User{}, ErrInvalidRole
	}

	if _, err := c.store.GetByEmail(ctx, normEmail); err == nil {
		return User{}, ErrEmailExists
	} else if !errors.Is(err, ErrNotFound) {
		return User{}, err
	}

	hash, err := HashPassword(password)
	if err != nil {
		return User{}, err
	}

	now := c.now()
	u := User{
		ID:           uuid.New(),
		Email:        normEmail,
		FullName:     name,
		PasswordHash: hash,
		Role:         role,
		IsActive:     true,
		CreatedAt:    now,
		UpdatedAt:    now,
	}
	return c.store.Create(ctx, u)
}

func (c *Concept) Authenticate(ctx context.Context, email, password string) (User, error) {
	normEmail, err := normalizeEmail(email)
	if err != nil {
		return User{}, ErrInvalidCredentials
	}
	if password == "" {
		return User{}, ErrInvalidCredentials
	}

	u, err := c.store.GetByEmail(ctx, normEmail)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return User{}, ErrInvalidCredentials
		}
		return User{}, err
	}
	if !VerifyPassword(password, u.PasswordHash) {
		return User{}, ErrInvalidCredentials
	}
	if !u.IsActive {
		return User{}, ErrAccountInactive
	}
	return u, nil
}

func (c *Concept) GetByID(ctx context.Context, id uuid.UUID) (User, error) {
	if id == uuid.Nil {
		return User{}, ErrNotFound
	}
	return c.store.GetByID(ctx, id)
}

func (c *Concept) UpdateProfile(ctx context.Context, id uuid.UUID, fullName string) (User, error) {
	if id == uuid.Nil {
		return User{}, ErrNotFound
	}
	name := strings.TrimSpace(fullName)
	if len(name) < 2 || len(name) > 120 {
		return User{}, ErrInvalidFullName
	}
	return c.store.UpdateProfile(ctx, id, name, c.now())
}

// ChangePassword replaces the password after checking the current one.
func (c *Concept) ChangePassword(ctx context.Context, id uuid.UUID, current, next string) error {
	if id == uuid.Nil {
		return ErrNotFound
	}
	u, err := c.store.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if !VerifyPassword(current, u.PasswordHash) {
		return ErrWrongPassword
	}
	if err := ValidatePassword(next); err != nil {
		return err
	}
	if current == next {
		return ErrSamePassword
	}
	hash, err := HashPassword(next)
	if err != nil {
		return err
	}
	return c.store.UpdatePassword(ctx, id, hash, c.now())
}

const passwordResetTTL = 30 * time.Minute

// RequestPasswordReset creates a single-use, 30-minute reset token for an active user.
// When the email is unknown or inactive, it returns found=false and err=nil to avoid account enumeration.
func (c *Concept) RequestPasswordReset(ctx context.Context, email string) (string, time.Time, bool, error) {
	normEmail, err := normalizeEmail(email)
	if err != nil {
		return "", time.Time{}, false, err
	}
	u, err := c.store.GetByEmail(ctx, normEmail)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return "", time.Time{}, false, nil
		}
		return "", time.Time{}, false, err
	}
	if !u.IsActive {
		return "", time.Time{}, false, nil
	}

	rawBytes := make([]byte, 32)
	if _, err := rand.Read(rawBytes); err != nil {
		return "", time.Time{}, false, fmt.Errorf("generate reset token: %w", err)
	}
	rawToken := base64.RawURLEncoding.EncodeToString(rawBytes)
	now := c.now()
	expiresAt := now.Add(passwordResetTTL)

	rec := PasswordReset{
		ID:        uuid.New(),
		UserID:    u.ID,
		TokenHash: hashResetToken(rawToken),
		ExpiresAt: expiresAt,
		CreatedAt: now,
	}
	if err := c.store.CreatePasswordReset(ctx, rec); err != nil {
		return "", time.Time{}, false, err
	}
	return rawToken, expiresAt, true, nil
}

// ResetPassword validates a single-use reset token, updates the user's password, and consumes the token.
func (c *Concept) ResetPassword(ctx context.Context, rawToken, newPassword string) (uuid.UUID, error) {
	token := strings.TrimSpace(rawToken)
	if token == "" {
		return uuid.Nil, ErrInvalidResetToken
	}
	if err := ValidatePassword(newPassword); err != nil {
		return uuid.Nil, err
	}
	rec, err := c.store.GetPasswordResetByHash(ctx, hashResetToken(token))
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return uuid.Nil, ErrInvalidResetToken
		}
		return uuid.Nil, err
	}
	if rec.UsedAt != nil {
		return uuid.Nil, ErrInvalidResetToken
	}
	now := c.now()
	if !rec.ExpiresAt.After(now) {
		return uuid.Nil, ErrExpiredResetToken
	}
	u, err := c.store.GetByID(ctx, rec.UserID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return uuid.Nil, ErrInvalidResetToken
		}
		return uuid.Nil, err
	}
	if !u.IsActive {
		return uuid.Nil, ErrAccountInactive
	}
	hash, err := HashPassword(newPassword)
	if err != nil {
		return uuid.Nil, err
	}
	if err := c.store.UpdatePassword(ctx, u.ID, hash, now); err != nil {
		return uuid.Nil, err
	}
	if err := c.store.MarkPasswordResetUsed(ctx, rec.ID, now); err != nil {
		return uuid.Nil, err
	}
	return u.ID, nil
}

func hashResetToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

// ValidatePassword applies the password rules used at registration and on change:
// 8-128 characters with at least one letter and one digit.
func ValidatePassword(p string) error {
	if len(p) < 8 || len(p) > 128 {
		return ErrWeakPassword
	}
	var letter, digit bool
	for _, r := range p {
		switch {
		case r >= '0' && r <= '9':
			digit = true
		case unicode.IsLetter(r):
			letter = true
		}
	}
	if !letter || !digit {
		return ErrWeakPassword
	}
	return nil
}

func (c *Concept) UpdateRole(ctx context.Context, actorID, targetID uuid.UUID, role Role) (User, error) {
	if targetID == uuid.Nil {
		return User{}, ErrNotFound
	}
	if !ValidRole(role) {
		return User{}, ErrInvalidRole
	}
	if actorID == targetID {
		return User{}, ErrCannotSelfDemote
	}
	return c.store.UpdateRole(ctx, targetID, role, c.now())
}

func (c *Concept) SetActive(ctx context.Context, actorID, targetID uuid.UUID, active bool) (User, error) {
	if targetID == uuid.Nil {
		return User{}, ErrNotFound
	}
	if actorID == targetID && !active {
		return User{}, ErrCannotSelfDemote
	}
	return c.store.SetActive(ctx, targetID, active, c.now())
}

func (c *Concept) ListUsers(ctx context.Context, filter ListFilter) (ListResult, error) {
	if filter.Role != "" && !ValidRole(filter.Role) {
		return ListResult{}, ErrInvalidRole
	}
	if filter.Page < 1 {
		filter.Page = 1
	}
	if filter.Limit < 1 {
		filter.Limit = 20
	}
	if filter.Limit > 100 {
		filter.Limit = 100
	}
	return c.store.List(ctx, filter)
}

func normalizeEmail(raw string) (string, error) {
	trimmed := strings.TrimSpace(strings.ToLower(raw))
	if trimmed == "" || len(trimmed) > 254 {
		return "", ErrInvalidEmail
	}
	addr, err := mail.ParseAddress(trimmed)
	if err != nil || addr.Address != trimmed || !strings.Contains(trimmed, ".") {
		return "", ErrInvalidEmail
	}
	return trimmed, nil
}

// Argon2id parameters tuned for responsive API auth while resisting brute force.
const (
	argonTime    uint32 = 2
	argonMemory  uint32 = 32 * 1024
	argonThreads uint8  = 2
	argonKeyLen  uint32 = 32
	saltLen             = 16
)

func HashPassword(password string) (string, error) {
	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generate salt: %w", err)
	}
	key := argon2.IDKey([]byte(password), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	return fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
		argonMemory,
		argonTime,
		argonThreads,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(key),
	), nil
}

func VerifyPassword(password, encoded string) bool {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return false
	}
	var mem, iter uint32
	var threads uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &mem, &iter, &threads); err != nil {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil {
		return false
	}
	expected, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil {
		return false
	}
	computed := argon2.IDKey([]byte(password), salt, iter, mem, threads, uint32(len(expected)))
	return subtle.ConstantTimeCompare(computed, expected) == 1
}
