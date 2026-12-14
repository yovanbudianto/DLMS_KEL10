package syncs

import (
	"context"
	"errors"
	"fmt"
	"image/color"
	"log/slog"
	"strings"

	"github.com/google/uuid"

	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
)

func SeedDemoData(ctx context.Context, svc *Services, logger *slog.Logger) error {
	if logger == nil {
		logger = slog.Default()
	}

	seedUsers := []struct {
		email    string
		name     string
		password string
		role     identity.Role
	}{
		{"admin@dlms.local", "Nadia Kusuma", "AdminPass123!", identity.RoleAdmin},
		{"librarian@dlms.local", "Raka Pratama", "Librarian123!", identity.RoleLibrarian},
		{"member@dlms.local", "Siti Rahma", "MemberPass123!", identity.RoleMember},
		{"reader@dlms.local", "Budi Santoso", "ReaderPass123!", identity.RoleMember},
		{"dewi@dlms.local", "Dewi Lestari", "DewiPass123!", identity.RoleMember},
	}

	usersByEmail := make(map[string]identity.User)
	for _, u := range seedUsers {
		created, err := svc.Identity.Register(ctx, u.email, u.name, u.password, u.role)
		if errors.Is(err, identity.ErrEmailExists) {
			list, lErr := svc.Identity.ListUsers(ctx, identity.ListFilter{Query: u.email, Limit: 5})
			if lErr == nil && len(list.Items) > 0 {
				usersByEmail[u.email] = list.Items[0]
			}
			continue
		}
		if err != nil {
			return fmt.Errorf("seed user %s: %w", u.email, err)
		}
		usersByEmail[u.email] = created
	}

	// Demo identity documents: Siti and Budi are verified, Dewi waits for review.
	if svc.Verification != nil {
		docs := []struct {
			email, docType, number, institution string
			verify                              bool
			accent                              color.RGBA
		}{
			{"member@dlms.local", "ktp", "3578014507020003", "", true, color.RGBA{37, 99, 235, 255}},
			{"reader@dlms.local", "ktm", "5803025099", "Universitas Katolik Widya Mandala Surabaya", true, color.RGBA{22, 101, 52, 255}},
			{"dewi@dlms.local", "ktm", "5803025101", "Universitas Katolik Widya Mandala Surabaya", false, color.RGBA{22, 101, 52, 255}},
		}
		var reviewer uuid.UUID
		if lib, ok := usersByEmail["librarian@dlms.local"]; ok {
			reviewer = lib.ID
		}
		for _, d := range docs {
			u, ok := usersByEmail[d.email]
			if !ok {
				continue
			}
			if _, err := svc.Verification.GetByUser(ctx, u.ID); err == nil {
				continue
			}
			v, err := svc.Verification.Submit(ctx, u.ID, verification.Submission{
				DocType: verification.DocType(d.docType), DocNumber: d.number, Institution: d.institution, Image: demoCardImage(d.accent),
			})
			if err != nil {
				return fmt.Errorf("seed verification %s: %w", d.email, err)
			}
			if d.verify && reviewer != uuid.Nil {
				if _, err := svc.Verification.Approve(ctx, v.ID, reviewer); err != nil {
					return fmt.Errorf("approve verification %s: %w", d.email, err)
				}
			}
		}
	}

	tagNames := []string{
		"Software Design", "Distributed Systems", "Typography", "Human Factors",
		"Databases", "History", "Architecture", "Ethics & Technology",
	}
	tagsByName := make(map[string]catalog.Tag)
	for _, name := range tagNames {
		t, err := svc.Catalog.CreateTag(ctx, name)
		if errors.Is(err, catalog.ErrTagExists) {
			continue
		}
		if err != nil {
			return fmt.Errorf("seed tag %s: %w", name, err)
		}
		tagsByName[name] = t
	}
	if allTags, err := svc.Catalog.ListTags(ctx); err == nil {
		for _, t := range allTags {
			tagsByName[t.Name] = t
		}
	}

	seedBooks := []struct {
		in   catalog.CreateBookInput
		tags []string
	}{
		{
			in: catalog.CreateBookInput{
				ISBN: "978-0262044813", Title: "The Essence of Software", Author: "Daniel Jackson",
				Publisher: "MIT Press", PublishedYear: 2021, CallNumber: "QA76.758 .J33",
				Description: "Why concepts matter for great design, introducing concept structures and synchronizations for modular software.",
				CoverColor:  "#1E4D3B", TotalCopies: 3,
			},
			tags: []string{"Software Design", "Human Factors"},
		},
		{
			in: catalog.CreateBookInput{
				ISBN: "978-1449373320", Title: "Designing Data-Intensive Applications", Author: "Martin Kleppmann",
				Publisher: "O'Reilly Media", PublishedYear: 2017, CallNumber: "QA76.9 .D3 K54",
				Description: "Foundational patterns behind reliable, scalable, and maintainable storage engines and distributed data pipelines.",
				CoverColor:  "#7A2E26", TotalCopies: 2,
			},
			tags: []string{"Distributed Systems", "Databases"},
		},
		{
			in: catalog.CreateBookInput{
				ISBN: "978-0465050659", Title: "The Design of Everyday Things", Author: "Don Norman",
				Publisher: "Basic Books", PublishedYear: 2013, CallNumber: "TS171.4 .N67",
				Description: "Affordances, signifiers, conceptual models, and why human-centered feedback prevents everyday friction.",
				CoverColor:  "#9E4422", TotalCopies: 4,
			},
			tags: []string{"Human Factors", "Software Design"},
		},
		{
			in: catalog.CreateBookInput{
				ISBN: "978-0881792126", Title: "The Elements of Typographic Style", Author: "Robert Bringhurst",
				Publisher: "Hartley & Marks", PublishedYear: 2012, CallNumber: "Z246 .B74",
				Description: "Practical craft of page proportions, rhythm, type pairing, and readable print and digital layouts.",
				CoverColor:  "#2C3E50", TotalCopies: 1,
			},
			tags: []string{"Typography", "History"},
		},
		{
			in: catalog.CreateBookInput{
				ISBN: "978-0262039536", Title: "Value Sensitive Design", Author: "Batya Friedman & David Hendry",
				Publisher: "MIT Press", PublishedYear: 2019, CallNumber: "QA76.9 .H85 F75",
				Description: "Tripartite conceptual, empirical, and technical investigations for accounting for human values in technology.",
				CoverColor:  "#3D4F3A", TotalCopies: 3,
			},
			tags: []string{"Ethics & Technology", "Human Factors"},
		},
		{
			in: catalog.CreateBookInput{
				ISBN: "978-0134190440", Title: "The Go Programming Language", Author: "Alan Donovan & Brian Kernighan",
				Publisher: "Addison-Wesley", PublishedYear: 2015, CallNumber: "QA76.73 .G63 D66",
				Description: "Idiomatic Go concurrency, interfaces, testing, and clear package boundaries for production services.",
				CoverColor:  "#1F4E5F", TotalCopies: 3,
			},
			tags: []string{"Software Design", "Distributed Systems"},
		},
		{
			in: catalog.CreateBookInput{
				ISBN: "978-0195019193", Title: "A Pattern Language", Author: "Christopher Alexander",
				Publisher: "Oxford University Press", PublishedYear: 1977, CallNumber: "NA2540 .A44",
				Description: "Timeless architectural patterns linking towns, buildings, and human rooms into livable spaces.",
				CoverColor:  "#6B4E2E", TotalCopies: 2,
			},
			tags: []string{"Architecture", "History"},
		},
		{
			in: catalog.CreateBookInput{
				ISBN: "978-1492080510", Title: "Database Internals", Author: "Alex Petrov",
				Publisher: "O'Reilly Media", PublishedYear: 2019, CallNumber: "QA76.9 .D3 P48",
				Description: "B-Trees, LSM-Trees, consensus algorithms, and replication internals of modern relational and distributed stores.",
				CoverColor:  "#3E3247", TotalCopies: 2,
			},
			tags: []string{"Databases", "Distributed Systems"},
		},
	}

	seededBooks := make([]catalog.Book, 0, len(seedBooks))
	for _, sb := range seedBooks {
		var tids []uuid.UUID
		for _, tn := range sb.tags {
			if t, ok := tagsByName[tn]; ok {
				tids = append(tids, t.ID)
			}
		}
		sb.in.TagIDs = tids
		created, err := svc.Catalog.CreateBook(ctx, sb.in)
		if errors.Is(err, catalog.ErrISBNExists) {
			continue
		}
		if err != nil {
			return fmt.Errorf("seed book %s: %w", sb.in.ISBN, err)
		}
		seededBooks = append(seededBooks, created)
	}

	// Demo e-books: short original study notes as PDFs for three titles.
	if svc.Ebook != nil {
		if staff, ok := usersByEmail["librarian@dlms.local"]; ok {
			notes := map[string][]string{
				"Designing Data-Intensive Applications": {
					"Catatan ini merangkum cara berpikir tentang sistem data: tiga tujuan utamanya adalah keandalan, skalabilitas, dan kemudahan perawatan. Sistem yang andal tetap bekerja benar walaupun ada kesalahan perangkat keras, perangkat lunak, atau manusia.",
					"Skalabilitas dibahas lewat beban dan kinerja. Ukur beban dengan parameter yang relevan, misalnya jumlah permintaan per detik, lalu lihat persentil waktu respons, bukan hanya rata-rata.",
					"Replikasi menyimpan salinan data di beberapa mesin. Leader-follower paling umum: semua penulisan lewat leader, follower menyalin perubahan. Tantangannya adalah jeda replikasi dan apa yang terlihat oleh pembaca.",
					"Partisi membagi data besar ke beberapa node. Kunci partisi menentukan seberapa rata beban tersebar; partisi yang tidak seimbang membuat satu node menjadi titik panas.",
					"Pertanyaan latihan: kapan aplikasi perpustakaan seperti DLMS butuh replikasi? Tabel mana yang paling sering dibaca, dan mana yang paling sering ditulis?",
				},
				"The Essence of Software": {
					"Catatan ini membahas gagasan concept design: perangkat lunak dipahami sebagai kumpulan concept yang masing-masing punya tujuan, state, dan aksi sendiri.",
					"Sebuah concept harus bisa dijelaskan tanpa merujuk concept lain. Di DLMS, Reservation tidak tahu apa-apa tentang Catalog; keduanya dihubungkan oleh sinkronisasi.",
					"Sinkronisasi menyatakan aturan lintas concept, misalnya: ketika buku dikembalikan, salinan disisihkan untuk antrean reservasi terdepan.",
					"Concept yang baik bisa dipakai ulang di aplikasi lain dan mudah dipahami pengguna karena tujuannya jelas.",
					"Latihan: tuliskan purpose, state, dan actions untuk concept Verification di DLMS.",
				},
				"Database Internals": {
					"Catatan ini merangkum bagaimana mesin basis data menyimpan dan mencari data di disk.",
					"B-Tree menjaga data tetap terurut dalam halaman-halaman berukuran tetap sehingga pencarian, penyisipan, dan penghapusan butuh sedikit akses disk.",
					"LSM-Tree menulis data ke memori terlebih dahulu lalu menggabungkannya ke file terurut di disk; cocok untuk beban tulis yang tinggi.",
					"Untuk sistem terdistribusi, algoritma konsensus membantu beberapa node menyepakati satu nilai walaupun sebagian node gagal.",
					"Latihan: indeks apa yang dibutuhkan tabel loans di DLMS agar pencarian riwayat per anggota tetap cepat?",
				},
			}
			all, _ := svc.Catalog.ListBooks(ctx, catalog.ListFilter{Page: 1, Limit: 100})
			for _, b := range all.Items {
				paras, ok := notes[b.Title]
				if !ok {
					continue
				}
				if info, _ := svc.Ebook.Find(ctx, b.ID); info != nil {
					continue
				}
				name := strings.ToLower(strings.ReplaceAll(b.Title, " ", "-")) + "-catatan.pdf"
				if _, err := svc.Ebook.Upload(ctx, b.ID, staff.ID, name, demoPDF(b.Title, b.Author, paras)); err != nil {
					return fmt.Errorf("seed ebook %s: %w", b.Title, err)
				}
			}
		}
	}

	member := usersByEmail["member@dlms.local"]
	reader := usersByEmail["reader@dlms.local"]
	if member.ID != uuid.Nil && len(seededBooks) >= 5 {
		_, _ = svc.BorrowBook(ctx, member.ID, seededBooks[3].ID)
		_, _ = svc.BorrowBook(ctx, member.ID, seededBooks[0].ID)
		if reader.ID != uuid.Nil {
			_, _ = svc.PlaceReservation(ctx, reader.ID, seededBooks[3].ID)
		}

		// Reviews only come from readers who borrowed the book: hand over the
		// member's loan, and give the reader a finished (returned) loan first.
		staff := usersByEmail["librarian@dlms.local"]
		if staff.ID != uuid.Nil {
			if open, err := svc.Circulation.GetActiveLoanForBook(ctx, member.ID, seededBooks[0].ID); err == nil && open != nil {
				_, _ = svc.ConfirmHandover(ctx, staff, open.ID)
			}
			_, _ = svc.SubmitReview(ctx, member, seededBooks[0].ID, 5, "Clear mental model for separating concepts from syncs.")
			if reader.ID != uuid.Nil {
				if l, err := svc.BorrowBook(ctx, reader.ID, seededBooks[1].ID); err == nil {
					_, _ = svc.ConfirmHandover(ctx, staff, l.ID)
					_, _, _ = svc.ReturnBook(ctx, staff, l.ID)
				}
				_, _ = svc.SubmitReview(ctx, reader, seededBooks[1].ID, 5, "Essential reference for PostgreSQL indexing and replication.")
			}
		}

		rl, err := svc.ReadingList.CreateList(ctx, member.ID, "Semester 3 Web Systems", "Core readings for Design and Advanced Web Programming.", false)
		if err == nil {
			_, _ = svc.AddBookToReadingList(ctx, member.ID, rl.ID, seededBooks[0].ID, "Concept design framework")
			_, _ = svc.AddBookToReadingList(ctx, member.ID, rl.ID, seededBooks[4].ID, "Value Sensitive Design reference")
		}
	}

	// A public list published by staff: members see it as a staff recommendation.
	if lib, ok := usersByEmail["librarian@dlms.local"]; ok && len(seededBooks) >= 5 {
		pick, err := svc.ReadingList.CreateList(ctx, lib.ID, "Rekomendasi Petugas: Desain Perangkat Lunak", "Bacaan pilihan petugas untuk mata kuliah Desain dan Pemrograman Web Lanjut.", true)
		if err == nil {
			_, _ = svc.AddBookToReadingList(ctx, lib.ID, pick.ID, seededBooks[0].ID, "Mulai dari sini: concept dan sinkronisasi")
			_, _ = svc.AddBookToReadingList(ctx, lib.ID, pick.ID, seededBooks[2].ID, "Contoh kode Go yang rapi")
			_, _ = svc.AddBookToReadingList(ctx, lib.ID, pick.ID, seededBooks[4].ID, "Nilai dan etika dalam desain")
		}
	}

	logger.Info("seed complete", "users", len(usersByEmail), "books_created", len(seededBooks))
	return nil
}
