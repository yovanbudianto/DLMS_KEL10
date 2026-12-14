# Data Model (ERD)

ERD diturunkan dari *state* setiap concept. Setiap tabel milik tepat satu concept. Foreign key hanya dipakai **di dalam** satu concept; referensi **antar-concept** disimpan sebagai ID biasa tanpa foreign key (*reference by ID*), sesuai migrasi `00004_reference_by_id_across_concepts.sql`; tabel `identity_verifications` (migrasi `00005`) dan `ebooks` (migrasi `00006`) mengikuti aturan yang sama. Pembersihan referensi saat buku dihapus dilakukan oleh sync `DeleteBook`, bukan `ON DELETE CASCADE`.

![ERD DLMS](erd/ERD-DLMS.png)

## Tabel per concept

| Concept | Tabel | Relasi di dalam concept |
|---|---|---|
| Identity & Session (autentikasi) | `users`, `sessions` | users 1 — N sessions |
| Catalog | `books`, `tags`, `book_tags` | books N — N tags lewat tabel penghubung `book_tags` |
| Circulation | `loans` | — |
| Reservation | `reservations` | — |
| Review | `reviews` | — |
| ReadingList | `reading_lists`, `reading_list_items` | reading_lists 1 — N reading_list_items |
| Verification | `identity_verifications` | — (satu baris per pengguna) |
| Ebook | `ebooks` | — (satu PDF per buku) |

## Referensi antar-concept (reference by ID)

| Kolom | Merujuk ke | Kardinalitas |
|---|---|---|
| `loans.user_id` | `users.id` | satu `users` — nol atau banyak `loans` |
| `reservations.user_id` | `users.id` | satu `users` — nol atau banyak `reservations` |
| `reviews.user_id` | `users.id` | satu `users` — nol atau banyak `reviews` |
| `reading_lists.user_id` | `users.id` | satu `users` — nol atau banyak `reading_lists` |
| `loans.book_id` | `books.id` | satu `books` — nol atau banyak `loans` |
| `reservations.book_id` | `books.id` | satu `books` — nol atau banyak `reservations` |
| `reviews.book_id` | `books.id` | satu `books` — nol atau banyak `reviews` |
| `reading_list_items.book_id` | `books.id` | satu `books` — nol atau banyak `reading_list_items` |
| `identity_verifications.user_id` | `users.id` | satu `users` — nol atau satu `identity_verifications` |
| `identity_verifications.reviewed_by` | `users.id` | satu `users` — nol atau banyak `identity_verifications` |
| `ebooks.book_id` | `books.id` | satu `books` — nol atau satu `ebooks` |
| `ebooks.uploaded_by` | `users.id` | satu petugas/admin — nol atau banyak `ebooks` (tidak digambar agar diagram tetap terbaca) |

## Mermaid

Garis putus-putus (`..`) pada Mermaid = reference by ID.

