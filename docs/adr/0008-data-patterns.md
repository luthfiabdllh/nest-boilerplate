# 0008. Pola data: UUID v7, soft delete, audit fields, optimistic locking

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Keputusan

Untuk **tabel bisnis** (mis. `users.users` dan fitur baru). Tabel teknis (session, token, outbox, audit log) tidak memakai pola ini.

- **ID UUID v7** dibuat di domain (`newId()`), sehingga entity punya ID sebelum disimpan dan index tetap berurutan waktu.
- **Soft delete** (`deleted_at`): filter `deletedAt: null` diterapkan **terpusat** di repository/Prisma extension, bukan di tiap query. Unique constraint memakai partial index (`WHERE deleted_at IS NULL`) lewat SQL di migration.
- **Audit fields** `created_by` / `updated_by` diisi dari `RequestContext` (CLS) oleh repository.
- **Optimistic locking**: kolom `version`; `PATCH` wajib mengirim `version` → tanpa version 428 `VERSION_REQUIRED`, version usang 409 `CONCURRENCY_CONFLICT`.
- **Audit log** (`audit.audit_logs`) mencatat aksi penting, diisi oleh consumer outbox.

## Konsekuensi

- Soft delete ≠ penghapusan data pribadi (UU PDP / GDPR): hard delete setelah masa retensi diatur di ADR 0010 (`PURGE_DELETED_AFTER_DAYS`).
- Partial unique index ditulis manual di SQL migration; pastikan `prisma migrate dev` tidak menganggapnya _drift_ (fallback: kolom generated `email_active`).
- Klien wajib menyimpan `version` dari response dan mengirimnya kembali saat update.
