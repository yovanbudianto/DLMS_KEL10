import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Masukkan alamat email yang valid."),
  password: z.string().min(1, "Kata sandi wajib diisi."),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Masukkan alamat email yang valid."),
});

// Same rule as the backend: 8-128 characters with at least one letter and one digit.
const passwordRule = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter.")
  .max(128, "Kata sandi maksimal 128 karakter.")
  .regex(/\p{L}/u, "Kata sandi harus mengandung huruf.")
  .regex(/[0-9]/, "Kata sandi harus mengandung angka.");

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(1, "Kode atau tautan pemulihan wajib diisi."),
    new_password: passwordRule,
    confirm_password: z.string(),
  })
  .refine((v) => v.new_password === v.confirm_password, {
    path: ["confirm_password"],
    message: "Konfirmasi kata sandi tidak sama.",
  });

export const registerSchema = z.object({
  full_name: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120),
  email: z.string().trim().email("Masukkan alamat email yang valid."),
  password: passwordRule,
});

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, "Kata sandi lama wajib diisi."),
    new_password: passwordRule,
    confirm_password: z.string(),
  })
  .refine((v) => v.new_password === v.confirm_password, {
    path: ["confirm_password"],
    message: "Konfirmasi kata sandi tidak sama.",
  })
  .refine((v) => v.new_password !== v.current_password, {
    path: ["new_password"],
    message: "Kata sandi baru harus berbeda dari yang lama.",
  });

export const profileSchema = z.object({
  full_name: z.string().trim().min(2, "Nama tampilan minimal 2 karakter.").max(120),
});

export const bookCreateSchema = z.object({
  isbn: z.string().trim().min(10, "ISBN harus 10 sampai 20 karakter.").max(20),
  title: z.string().trim().min(2, "Judul buku minimal 2 karakter.").max(200),
  author: z.string().trim().min(2, "Nama penulis minimal 2 karakter.").max(150),
  publisher: z.string().trim().max(120).optional().default(""),
  published_year: z.coerce.number().int().min(1400, "Tahun terbit minimal 1400.").max(2100),
  call_number: z.string().trim().max(60).optional().default(""),
  description: z.string().trim().max(2000).optional().default(""),
  cover_color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Gunakan kode warna hex 6 digit, misalnya #1B4D3E."),
  total_copies: z.coerce.number().int().min(0, "Jumlah salinan tidak boleh negatif.").max(500),
  tag_ids: z.array(z.string().uuid()).optional().default([]),
});

// PATCH /books/{id} accepts every field except the ISBN, which is fixed once created.
export const bookUpdateSchema = bookCreateSchema.omit({ isbn: true, tag_ids: true });

export const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1, "Pilih rating antara 1 sampai 5.").max(5),
  comment: z.string().trim().max(1500, "Komentar maksimal 1.500 karakter."),
});

export const readingListSchema = z.object({
  title: z.string().trim().min(2, "Judul daftar minimal 2 karakter.").max(120),
  description: z.string().trim().max(500).optional().default(""),
  is_public: z.boolean().default(false),
});

export const tagSchema = z.object({
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter.").max(48),
});
