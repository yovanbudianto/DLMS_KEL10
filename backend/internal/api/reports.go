package api

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/dlms-project/dlms/backend/internal/syncs"
)

// handleStaffOverview: GET /api/v1/staff/overview (librarian, admin)
func (s *Server) handleStaffOverview(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	res, err := s.syncs.StaffOverview(r.Context(), actor.User)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// handleReportSummary: GET /api/v1/reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD (admin)
func (s *Server) handleReportSummary(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromContext(r.Context())
	q := r.URL.Query()
	period, err := syncs.ParseReportPeriod(q.Get("from"), q.Get("to"))
	if err != nil {
		writeDomainError(w, err)
		return
	}
	res, err := s.syncs.BuildReport(r.Context(), actor.User, period)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// handleReportLoansCSV: GET /api/v1/reports/loans.csv?from=&to= (admin)
// Streams every loan requested in the period as a spreadsheet-friendly CSV.
func (s *Server) handleReportLoansCSV(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	period, err := syncs.ParseReportPeriod(q.Get("from"), q.Get("to"))
	if err != nil {
		writeDomainError(w, err)
		return
	}
	loans, err := s.syncs.LoansInPeriod(r.Context(), period)
	if err != nil {
		writeDomainError(w, err)
		return
	}

	filename := fmt.Sprintf("laporan-peminjaman_%s_%s.csv", period.FromDate, period.ToDate)
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)

	// UTF-8 byte order mark so Excel shows names with accents correctly.
	_, _ = w.Write([]byte("\xEF\xBB\xBF"))
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{
		"Tanggal pengajuan", "Nama anggota", "Email", "Judul buku", "ISBN", "Status",
		"Tanggal serah terima", "Jatuh tempo", "Tanggal kembali", "Hari terlambat", "Denda (Rp)",
		"Insiden", "Kompensasi (Rp)", "Status kompensasi", "Perpanjangan",
	})
	fmtTime := func(t *time.Time) string {
		if t == nil || t.IsZero() {
			return ""
		}
		return t.In(syncs.ReportLocation).Format("2006-01-02 15:04")
	}
	for _, l := range loans {
		requested := l.RequestedAt
		due := l.DueAt
		var handedOver *time.Time
		if l.Status != "pending" && l.Status != "rejected" {
			b := l.BorrowedAt
			handedOver = &b
		}
		dueStr := ""
		if l.Status != "pending" && l.Status != "rejected" {
			dueStr = fmtTime(&due)
		}
		compStatus := string(l.CompensationStatus)
		if compStatus == "none" {
			compStatus = ""
		}
		compAmount := ""
		if l.CompensationStatus == "pending" || l.CompensationStatus == "settled" {
			compAmount = strconv.Itoa(l.FinalCompensation)
		}
		_ = cw.Write([]string{
			fmtTime(&requested), l.UserName, l.UserEmail, l.BookTitle, l.BookISBN, string(l.Status),
			fmtTime(handedOver), dueStr, fmtTime(l.ReturnedAt),
			strconv.Itoa(l.LateDays), strconv.Itoa(l.FineAmount),
			string(l.IncidentType), compAmount, compStatus, strconv.Itoa(l.RenewCount),
		})
	}
	cw.Flush()
}
