package api

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/dlms-project/dlms/backend/internal/concepts/ebook"
)

// PUT /books/{id}/ebook — raw PDF body (Content-Type: application/pdf),
// original file name in the X-File-Name header (URL-encoded).
func (s *Server) handleUploadEbook(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, ebook.MaxBytes+1)
	content, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", "e-book file exceeds 15 MB")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_body", "could not read upload")
		return
	}
	name, _ := url.QueryUnescape(r.Header.Get("X-File-Name"))
	info, err := s.syncs.UploadEbook(r.Context(), actor.User, bookID, name, content)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, info)
}

func (s *Server) handleDeleteEbook(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	if err := s.syncs.RemoveEbook(r.Context(), actor.User, bookID); err != nil {
		writeDomainError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// GET /books/{id}/ebook — the PDF for the in-app reader.
func (s *Server) handleReadEbook(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	bookID, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	e, err := s.syncs.OpenEbook(r.Context(), actor.User, bookID)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Length", strconv.Itoa(len(e.Content)))
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Disposition", fmt.Sprintf("inline; filename*=UTF-8''%s", url.PathEscape(e.FileName)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(e.Content)
}