```mermaid
erDiagram
    users ||--o{ sessions : "memiliki"
    users ||..o{ loans : "reference by ID"
    users ||..o{ reservations : "reference by ID"
    users ||..o{ reviews : "reference by ID"
    users ||..o{ reading_lists : "reference by ID"
    reading_lists ||--o{ reading_list_items : "berisi"
    books ||..o{ loans : "reference by ID"
    books ||..o{ reservations : "reference by ID"
    books ||..o{ reviews : "reference by ID"
    books ||..o{ reading_list_items : "reference by ID"
    books ||--o{ book_tags : "memiliki"
    tags ||--o{ book_tags : "menandai"
    users ||..o| identity_verifications : "reference by ID"
    users ||..o{ identity_verifications : "diperiksa oleh"
    books ||..o| ebooks : "versi e-book"
    users {
        UUID id PK
        TEXT email UK
        TEXT full_name
        TEXT password_hash
        TEXT role
        BOOLEAN is_active
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }
    sessions {
        UUID id PK
        UUID user_id FK
        TEXT token_hash UK
        TEXT csrf_token
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ revoked_at "nullable"
        TIMESTAMPTZ created_at
    }
    books {
        UUID id PK
        TEXT isbn UK
        TEXT title
        TEXT author
        TEXT publisher
        INT published_year
        TEXT call_number
        TEXT description
        TEXT cover_color
        INT total_copies
        INT available_copies
        DOUBLE avg_rating
        INT review_count
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }
    tags {
        UUID id PK
        TEXT name UK
        TEXT slug UK
        TIMESTAMPTZ created_at
    }
    book_tags {
        UUID book_id PK,FK
        UUID tag_id PK,FK
    }
    ebooks {
        UUID book_id PK "reference by ID"
        TEXT file_name
        INT size_bytes
        BYTEA content
        UUID uploaded_by "reference by ID"
        TIMESTAMPTZ uploaded_at
    }
    loans {
        UUID id PK
        UUID user_id "reference by ID"
        UUID book_id "reference by ID"
        TEXT status
        TIMESTAMPTZ requested_at
        TIMESTAMPTZ borrowed_at
        TIMESTAMPTZ due_at
        TIMESTAMPTZ returned_at "nullable"
        INT renew_count
        INT late_days
        INT fine_amount
        TEXT incident_type
        TEXT incident_note
        INT recommended_compensation
        INT final_compensation
        TEXT compensation_status
    }
    reservations {
        UUID id PK
        UUID user_id "reference by ID"
        UUID book_id "reference by ID"
        TEXT status
        INT queue_position
        TIMESTAMPTZ created_at
        TIMESTAMPTZ ready_at "nullable"
        TIMESTAMPTZ expires_at "nullable"
    }
    reviews {
        UUID id PK
        UUID user_id "reference by ID"
        UUID book_id "reference by ID"
        INT rating
        TEXT comment
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }
    reading_lists {
        UUID id PK
        UUID user_id "reference by ID"
        TEXT title
        TEXT description
        BOOLEAN is_public
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }
    reading_list_items {
        UUID list_id PK,FK
        UUID book_id PK "reference by ID"
        TEXT note
        TIMESTAMPTZ added_at
    }
    identity_verifications {
        UUID id PK
        UUID user_id "reference by ID"
        TEXT document_type
        TEXT document_number UK
        TEXT institution
        TEXT image_mime
        BYTEA image
        TEXT status
        TEXT reject_reason
        UUID reviewed_by "reference by ID"
        TIMESTAMPTZ submitted_at
        TIMESTAMPTZ reviewed_at "nullable"
    }
```

## Data dictionary

