export type ErrorLocale = "id" | "en";

export function detectErrorLocale(): ErrorLocale {
  if (typeof document !== "undefined") {
    const lang = document.documentElement.lang?.toLowerCase() || "";
    if (lang.startsWith("en")) return "en";
  }
  return "id";
}

function pick(locale: ErrorLocale, id: string, en: string): string {
  return locale === "en" ? en : id;
}

/** Plain-language message when the browser cannot reach the library server at all. */
export function toNetworkErrorMessage(locale: ErrorLocale = detectErrorLocale()): string {
  return pick(
    locale,
    "Tidak dapat terhubung ke layanan perpustakaan. Periksa koneksi internetmu lalu coba lagi.",
    "Unable to connect to the library service. Check your internet connection and try again."
  );
}

/** Fallback message mapped strictly by situation (never exposing HTTP status numbers). */
function statusFallback(status: number, locale: ErrorLocale): string {
  if (status === 0) return toNetworkErrorMessage(locale);
  if (status === 400 || status === 422) {
    return pick(
      locale,
      "Data yang dimasukkan belum sesuai. Periksa kembali isianmu lalu coba lagi.",
      "Some of the information entered is not valid. Please check the form and try again."
    );
  }
  if (status === 401) {
    return pick(
      locale,
      "Sesi masukmu sudah berakhir atau data masuk tidak cocok. Silakan masuk kembali.",
      "Your session has ended or your sign-in details do not match. Please sign in again."
    );
  }
  if (status === 403) {
    return pick(
      locale,
      "Kamu tidak memiliki izin untuk melakukan tindakan ini.",
      "You do not have permission to perform this action."
    );
  }
  if (status === 404) {
    return pick(
      locale,
      "Data atau halaman yang kamu cari tidak ditemukan. Mungkin sudah dihapus atau dipindahkan.",
      "The item or page you are looking for could not be found. It may have been removed or moved."
    );
  }
  if (status === 409) {
    return pick(
      locale,
      "Tindakan ini tidak dapat dilakukan karena status data sudah berubah. Muat ulang halaman lalu coba lagi.",
      "This action could not be completed because the item status has changed. Refresh the page and try again."
    );
  }
  if (status === 413) {
    return pick(
      locale,
      "Ukuran berkas yang diunggah terlalu besar. Gunakan berkas yang lebih kecil lalu coba lagi.",
      "The uploaded file is too large. Please choose a smaller file and try again."
    );
  }
  if (status === 429) {
    return pick(
      locale,
      "Terlalu banyak percobaan dalam waktu singkat. Tunggu beberapa saat lalu coba lagi.",
      "Too many attempts in a short time. Please wait a moment and try again."
    );
  }
  if (status >= 500) {
    return pick(
      locale,
      "Layanan perpustakaan sedang mengalami gangguan sementara. Silakan coba lagi beberapa saat lagi.",
      "The library service is temporarily unavailable. Please try again in a moment."
    );
  }
  return pick(
    locale,
    "Permintaan belum dapat diproses saat ini. Silakan coba lagi.",
    "We could not complete your request right now. Please try again."
  );
}

const TECHNICAL_JARGON =
  /\b(400|401|403|404|405|408|409|413|415|422|429|500|502|503|504|http|json|uuid|sql|pgx|eof|csrf|cors|fetch|networkerror|typeerror|syntaxerror|unmarshal|marshal|database|internal server error|bad gateway|service unavailable|request failed|stack|panic|nil|undefined|null)\b/i;

/**
 * Translates any API status, error code, or backend error text into plain,
 * non-technical language that any library reader or staff member can act on.
 */
