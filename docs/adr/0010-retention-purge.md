# 0010. Retensi data: purge user terhapus dan pemangkasan audit log

- **Status:** Diterima
- **Tanggal:** 2026-12-10

## Konteks

ADR 0008 memakai soft delete: user yang dihapus tetap ada di `users.users` beserta seluruh datanya di `auth` (kredensial, sesi, token, 2FA, akun tertaut). Akibatnya data pribadi tidak pernah benar-benar hilang (UU PDP / GDPR), dan lingkungan seperti staging — yang dibanjiri akun buatan suite E2E setiap malam — terus membesar. Audit log juga tumbuh tanpa batas.

## Keputusan

- **`PURGE_DELETED_AFTER_DAYS`** (default kosong = tidak pernah): job harian di modul `users` (`UsersRetention` → `PurgeDeletedUsersCommand`) menghapus permanen user yang soft-deleted lebih lama dari N hari, per batch dalam transaksi, dan menerbitkan **`users.user-purged`** (payload hanya `userId`) lewat outbox untuk tiap user. Undangan yang sudah diterima, dicabut, atau kedaluwarsa lebih dari N hari ikut dihapus.
- Modul pemilik data lain **bereaksi pada event itu** — tanpa query lintas schema (ADR 0003): `auth` menghapus credential, session (+ refresh token via cascade), one-time token, faktor/recovery code/challenge 2FA, trusted device, dan akun OAuth lewat port `UserAuthDataEraser`, sekali per event (`processOnce`). Modul baru yang menyimpan data per user wajib melakukan hal yang sama.
- **`AUDIT_RETENTION_DAYS`** (default kosong): job harian di modul `audit` menghapus entri yang lebih tua dari N hari. Purge sendiri tercatat di audit (`users.user-purged`).
- Job berjalan di setiap instance; penghapusan dan consumer-nya idempoten.

## Alternatif yang ditolak

- **Anonimisasi di tempat** (ganti email/nama dengan placeholder) — baris tetap ada dan tiap modul harus tahu kolom mana yang pribadi; hard delete lebih sederhana dan pasti.
- **Purge langsung oleh `users` ke tabel `auth`** — melanggar kepemilikan schema per modul dan menghalangi ekstraksi modul menjadi service.
- **Hard delete saat `DELETE /users/:id`** — kehilangan masa tenggang untuk membatalkan penghapusan dan jejak investigasi.

## Konsekuensi

- Positif: data pribadi benar-benar hilang setelah masa retensi; ukuran staging stabil; pola event yang sama berlaku untuk modul baru.
- Negatif: setelah purge, user tidak bisa dipulihkan. Audit log masih menyimpan `metadata` lama (mis. email di `users.user-created`) sampai `AUDIT_RETENTION_DAYS` — set keduanya bila kebijakan privasi mewajibkan.
- Yang harus dijaga: setiap modul yang menyimpan data per user men-subscribe `users.user-purged`; `test/retention.e2e-spec.ts` memeriksa `auth`.
