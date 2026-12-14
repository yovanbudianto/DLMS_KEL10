package verification

import (
	"context"
	"sort"
	"sync"
	"time"

	"github.com/google/uuid"
)

type MemoryStore struct {
	mu    sync.RWMutex
	items map[uuid.UUID]Verification // by record ID
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{items: make(map[uuid.UUID]Verification)}
}

func (s *MemoryStore) Save(_ context.Context, v Verification) (Verification, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, cur := range s.items {
		if cur.UserID == v.UserID && id != v.ID {
			delete(s.items, id)
		}
		if cur.UserID != v.UserID && cur.DocType == v.DocType && cur.DocNumber == v.DocNumber {
			return Verification{}, ErrDocumentInUse
		}
	}
	v.Image = append([]byte(nil), v.Image...)
	s.items[v.ID] = v
	return v, nil
}

func (s *MemoryStore) GetByID(_ context.Context, id uuid.UUID) (Verification, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	v, ok := s.items[id]
	if !ok {
		return Verification{}, ErrNotFound
	}
	return v, nil
}

func (s *MemoryStore) GetByUser(_ context.Context, userID uuid.UUID) (Verification, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, v := range s.items {
		if v.UserID == userID {
			return v, nil
		}
	}
	return Verification{}, ErrNotFound
}

func (s *MemoryStore) FindByDocument(_ context.Context, docType DocType, number string) (Verification, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, v := range s.items {
		if v.DocType == docType && v.DocNumber == number {
			return v, nil
		}
	}
	return Verification{}, ErrNotFound
}

func (s *MemoryStore) SetReview(_ context.Context, id uuid.UUID, status Status, reason string, reviewer uuid.UUID, at time.Time) (Verification, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, ok := s.items[id]
	if !ok {
		return Verification{}, ErrNotFound
	}
	v.Status, v.RejectReason = status, reason
	r, t := reviewer, at
	v.ReviewedBy, v.ReviewedAt = &r, &t
	s.items[id] = v
	return v, nil
}

func (s *MemoryStore) List(_ context.Context, f ListFilter) (ListResult, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Verification, 0)
	for _, v := range s.items {
		if f.Status == "" || v.Status == f.Status {
			v.Image = nil
			out = append(out, v)
		}
	}
	// pending: oldest first (queue); others: newest first
	sort.Slice(out, func(i, j int) bool {
		if f.Status == StatusPending {
			return out[i].SubmittedAt.Before(out[j].SubmittedAt)
		}
		return out[i].SubmittedAt.After(out[j].SubmittedAt)
	})
	total := len(out)
	start := (f.Page - 1) * f.Limit
	if start > total {
		start = total
	}
	end := start + f.Limit
	if end > total {
		end = total
	}
	return ListResult{Items: out[start:end], Total: total, Page: f.Page, Limit: f.Limit}, nil
}

func (s *MemoryStore) CountByStatus(_ context.Context, status Status) (int, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	n := 0
	for _, v := range s.items {
		if v.Status == status {
			n++
		}
	}
	return n, nil
}
