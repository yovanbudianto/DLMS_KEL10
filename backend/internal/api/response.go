package api

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/google/uuid"

	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/circulation"
	"github.com/dlms-project/dlms/backend/internal/concepts/ebook"
	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/readinglist"
	"github.com/dlms-project/dlms/backend/internal/concepts/reservation"
	"github.com/dlms-project/dlms/backend/internal/concepts/review"
	"github.com/dlms-project/dlms/backend/internal/concepts/session"
	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
	"github.com/dlms-project/dlms/backend/internal/syncs"
)

const MaxBodyBytes = 1 << 20 // 1 MiB

// MaxUploadBodyBytes allows a 2 MiB document photo sent as base64 in JSON.
const MaxUploadBodyBytes = 3 << 20

type ErrorBody struct {
	Code    string            `json:"code"`
	Message string            `json:"message"`
	Fields  map[string]string `json:"fields,omitempty"`
}

type ErrorEnvelope struct {
	Error ErrorBody `json:"error"`
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if payload != nil {
		_ = json.NewEncoder(w).Encode(payload)
	}
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, ErrorEnvelope{Error: ErrorBody{Code: code, Message: message}})
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	return decodeJSONLimit(w, r, dst, MaxBodyBytes)
}

func decodeJSONLimit(w http.ResponseWriter, r *http.Request, dst any, limit int64) error {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			return errBodyTooLarge
		}
		if errors.Is(err, io.EOF) {
			return errEmptyBody
		}
		return errInvalidJSON
	}
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return errInvalidJSON
	}
	return nil
}

var (
	errBodyTooLarge = errors.New("request body exceeds maximum allowed size")
	errEmptyBody    = errors.New("request body cannot be empty")
	errInvalidJSON  = errors.New("request body must be valid JSON")
)

func parseUUIDParam(raw string) (uuid.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil || id == uuid.Nil {
		return uuid.Nil, errors.New("invalid UUID parameter")
	}
	return id, nil
}