| Concept | Entity | Attribute | Type | Constraints | Description |
|---|---|---|---|---|---|
| Identity & Session | `users` | `id` | UUID | PK, default gen_random_uuid() | ID pengguna |
| Identity & Session | `users` | `email` | TEXT | NOT NULL, UNIQUE | Email untuk login |
| Identity & Session | `users` | `full_name` | TEXT | NOT NULL | Nama tampilan |
| Identity & Session | `users` | `password_hash` | TEXT | NOT NULL | Hash argon2id dari password |
| Identity & Session | `users` | `role` | TEXT | NOT NULL, IN (member, librarian, admin), default member | Peran yang menentukan hak akses |
| Identity & Session | `users` | `is_active` | BOOLEAN | NOT NULL, default TRUE | FALSE = akun dinonaktifkan admin |
| Identity & Session | `users` | `created_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu pendaftaran |
| Identity & Session | `users` | `updated_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu perubahan terakhir |
| Identity & Session | `sessions` | `id` | UUID | PK | ID sesi |
| Identity & Session | `sessions` | `user_id` | UUID | NOT NULL, FK → users.id ON DELETE CASCADE | Pemilik sesi |
| Identity & Session | `sessions` | `token_hash` | TEXT | NOT NULL, UNIQUE | Hash token di cookie HttpOnly |
| Identity & Session | `sessions` | `csrf_token` | TEXT | NOT NULL | Token CSRF untuk request yang mengubah data |
| Identity & Session | `sessions` | `expires_at` | TIMESTAMPTZ | NOT NULL | Batas berlaku sesi |
| Identity & Session | `sessions` | `revoked_at` | TIMESTAMPTZ | NULL | Diisi saat logout atau akun dinonaktifkan |
| Identity & Session | `sessions` | `created_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu login |
| Catalog | `books` | `id` | UUID | PK | ID buku |
| Catalog | `books` | `isbn` | TEXT | NOT NULL, UNIQUE | ISBN buku |
| Catalog | `books` | `title` | TEXT | NOT NULL | Judul |
| Catalog | `books` | `author` | TEXT | NOT NULL | Penulis |
| Catalog | `books` | `publisher` | TEXT | NOT NULL, default '' | Penerbit |
| Catalog | `books` | `published_year` | INT | NOT NULL, 1400–2100 | Tahun terbit |
| Catalog | `books` | `call_number` | TEXT | NOT NULL, default '' | Nomor panggil di rak |
| Catalog | `books` | `description` | TEXT | NOT NULL, default '' | Ringkasan isi |
| Catalog | `books` | `cover_color` | TEXT | NOT NULL, hex color | Warna aksen sampul |
| Catalog | `books` | `total_copies` | INT | NOT NULL, ≥ 0 | Jumlah salinan fisik yang dimiliki |
| Catalog | `books` | `available_copies` | INT | NOT NULL, 0 ≤ x ≤ total_copies | Salinan di rak (tidak dipinjam/disisihkan) |
| Catalog | `books` | `avg_rating` | DOUBLE | NOT NULL, default 0 | Rata-rata rating (diisi sync dari Review) |
| Catalog | `books` | `review_count` | INT | NOT NULL, default 0 | Jumlah ulasan (diisi sync dari Review) |
| Catalog | `books` | `created_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu dibuat |
| Catalog | `books` | `updated_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu perubahan terakhir |
| Catalog | `tags` | `id` | UUID | PK | ID kategori |
| Catalog | `tags` | `name` | TEXT | NOT NULL, UNIQUE | Nama kategori topik |
| Catalog | `tags` | `slug` | TEXT | NOT NULL, UNIQUE | Versi URL dari nama |
| Catalog | `tags` | `created_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu dibuat |
| Catalog | `book_tags` | `book_id` | UUID | PK (book_id, tag_id), FK → books.id ON DELETE CASCADE | Buku |
| Catalog | `book_tags` | `tag_id` | UUID | PK (book_id, tag_id), FK → tags.id ON DELETE CASCADE | Kategori |
| Ebook | `ebooks` | `book_id` | UUID | PK, reference by ID (Catalog) | Buku yang punya versi e-book; satu PDF per buku |
| Ebook | `ebooks` | `file_name` | TEXT | NOT NULL, 1–124 karakter | Nama file asli (sudah dibersihkan) |
| Ebook | `ebooks` | `size_bytes` | INT | NOT NULL, 1 B – 15 MB | Ukuran file |
| Ebook | `ebooks` | `content` | BYTEA | NOT NULL, octet_length = size_bytes | Isi PDF, dibaca lewat pdf.js di aplikasi |
| Ebook | `ebooks` | `uploaded_by` | UUID | NOT NULL, reference by ID (Identity) | Petugas/admin yang mengunggah |
| Ebook | `ebooks` | `uploaded_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu unggah/ganti |
| Circulation | `loans` | `id` | UUID | PK | ID pinjaman |
| Circulation | `loans` | `user_id` | UUID | NOT NULL, reference by ID (Identity) | Anggota peminjam |
| Circulation | `loans` | `book_id` | UUID | NOT NULL, reference by ID (Catalog) | Buku yang dipinjam |
| Circulation | `loans` | `status` | TEXT | NOT NULL, IN (pending, active, overdue, returned, rejected) | Tahap pinjaman |
| Circulation | `loans` | `requested_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu anggota mengajukan |
| Circulation | `loans` | `borrowed_at` | TIMESTAMPTZ | NOT NULL | Waktu serah terima fisik |
| Circulation | `loans` | `due_at` | TIMESTAMPTZ | NOT NULL | Jatuh tempo (serah terima + 7 hari) |
| Circulation | `loans` | `returned_at` | TIMESTAMPTZ | NULL | Waktu pengembalian / ditutup |
| Circulation | `loans` | `renew_count` | INT | NOT NULL, 0–1 | Jumlah perpanjangan |
| Circulation | `loans` | `late_days` | INT | NOT NULL, ≥ 0 | Hari terlambat |
| Circulation | `loans` | `fine_amount` | INT | NOT NULL, ≥ 0 | Denda Rp3.000 × hari terlambat |
| Circulation | `loans` | `incident_type` | TEXT | NOT NULL, IN ('', damaged, lost) | Insiden buku rusak/hilang |
| Circulation | `loans` | `incident_note` | TEXT | NOT NULL, default '' | Catatan petugas |
| Circulation | `loans` | `recommended_compensation` | INT | NOT NULL, ≥ 0 | Rekomendasi (rusak 50rb, hilang 150rb) |
| Circulation | `loans` | `final_compensation` | INT | NOT NULL, ≥ 0 | Nilai akhir yang ditetapkan petugas |
| Circulation | `loans` | `compensation_status` | TEXT | NOT NULL, IN (none, pending, settled) | Status pembayaran kompensasi |
| Reservation | `reservations` | `id` | UUID | PK | ID reservasi |
| Reservation | `reservations` | `user_id` | UUID | NOT NULL, reference by ID (Identity) | Anggota yang mengantre |
| Reservation | `reservations` | `book_id` | UUID | NOT NULL, reference by ID (Catalog) | Buku yang direservasi |
| Reservation | `reservations` | `status` | TEXT | NOT NULL, IN (waiting, ready, claimed, cancelled) | Tahap antrean |
| Reservation | `reservations` | `queue_position` | INT | NOT NULL, ≥ 0 | Urutan di antrean buku |
| Reservation | `reservations` | `created_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu masuk antrean |
| Reservation | `reservations` | `ready_at` | TIMESTAMPTZ | NULL | Waktu salinan disisihkan |
| Reservation | `reservations` | `expires_at` | TIMESTAMPTZ | NULL | Batas klaim (ready_at + 48 jam) |
| Review | `reviews` | `id` | UUID | PK | ID ulasan |
| Review | `reviews` | `user_id` | UUID | NOT NULL, reference by ID (Identity), UNIQUE (book_id, user_id) | Penulis ulasan |
| Review | `reviews` | `book_id` | UUID | NOT NULL, reference by ID (Catalog), UNIQUE (book_id, user_id) | Buku yang diulas |
| Review | `reviews` | `rating` | INT | NOT NULL, 1–5 | Nilai bintang |
| Review | `reviews` | `comment` | TEXT | NOT NULL, default '' | Isi ulasan |
| Review | `reviews` | `created_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu dibuat |
| Review | `reviews` | `updated_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu diubah |
| ReadingList | `reading_lists` | `id` | UUID | PK | ID daftar bacaan |
| ReadingList | `reading_lists` | `user_id` | UUID | NOT NULL, reference by ID (Identity) | Pemilik daftar |
| ReadingList | `reading_lists` | `title` | TEXT | NOT NULL | Judul daftar |
| ReadingList | `reading_lists` | `description` | TEXT | NOT NULL, default '' | Deskripsi singkat |
| ReadingList | `reading_lists` | `is_public` | BOOLEAN | NOT NULL, default FALSE | TRUE = bisa dilihat anggota lain |
| ReadingList | `reading_lists` | `created_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu dibuat |
| ReadingList | `reading_lists` | `updated_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu diubah |
| ReadingList | `reading_list_items` | `list_id` | UUID | PK (list_id, book_id), FK → reading_lists.id ON DELETE CASCADE | Daftar bacaan |
| ReadingList | `reading_list_items` | `book_id` | UUID | PK (list_id, book_id), reference by ID (Catalog) | Buku dalam daftar |
| ReadingList | `reading_list_items` | `note` | TEXT | NOT NULL, default '' | Catatan pemilik |
| ReadingList | `reading_list_items` | `added_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu ditambahkan |
| Verification | `identity_verifications` | `id` | UUID | PK | ID pengajuan verifikasi |
| Verification | `identity_verifications` | `user_id` | UUID | NOT NULL, UNIQUE, reference by ID (Identity) | Pemilik dokumen; satu baris per pengguna |
| Verification | `identity_verifications` | `document_type` | TEXT | NOT NULL, IN (ktp, ktm) | Jenis identitas |
| Verification | `identity_verifications` | `document_number` | TEXT | NOT NULL, 5–20 karakter, UNIQUE (document_type, document_number) | NIK 16 angka atau NIM; satu nomor untuk satu akun |
| Verification | `identity_verifications` | `institution` | TEXT | NOT NULL, default '' | Nama kampus (wajib untuk KTM) |
| Verification | `identity_verifications` | `image_mime` | TEXT | NOT NULL, IN (image/jpeg, image/png) | Jenis foto, dideteksi dari isi file |
| Verification | `identity_verifications` | `image` | BYTEA | NOT NULL, maks. 2 MB | Foto KTP/KTM, hanya bisa dibuka petugas/admin |
| Verification | `identity_verifications` | `status` | TEXT | NOT NULL, IN (pending, verified, rejected), default pending | Hanya verified yang boleh meminjam/reservasi |
| Verification | `identity_verifications` | `reject_reason` | TEXT | NOT NULL, default '' | Alasan penolakan untuk anggota |
| Verification | `identity_verifications` | `reviewed_by` | UUID | NULL, reference by ID (Identity) | Petugas/admin yang memeriksa |
| Verification | `identity_verifications` | `submitted_at` | TIMESTAMPTZ | NOT NULL, default NOW() | Waktu dikirim/dikirim ulang |
| Verification | `identity_verifications` | `reviewed_at` | TIMESTAMPTZ | NULL | Waktu diperiksa |
