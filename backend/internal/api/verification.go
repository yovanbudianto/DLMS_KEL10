package api

import (
	"encoding/base64"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
)

var errInvalidImagePayload = errors.New("document_image must be a base64 JPG or PNG photo of the KTP/KTM (max 2 MB)")

// decodeImagePayload accepts a data URL ("data:image/png;base64,...") or bare base64.
// The real type is checked later from the bytes by the verification concept.
func decodeImagePayload(raw string) ([]byte, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, errInvalidImagePayload
	}
	if strings.HasPrefix(raw, "data:") {
		comma := strings.IndexByte(raw, ',')
		if comma < 0 || !strings.HasSuffix(raw[:comma], ";base64") {
			return nil, errInvalidImagePayload
		}
		raw = raw[comma+1:]
	}
	if base64.StdEncoding.DecodedLen(len(raw)) > verification.MaxImageBytes+3 {
		return nil, verification.ErrInvalidImage
	}
	b, err := base64.StdEncoding.DecodeString(raw)
	if err != nil {
		return nil, errInvalidImagePayload
	}
	return b, nil
}

func (s *Server) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	var req struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		writeDomainError(w, err)
		return
	}
	res, err := s.syncs.ChangePassword(r.Context(), actor.User, req.CurrentPassword, req.NewPassword)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	// All old sessions were revoked; this browser continues on a fresh one.
	s.setSessionCookies(w, res.RawToken, res.CSRFToken)
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleGetMyVerification(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	out, err := s.syncs.GetMyVerification(r.Context(), actor.User)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleResubmitVerification(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	var req struct {
		DocumentType   string `json:"document_type"`
		DocumentNumber string `json:"document_number"`
		Institution    string `json:"institution"`
		DocumentImage  string `json:"document_image"`
	}
	if err := decodeJSONLimit(w, r, &req, MaxUploadBodyBytes); err != nil {
		writeDomainError(w, err)
		return
	}
	img, err := decodeImagePayload(req.DocumentImage)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	out, err := s.syncs.ResubmitVerification(r.Context(), actor.User, verification.Submission{
		DocType: verification.DocType(req.DocumentType), DocNumber: req.DocumentNumber,
		Institution: req.Institution, Image: img,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, out)
}

func (s *Server) handleListVerifications(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	limit, _ := strconv.Atoi(q.Get("limit"))
	out, err := s.syncs.ListVerifications(r.Context(), actor.User, verification.ListFilter{
		Status: verification.Status(q.Get("status")), Page: page, Limit: limit,
	})
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleVerificationDocument(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	id, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	img, mime, err := s.syncs.VerificationDocument(r.Context(), actor.User, id)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Disposition", "inline")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(img)
}

func (s *Server) handleApproveVerification(w http.ResponseWriter, r *http.Request) {
	s.reviewVerification(w, r, true)
}

func (s *Server) handleRejectVerification(w http.ResponseWriter, r *http.Request) {
	s.reviewVerification(w, r, false)
}

func (s *Server) reviewVerification(w http.ResponseWriter, r *http.Request, approve bool) {
	actor, _ := actorFromContext(r.Context())
	id, err := parseUUIDParam(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	var req struct {
		Reason string `json:"reason"`
	}
	if !approve {
		if err := decodeJSON(w, r, &req); err != nil {
			writeDomainError(w, err)
			return
		}
	}
	out, err := s.syncs.ReviewVerification(r.Context(), actor.User, id, approve, req.Reason)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
