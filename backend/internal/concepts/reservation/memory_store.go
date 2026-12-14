package reservation

import (
	"context"
	"sort"
	"sync"

	"github.com/google/uuid"
)

type MemoryStore struct {
	mu   sync.RWMutex
	rows map[uuid.UUID]Reservation
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{rows: make(map[uuid.UUID]Reservation)}
}

func (s *MemoryStore) Create(_ context.Context, r Reservation) (Reservation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	userOpenCount := 0
	bookOpenCount := 0
	for _, existing := range s.rows {
		isOpen := existing.Status == StatusWaiting || existing.Status == StatusReady
		if !isOpen {
			continue
		}
		if existing.UserID == r.UserID {
			if existing.BookID == r.BookID {
				return Reservation{}, ErrAlreadyReserved
			}
			userOpenCount++
		}
		if existing.BookID == r.BookID {
			bookOpenCount++
		}
	}
	if userOpenCount >= MaxActiveReservations {
		return Reservation{}, ErrReservationLimitReached
	}
	r.QueuePosition = bookOpenCount + 1
	s.rows[r.ID] = r
	return r, nil
}

func (s *MemoryStore) GetByID(_ context.Context, id uuid.UUID) (Reservation, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	r, ok := s.rows[id]
	if !ok {
		return Reservation{}, ErrNotFound
	}
	return r, nil
}

func (s *MemoryStore) GetOpenByUserAndBook(_ context.Context, userID, bookID uuid.UUID) (Reservation, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, r := range s.rows {
		if r.UserID == userID && r.BookID == bookID && (r.Status == StatusWaiting || r.Status == StatusReady) {
			return r, nil
		}
	}
	return Reservation{}, ErrNotFound
}

func (s *MemoryStore) CountOpenByUser(_ context.Context, userID uuid.UUID) (int, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	n := 0
	for _, r := range s.rows {
		if r.UserID == userID && (r.Status == StatusWaiting || r.Status == StatusReady) {
			n++
		}
	}
	return n, nil
}

func (s *MemoryStore) CountOpenForBook(_ context.Context, bookID uuid.UUID) (int, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	n := 0
	for _, r := range s.rows {
		if r.BookID == bookID && (r.Status == StatusWaiting || r.Status == StatusReady) {
			n++
		}
	}
	return n, nil
}

func (s *MemoryStore) Update(_ context.Context, r Reservation) (Reservation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.rows[r.ID]; !ok {
		return Reservation{}, ErrNotFound
	}
	s.rows[r.ID] = r
	return r, nil
}

func (s *MemoryStore) GetNextWaitingForBook(_ context.Context, bookID uuid.UUID) (Reservation, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	waiting := make([]Reservation, 0)
	for _, r := range s.rows {
		if r.BookID == bookID && r.Status == StatusWaiting {
			waiting = append(waiting, r)
		}
	}
	if len(waiting) == 0 {
		return Reservation{}, ErrNotFound
	}
	sort.Slice(waiting, func(i, j int) bool {
		if waiting[i].QueuePosition != waiting[j].QueuePosition {
			return waiting[i].QueuePosition < waiting[j].QueuePosition
		}
		return waiting[i].CreatedAt.Before(waiting[j].CreatedAt)
	})
	return waiting[0], nil
}

func (s *MemoryStore) RebalanceQueue(_ context.Context, bookID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	open := make([]Reservation, 0)
	for _, r := range s.rows {
		if r.BookID == bookID && (r.Status == StatusWaiting || r.Status == StatusReady) {
			open = append(open, r)
		}
	}
	sort.Slice(open, func(i, j int) bool {
		if open[i].Status != open[j].Status {
			return open[i].Status == StatusReady
		}
		return open[i].CreatedAt.Before(open[j].CreatedAt)
	})
	for idx, r := range open {
		r.QueuePosition = idx + 1
		s.rows[r.ID] = r
	}
	return nil
}

func (s *MemoryStore) List(_ context.Context, filter ListFilter) ([]Reservation, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Reservation, 0)
	for _, r := range s.rows {
		if filter.UserID != nil && r.UserID != *filter.UserID {
			continue
		}
		if filter.Status != "" && r.Status != filter.Status {
			continue
		}
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out, nil
}

func (s *MemoryStore) DeleteByBook(_ context.Context, bookID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, r := range s.rows {
		if r.BookID == bookID {
			delete(s.rows, id)
		}
	}
	return nil
}