func writeDomainError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errBodyTooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, "body_too_large", err.Error())
	case errors.Is(err, errEmptyBody), errors.Is(err, errInvalidJSON):
		writeError(w, http.StatusBadRequest, "invalid_json", err.Error())

	// 400 Bad Request
	case errors.Is(err, identity.ErrInvalidEmail),
		errors.Is(err, identity.ErrInvalidFullName),
		errors.Is(err, identity.ErrWeakPassword),
		errors.Is(err, identity.ErrInvalidRole),
		errors.Is(err, catalog.ErrInvalidISBN),
		errors.Is(err, catalog.ErrInvalidTitle),
		errors.Is(err, catalog.ErrInvalidAuthor),
		errors.Is(err, catalog.ErrInvalidYear),
		errors.Is(err, catalog.ErrInvalidCopies),
		errors.Is(err, catalog.ErrInvalidTagName),
		errors.Is(err, catalog.ErrInvalidColor),
		errors.Is(err, circulation.ErrInvalidIDs),
		errors.Is(err, circulation.ErrInvalidStatus),
		errors.Is(err, circulation.ErrInvalidIncident),
		errors.Is(err, circulation.ErrInvalidCompAmount),
		errors.Is(err, circulation.ErrInvalidCompFilter),
		errors.Is(err, syncs.ErrInvalidReportDate),
		errors.Is(err, syncs.ErrInvalidReportSpan),
		errors.Is(err, reservation.ErrInvalidIDs),
		errors.Is(err, reservation.ErrInvalidStatus),
		errors.Is(err, review.ErrInvalidIDs),
		errors.Is(err, review.ErrInvalidRating),
		errors.Is(err, review.ErrCommentTooLong),
		errors.Is(err, readinglist.ErrInvalidUserID),
		errors.Is(err, readinglist.ErrInvalidBookID),
		errors.Is(err, readinglist.ErrInvalidTitle),
		errors.Is(err, readinglist.ErrNoteTooLong),
		errors.Is(err, errInvalidImagePayload),
		errors.Is(err, verification.ErrInvalidDocType),
		errors.Is(err, verification.ErrInvalidNIK),
		errors.Is(err, verification.ErrInvalidNIM),
		errors.Is(err, verification.ErrInvalidInstitution),
		errors.Is(err, verification.ErrInvalidImage),
		errors.Is(err, verification.ErrInvalidReason),
		errors.Is(err, verification.ErrInvalidIDs),
		errors.Is(err, verification.ErrInvalidStatus),
		errors.Is(err, identity.ErrSamePassword),
		errors.Is(err, ebook.ErrInvalidFile),
		errors.Is(err, ebook.ErrInvalidIDs):
		writeError(w, http.StatusBadRequest, "validation_error", err.Error())

	case errors.Is(err, identity.ErrWrongPassword):
		writeError(w, http.StatusBadRequest, "wrong_password", err.Error())

	case errors.Is(err, identity.ErrInvalidResetToken):
		writeError(w, http.StatusBadRequest, "invalid_reset_token", err.Error())

	case errors.Is(err, identity.ErrExpiredResetToken):
		writeError(w, http.StatusBadRequest, "expired_reset_token", err.Error())

	case errors.Is(err, syncs.ErrVerificationRequired):
		writeError(w, http.StatusForbidden, "verification_required", err.Error())

	case errors.Is(err, syncs.ErrPublicListStaffOnly):
		writeError(w, http.StatusForbidden, "public_list_staff_only", err.Error())

	case errors.Is(err, syncs.ErrReviewRequiresLoan):
		writeError(w, http.StatusForbidden, "review_requires_loan", err.Error())

	// 401 Unauthorized
	case errors.Is(err, identity.ErrInvalidCredentials),
		errors.Is(err, session.ErrEmptyToken),
		errors.Is(err, session.ErrNotFound),
		errors.Is(err, session.ErrExpired),
		errors.Is(err, session.ErrRevoked):
		writeError(w, http.StatusUnauthorized, "unauthorized", err.Error())

	// 403 Forbidden
	case errors.Is(err, identity.ErrAccountInactive),
		errors.Is(err, identity.ErrCannotSelfDemote),
		errors.Is(err, readinglist.ErrForbidden),
		errors.Is(err, syncs.ErrForbidden),
		errors.Is(err, syncs.ErrStaffCannotBorrow):
		writeError(w, http.StatusForbidden, "forbidden", err.Error())

	// 404 Not Found
	case errors.Is(err, identity.ErrNotFound),
		errors.Is(err, catalog.ErrNotFound),
		errors.Is(err, catalog.ErrTagNotFound),
		errors.Is(err, circulation.ErrNotFound),
		errors.Is(err, reservation.ErrNotFound),
		errors.Is(err, review.ErrNotFound),
		errors.Is(err, readinglist.ErrNotFound),
		errors.Is(err, readinglist.ErrItemNotFound),
		errors.Is(err, verification.ErrNotFound),
		errors.Is(err, ebook.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", err.Error())

	// 409 Conflict
	case errors.Is(err, identity.ErrEmailExists),
		errors.Is(err, catalog.ErrISBNExists),
		errors.Is(err, catalog.ErrTagExists),
		errors.Is(err, catalog.ErrNoAvailableCopies),
		errors.Is(err, catalog.ErrCopiesFull),
		errors.Is(err, circulation.ErrAlreadyBorrowed),
		errors.Is(err, circulation.ErrLoanLimitReached),
		errors.Is(err, circulation.ErrAlreadyReturned),
		errors.Is(err, circulation.ErrNotPending),
		errors.Is(err, circulation.ErrNotActive),
		errors.Is(err, circulation.ErrMaxRenewals),
		errors.Is(err, circulation.ErrCannotRenewOverdue),
		errors.Is(err, circulation.ErrNoPendingComp),
		errors.Is(err, circulation.ErrIncidentExists),
		errors.Is(err, catalog.ErrBookHasCopiesOut),
		errors.Is(err, catalog.ErrNoCopyToRemove),
		errors.Is(err, syncs.ErrClaimYourHold),
		errors.Is(err, reservation.ErrAlreadyReserved),
		errors.Is(err, reservation.ErrReservationLimitReached),
		errors.Is(err, reservation.ErrNotClaimable),
		errors.Is(err, reservation.ErrNotCancellable),
		errors.Is(err, readinglist.ErrDuplicate),
		errors.Is(err, syncs.ErrBookCurrentlyInStock),
		errors.Is(err, syncs.ErrCannotReserveOwnLoan),
		errors.Is(err, syncs.ErrRenewBlockedByHold),
		errors.Is(err, verification.ErrDocumentInUse),
		errors.Is(err, verification.ErrAlreadySubmitted),
		errors.Is(err, verification.ErrNotPending):
		writeError(w, http.StatusConflict, "conflict", err.Error())

	default:
		writeError(w, http.StatusInternalServerError, "internal_error", "an unexpected error occurred")
	}
}
