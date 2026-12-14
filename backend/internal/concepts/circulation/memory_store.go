package circulation

import (
	"context"
	"sort"
	"sync"
	"time"

	"github.com/google/uuid"
)

type MemoryStore struct {
	mu    sync.RWMutex
	loans map[uuid.UUID]Loan
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{loans: make(map[uuid.UUID]Loan)}
}

func (s *MemoryStore) Create(_ context.Context, l Loan) (Loan, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	activeForUser := 0
	for _, existing := range s.loans {
		if existing.UserID == l.UserID && (existing.Status == StatusPending || existing.Status == StatusActive || existing.Status == StatusOverdue) {
			if existing.BookID == l.BookID {
				return Loan{}, ErrAlreadyBorrowed
			}
			activeForUser++
		}
	}
	if activeForUser >= MaxActiveLoans {
		return Loan{}, ErrLoanLimitReached
	}
	s.loans[l.ID] = l
	return l, nil
}

func (s *MemoryStore) GetByID(_ context.Context, id uuid.UUID) (Loan, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	l, ok := s.loans[id]
	if !ok {
		return Loan{}, ErrNotFound
	}
	return l, nil
}

func (s *MemoryStore) GetActiveByUserAndBook(_ context.Context, userID, bookID uuid.UUID) (Loan, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, l := range s.loans {
		if l.UserID == userID && l.BookID == bookID && (l.Status == StatusPending || l.Status == StatusActive || l.Status == StatusOverdue) {
			return l, nil
		}
	}
	return Loan{}, ErrNotFound
}

func (s *MemoryStore) HasBorrowed(_ context.Context, userID, bookID uuid.UUID) (bool, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, l := range s.loans {
		if l.UserID == userID && l.BookID == bookID && (l.Status == StatusActive || l.Status == StatusOverdue || l.Status == StatusReturned) {
			return true, nil
		}
	}
	return false, nil
}

func (s *MemoryStore) CountActiveByUser(_ context.Context, userID uuid.UUID) (int, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	n := 0
	for _, l := range s.loans {
		if l.UserID == userID && (l.Status == StatusPending || l.Status == StatusActive || l.Status == StatusOverdue) {
			n++
		}
	}
	return n, nil
}

func (s *MemoryStore) Update(_ context.Context, l Loan) (Loan, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.loans[l.ID]; !ok {
		return Loan{}, ErrNotFound
	}
	s.loans[l.ID] = l
	return l, nil
}

func containsID(ids []uuid.UUID, id uuid.UUID) bool {
	for _, x := range ids {
		if x == id {
			return true
		}
	}
	return false
}

func (s *MemoryStore) List(_ context.Context, filter ListFilter) (ListResult, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	now := filter.Now
	if now.IsZero() {
		now = time.Now().UTC()
	}
	filtered := make([]Loan, 0)
	for _, l := range s.loans {
		if filter.UserID != nil && l.UserID != *filter.UserID {
			continue
		}
		if filter.Status != "" {
			if filter.Status == StatusOverdue {
				if !(l.Status == StatusOverdue || (l.Status == StatusActive && now.After(l.DueAt))) {
					continue
				}
			} else if l.Status != filter.Status {
				continue
			}
		}
		if filter.CompensationStatus != "" && l.CompensationStatus != filter.CompensationStatus {
			continue
		}
		if filter.Search && !containsID(filter.MatchUserIDs, l.UserID) && !containsID(filter.MatchBookIDs, l.BookID) {
			continue
		}
		if filter.RequestedFrom != nil && l.RequestedAt.Before(*filter.RequestedFrom) {
			continue
		}
		if filter.RequestedTo != nil && !l.RequestedAt.Before(*filter.RequestedTo) {
			continue
		}
		filtered = append(filtered, l)
	}
	sort.Slice(filtered, func(i, j int) bool { return filtered[i].RequestedAt.After(filtered[j].RequestedAt) })
	total := len(filtered)
	start := (filter.Page - 1) * filter.Limit
	if start >= total {
		return ListResult{Items: []Loan{}, Total: total, Page: filter.Page, Limit: filter.Limit}, nil
	}
	end := start + filter.Limit
	if end > total {
		end = total
	}
	return ListResult{Items: filtered[start:end], Total: total, Page: filter.Page, Limit: filter.Limit}, nil
}