export function toHumanErrorMessage({
  status = 0,
  code = "",
  rawMessage = "",
  locale = detectErrorLocale(),
}: {
  status?: number;
  code?: string;
  rawMessage?: string;
  locale?: ErrorLocale;
}): string {
  const c = code.toLowerCase().trim();
  const m = rawMessage.replace(/^[a-z_]+:\s*/i, "").trim().toLowerCase();

  // 1. Specific machine error codes
  if (c === "network_error") return toNetworkErrorMessage(locale);
  if (c === "wrong_password") {
    return pick(locale, "Kata sandi lama yang kamu masukkan salah.", "The current password you entered is incorrect.");
  }
  if (c === "invalid_reset_token") {
    return pick(
      locale,
      "Tautan atau kode pemulihan tidak valid atau sudah pernah digunakan.",
      "This recovery link or code is invalid or has already been used."
    );
  }
  if (c === "expired_reset_token") {
    return pick(
      locale,
      "Tautan pemulihan sudah kedaluwarsa. Minta tautan baru di halaman Lupa Kata Sandi.",
      "This recovery link has expired. Request a new link on the Forgot Password page."
    );
  }
  if (c === "verification_required") {
    return pick(
      locale,
      "Akunmu belum diverifikasi petugas. Peminjaman dan reservasi terbuka setelah KTP atau KTM disetujui.",
      "Your account is not verified yet. Borrowing and reservations open once staff approve your ID."
    );
  }
  if (c === "public_list_staff_only") {
    return pick(
      locale,
      "Daftar bacaan publik hanya dapat dibuat oleh petugas dan admin.",
      "Only librarians and admins can publish a public reading list."
    );
  }
  if (c === "review_requires_loan") {
    return pick(
      locale,
      "Ulasan dan rating hanya bisa diberikan setelah kamu pernah meminjam buku ini.",
      "You can only rate and review a book after borrowing it."
    );
  }
  if (c === "body_too_large") {
    return statusFallback(413, locale);
  }
  if (c === "rate_limited" || c === "too_many_requests") {
    return statusFallback(429, locale);
  }
  if (c === "csrf_invalid" || c === "invalid_csrf") {
    return pick(
      locale,
      "Halaman perlu dimuat ulang demi keamanan. Segarkan halaman lalu coba lagi.",
      "The page needs a quick refresh for security. Reload the page and try again."
    );
  }
  if (c === "invalid_json" || c === "invalid_id" || c === "unhealthy" || c === "internal_error") {
    return statusFallback(status || 500, locale);
  }

  // 2. Domain messages from backend concepts
  // Auth & account
  if (m.includes("invalid email or password")) {
    return pick(
      locale,
      "Email atau kata sandi salah. Periksa kembali lalu coba lagi.",
      "Email or password is incorrect. Please check and try again."
    );
  }
  if (m.includes("account is inactive")) {
    return pick(
      locale,
      "Akunmu sedang dinonaktifkan. Hubungi admin perpustakaan untuk bantuan.",
      "Your account has been deactivated. Contact a library administrator for help."
    );
  }
  if (m.includes("email already registered")) {
    return pick(
      locale,
      "Alamat email ini sudah terdaftar. Gunakan email lain atau masuk ke akunmu.",
      "This email address is already registered. Use another email or sign in."
    );
  }
  if (m.includes("invalid email")) {
    return pick(
      locale,
      "Format alamat email belum valid. Periksa kembali penulisan emailmu.",
      "That email address does not look valid. Please check it and try again."
    );
  }
  if (m.includes("full name must be")) {
    return pick(
      locale,
      "Nama lengkap minimal 2 karakter dan maksimal 120 karakter.",
      "Full name must be between 2 and 120 characters."
    );
  }
  if (m.includes("password must be")) {
    return pick(
      locale,
      "Kata sandi minimal 8 karakter serta harus memuat huruf dan angka.",
      "Password must be at least 8 characters and include both letters and digits."
    );
  }
  if (m.includes("must be different from the current password")) {
    return pick(
      locale,
      "Kata sandi baru harus berbeda dari kata sandi sebelumnya.",
      "Your new password must be different from your current password."
    );
  }
  if (m.includes("cannot change own role") || m.includes("deactivate self")) {
    return pick(
      locale,
      "Kamu tidak dapat mengubah peran atau menonaktifkan akunmu sendiri.",
      "You cannot change your own role or deactivate your own account."
    );
  }
  if (m.includes("session") || m.includes("token expired") || m.includes("revoked")) {
    return statusFallback(401, locale);
  }

  // Identity verification
  if (m.includes("already used by another account")) {
    return pick(
      locale,
      "Nomor identitas ini sudah dipakai oleh akun lain.",
      "This ID number is already linked to another account."
    );
  }
  if (m.includes("nik must be")) {
    return pick(
      locale,
      "NIK tidak valid. Pastikan berisi 16 angka sesuai KTP kamu.",
      "Invalid NIK. Make sure it matches the 16 digits on your KTP."
    );
  }
  if (m.includes("student number")) {
    return pick(
      locale,
      "NIM harus berisi 5 sampai 20 huruf atau angka.",
      "Student number must be 5 to 20 letters or digits."
    );
  }
  if (m.includes("institution")) {
    return pick(locale, "Nama kampus wajib diisi dengan lengkap.", "Please enter your campus name.");
  }
  if (m.includes("document photo") || m.includes("document_image") || m.includes("image payload")) {
    return pick(
      locale,
      "Foto KTP atau KTM harus berformat JPG atau PNG yang jelas, minimal 300 piksel, dan maksimal 2 MB.",
      "Your ID photo must be a clear JPG or PNG, at least 300 pixels wide and under 2 MB."
    );
  }
  if (m.includes("already waiting for review") || m.includes("already submitted")) {
    return pick(
      locale,
      "Dokumen identitasmu sudah dikirim dan sedang diperiksa petugas.",
      "Your ID document has already been submitted and is being reviewed."
    );
  }
  if (m.includes("rejection reason")) {
    return pick(
      locale,
      "Tuliskan alasan penolakan antara 3 sampai 300 karakter.",
      "Please enter a rejection reason between 3 and 300 characters."
    );
  }
  if (m.includes("only pending")) {
    return pick(
      locale,
      "Pengajuan ini sudah diproses oleh petugas lain.",
      "This request has already been processed by another staff member."
    );
  }

  // Catalog & e-book
  if (m.includes("isbn already")) {
    return pick(
      locale,
      "Nomor ISBN ini sudah terdaftar pada buku lain di katalog.",
      "This ISBN is already registered for another book in the catalog."
    );
  }
  if (m.includes("invalid isbn")) {
    return pick(locale, "Format ISBN belum valid (10 sampai 20 karakter).", "Please enter a valid ISBN (10 to 20 characters).");
  }
  if (m.includes("book not found")) {
    return pick(
      locale,
      "Buku yang kamu cari tidak ditemukan di katalog.",
      "The book you are looking for could not be found in the catalog."
    );
  }
  if (m.includes("tag already")) {
    return pick(locale, "Nama kategori ini sudah tersedia.", "That category name already exists.");
  }
  if (m.includes("copies out") || m.includes("active loans")) {
    return pick(
      locale,
      "Buku ini tidak dapat dihapus karena masih ada salinan yang sedang dipinjam.",
      "This book cannot be removed while copies are still checked out."
    );
  }
  if (m.includes("no available copies") || m.includes("no copies available")) {
    return pick(
      locale,
      "Semua salinan buku ini sedang dipinjam. Kamu bisa masuk antrean reservasi.",
      "All copies of this book are currently checked out. You can join the reservation waitlist."
    );
  }
  if (m.includes("no copy to remove")) {
    return pick(
      locale,
      "Tidak ada salinan tersedia yang bisa dikurangi saat ini.",
      "There are no available copies left to remove right now."
    );
  }
  if (m.includes("ebook") && m.includes("not found")) {
    return pick(locale, "E-book untuk buku ini belum tersedia.", "No e-book is available for this title yet.");
  }
  if (m.includes("invalid file") || m.includes("pdf")) {
    return pick(locale, "Berkas e-book harus berupa file PDF yang valid.", "The e-book must be a valid PDF file.");
  }

  // Circulation & loans
  if (m.includes("already borrowed")) {
    return pick(
      locale,
      "Kamu sudah meminjam buku ini. Kembalikan terlebih dahulu sebelum meminjam lagi.",
      "You already have this book on loan. Return it before borrowing it again."
    );
  }
  if (m.includes("loan limit")) {
    return pick(
      locale,
      "Kamu sudah mencapai batas maksimal 5 buku pinjaman aktif.",
      "You have reached the maximum limit of 5 active loans."
    );
  }
  if (m.includes("already returned")) {
    return pick(locale, "Pinjaman ini sudah tercatat dikembalikan.", "This loan has already been returned.");
  }
  if (m.includes("max renewal") || m.includes("maximum renewal")) {
    return pick(
      locale,
      "Pinjaman ini sudah mencapai batas maksimal perpanjangan.",
      "This loan has already reached the maximum number of renewals."
    );
  }
  if (m.includes("overdue") && m.includes("renew")) {
    return pick(
      locale,
      "Buku yang melewati jatuh tempo tidak dapat diperpanjang. Kembalikan ke meja petugas.",
      "Overdue books cannot be renewed. Please return the copy to the librarian desk."
    );
  }
  if (m.includes("waiting in the reservation queue") || m.includes("blocked by hold")) {
    return pick(
      locale,
      "Pinjaman tidak dapat diperpanjang karena ada anggota lain yang sedang mengantre buku ini.",
      "This loan cannot be renewed because another member is waiting in the reservation queue."
    );
  }
  if (m.includes("staff cannot borrow")) {
    return pick(
      locale,
      "Akun petugas dan admin tidak dapat mengajukan peminjaman anggota.",
      "Staff and admin accounts cannot submit member loan requests."
    );
  }
  if (m.includes("claim your hold") || m.includes("set aside for your reservation")) {
    return pick(
      locale,
      "Salinan buku sudah disisihkan untuk reservasimu. Buka halaman Reservasi untuk mengklaimnya.",
      "A copy is already set aside for your reservation. Open the Reservations page to claim it."
    );
  }
  if (m.includes("incident") && m.includes("exist")) {
    return pick(
      locale,
      "Laporan kerusakan atau kehilangan untuk pinjaman ini sudah tercatat.",
      "A damage or loss report has already been recorded for this loan."
    );
  }
  if (m.includes("no pending compensation")) {
    return pick(
      locale,
      "Tidak ada tagihan ganti rugi yang belum lunas pada pinjaman ini.",
      "There is no unpaid compensation fee on this loan."
    );
  }

  // Reservations
  if (m.includes("already reserved")) {
    return pick(
      locale,
      "Kamu sudah berada dalam antrean reservasi untuk buku ini.",
      "You are already in the reservation queue for this book."
    );
  }
  if (m.includes("reservation limit")) {
    return pick(
      locale,
      "Kamu sudah mencapai batas maksimal reservasi aktif.",
      "You have reached the maximum number of active reservations."
    );
  }
  if (m.includes("copies available") && m.includes("borrow directly")) {
    return pick(
      locale,
      "Buku ini sedang tersedia di rak. Kamu bisa langsung meminjam tanpa perlu reservasi.",
      "Copies are currently available on the shelf. You can borrow it directly instead of reserving."
    );
  }
  if (m.includes("already have on loan")) {
    return pick(
      locale,
      "Kamu tidak perlu mereservasi buku yang sedang kamu pinjam.",
      "You cannot reserve a book that you currently have on loan."
    );
  }
  if (m.includes("not claimable")) {
    return pick(
      locale,
      "Reservasi ini belum siap diklaim atau batas waktu klaimnya sudah lewat.",
      "This reservation is not ready to claim or the claim window has expired."
    );
  }
  if (m.includes("not cancellable")) {
    return pick(
      locale,
      "Reservasi ini sudah selesai sehingga tidak dapat dibatalkan.",
      "This reservation is already finished and can no longer be cancelled."
    );
  }

  // Reading lists & reviews
  if (m.includes("already in") || m.includes("duplicate")) {
    return pick(
      locale,
      "Buku ini sudah ada di dalam daftar bacaan tersebut.",
      "This book is already in that reading list."
    );
  }
  if (m.includes("not found")) {
    return statusFallback(404, locale);
  }
  if (m.includes("forbidden") || m.includes("permission") || m.includes("unauthorized")) {
    return statusFallback(status === 401 ? 401 : 403, locale);
  }
  if (m.includes("rate limit") || m.includes("too many")) {
    return statusFallback(429, locale);
  }

  // 3. Never leak raw technical jargon or status codes to users
  if (!m || TECHNICAL_JARGON.test(m)) {
    return statusFallback(status, locale);
  }

  // Fallback to a clean status message when backend returns an unmapped English sentence in Indonesian UI
  if (locale === "id" && /^[a-z0-9\s.,'"!?;:()/-]+$/i.test(m) && status >= 400) {
    return statusFallback(status, locale);
  }

  return m.charAt(0).toUpperCase() + m.slice(1);
}

/** Sanitizes any unknown error (including raw browser errors) into plain language. */
export function sanitizeErrorText(raw: string, fallback: string, locale: ErrorLocale = detectErrorLocale()): string {
  const trimmed = raw.trim();
  if (!trimmed || TECHNICAL_JARGON.test(trimmed)) {
    return fallback || statusFallback(0, locale);
  }
  return trimmed;
}
