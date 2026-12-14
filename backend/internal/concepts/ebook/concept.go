// Package ebook is the concept for digital editions of catalog books.
//
// Purpose: let verified members read a book online without a physical copy.
// State:   at most one PDF per book (file name, size, content, who uploaded it).
// Actions: Upload (or replace), Remove, Open (read the file).
package ebook

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"path"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

const (
	MaxBytes = 15 << 20 // 15 MiB
	minBytes = 1 << 10
)

var (
	ErrNotFound    = errors.New("ebook: this book has no e-book")
	ErrInvalidFile = errors.New("ebook: file must be a valid PDF of at most 15 MB")
	ErrInvalidIDs  = errors.New("ebook: invalid identifiers")
)

// Info describes an e-book without its content.
type Info struct {
	BookID     uuid.UUID `json:"book_id"`
	FileName   string    `json:"file_name"`
	SizeBytes  int       `json:"size_bytes"`
	UploadedBy uuid.UUID `json:"-"`
	UploadedAt time.Time `json:"uploaded_at"`
}

type Ebook struct {
	Info
	Content []byte
}

type Store interface {
	Put(ctx context.Context, e Ebook) (Info, error) // insert or replace by book
	Get(ctx context.Context, bookID uuid.UUID) (Ebook, error)
	GetInfo(ctx context.Context, bookID uuid.UUID) (Info, error)
	Delete(ctx context.Context, bookID uuid.UUID) error
	ListBookIDs(ctx context.Context) ([]uuid.UUID, error)
}

type Concept struct {
	store Store
	now   func() time.Time
}

func New(store Store) *Concept {
	return &Concept{store: store, now: func() time.Time { return time.Now().UTC() }}
}

// ValidPDF checks the bytes, not the file name: PDF signature at the start,
// end-of-file marker near the end, and a sensible size.
func ValidPDF(b []byte) bool {
	if len(b) < minBytes || len(b) > MaxBytes {
		return false
	}
	if !bytes.HasPrefix(b, []byte("%PDF-")) || http.DetectContentType(b) != "application/pdf" {
		return false
	}
	tail := b[len(b)-min(len(b), 2048):]
	return bytes.Contains(tail, []byte("%%EOF"))
}

func cleanName(name string) string {
	name = path.Base(strings.ReplaceAll(strings.TrimSpace(name), "\\", "/"))
	name = strings.Map(func(r rune) rune {
		if r < 32 || r == '"' || r == '/' {
			return -1
		}
		return r
	}, name)
	if name == "" || name == "." || name == "/" {
		name = "ebook"
	}
	for utf8.RuneCountInString(name) > 120 {
		_, size := utf8.DecodeLastRuneInString(name)
		name = name[:len(name)-size]
	}
	if !strings.HasSuffix(strings.ToLower(name), ".pdf") {
		name += ".pdf"
	}
	return name
}

func (c *Concept) Upload(ctx context.Context, bookID, uploader uuid.UUID, fileName string, content []byte) (Info, error) {
	if bookID == uuid.Nil || uploader == uuid.Nil {
		return Info{}, ErrInvalidIDs
	}
	if !ValidPDF(content) {
		return Info{}, ErrInvalidFile
	}
	return c.store.Put(ctx, Ebook{
		Info:    Info{BookID: bookID, FileName: cleanName(fileName), SizeBytes: len(content), UploadedBy: uploader, UploadedAt: c.now()},
		Content: content,
	})
}

func (c *Concept) Remove(ctx context.Context, bookID uuid.UUID) error {
	return c.store.Delete(ctx, bookID)
}

// RemoveIfAny deletes the e-book of a book if there is one (used when a book is deleted).
func (c *Concept) RemoveIfAny(ctx context.Context, bookID uuid.UUID) error {
	if err := c.store.Delete(ctx, bookID); err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	return nil
}

func (c *Concept) Open(ctx context.Context, bookID uuid.UUID) (Ebook, error) {
	return c.store.Get(ctx, bookID)
}

// Find returns the e-book info, or nil when the book has none.
func (c *Concept) Find(ctx context.Context, bookID uuid.UUID) (*Info, error) {
	info, err := c.store.GetInfo(ctx, bookID)
	if errors.Is(err, ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &info, nil
}

func (c *Concept) BookIDs(ctx context.Context) ([]uuid.UUID, error) {
	return c.store.ListBookIDs(ctx)
}
