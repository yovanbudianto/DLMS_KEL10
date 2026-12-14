package identity

import (
	"context"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

type MemoryStore struct {
	mu     sync.RWMutex
	users  map[uuid.UUID]User
	resets map[uuid.UUID]PasswordReset
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		users:  make(map[uuid.UUID]User),
		resets: make(map[uuid.UUID]PasswordReset),
	}
}

func (s *MemoryStore) Create(_ context.Context, u User) (User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.users {
		if strings.EqualFold(existing.Email, u.Email) {
			return User{}, ErrEmailExists
		}
	}
	s.users[u.ID] = u
	return u, nil
}

func (s *MemoryStore) GetByID(_ context.Context, id uuid.UUID) (User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	u, ok := s.users[id]
	if !ok {
		return User{}, ErrNotFound
	}
	return u, nil
}

func (s *MemoryStore) GetByEmail(_ context.Context, email string) (User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, u := range s.users {
		if strings.EqualFold(u.Email, email) {
			return u, nil
		}
	}
	return User{}, ErrNotFound
}

func (s *MemoryStore) UpdateProfile(_ context.Context, id uuid.UUID, fullName string, updatedAt time.Time) (User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[id]
	if !ok {
		return User{}, ErrNotFound
	}
	u.FullName = fullName
	u.UpdatedAt = updatedAt
	s.users[id] = u
	return u, nil
}

func (s *MemoryStore) UpdateRole(_ context.Context, id uuid.UUID, role Role, updatedAt time.Time) (User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[id]
	if !ok {
		return User{}, ErrNotFound
	}
	u.Role = role
	u.UpdatedAt = updatedAt
	s.users[id] = u
	return u, nil
}

func (s *MemoryStore) SetActive(_ context.Context, id uuid.UUID, active bool, updatedAt time.Time) (User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[id]
	if !ok {
		return User{}, ErrNotFound
	}
	u.IsActive = active
	u.UpdatedAt = updatedAt
	s.users[id] = u
	return u, nil
}

func (s *MemoryStore) UpdatePassword(_ context.Context, id uuid.UUID, passwordHash string, updatedAt time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[id]
	if !ok {
		return ErrNotFound
	}
	u.PasswordHash = passwordHash
	u.UpdatedAt = updatedAt
	s.users[id] = u
	return nil
}

func (s *MemoryStore) CreatePasswordReset(_ context.Context, r PasswordReset) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, existing := range s.resets {
		if existing.UserID == r.UserID && existing.UsedAt == nil {
			t := r.CreatedAt
			existing.UsedAt = &t
			s.resets[id] = existing
		}
	}
	s.resets[r.ID] = r
	return nil
}

func (s *MemoryStore) GetPasswordResetByHash(_ context.Context, tokenHash string) (PasswordReset, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, r := range s.resets {
		if r.TokenHash == tokenHash {
			return r, nil
		}
	}
	return PasswordReset{}, ErrNotFound
}

func (s *MemoryStore) MarkPasswordResetUsed(_ context.Context, id uuid.UUID, usedAt time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.resets[id]
	if !ok {
		return ErrNotFound
	}
	t := usedAt
	r.UsedAt = &t
	s.resets[id] = r
	return nil
}

func (s *MemoryStore) List(_ context.Context, filter ListFilter) (ListResult, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	q := strings.ToLower(strings.TrimSpace(filter.Query))
	filtered := make([]User, 0)
	for _, u := range s.users {
		if filter.Role != "" && u.Role != filter.Role {
			continue
		}
		if q != "" && !strings.Contains(strings.ToLower(u.Email), q) && !strings.Contains(strings.ToLower(u.FullName), q) {
			continue
		}
		filtered = append(filtered, u)
	}
	sort.Slice(filtered, func(i, j int) bool {
		return filtered[i].CreatedAt.After(filtered[j].CreatedAt)
	})

	total := len(filtered)
	start := (filter.Page - 1) * filter.Limit
	if start >= total {
		return ListResult{Items: []User{}, Total: total, Page: filter.Page, Limit: filter.Limit}, nil
	}
	end := start + filter.Limit
	if end > total {
		end = total
	}
	return ListResult{Items: filtered[start:end], Total: total, Page: filter.Page, Limit: filter.Limit}, nil
}
