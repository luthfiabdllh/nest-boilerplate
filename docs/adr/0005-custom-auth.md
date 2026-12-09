# 0005. Auth ditulis sendiri (bukan `@nestjs/authentication`)

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Konteks

Frontend (next-boilerplate) memakai pola BFF: browser hanya bicara ke Next, Next menyimpan token di cookie httpOnly dan memanggil API ini server-to-server. Kebutuhan: JWT RS256 + endpoint JWKS publik, refresh token dengan rotasi + reuse detection + grace period, argon2id, account lockout, verifikasi email, TOTP 2FA, OAuth Google yang **dimulai oleh Next**.

`@nestjs/authentication` 1.0 menyediakan banyak primitif, tetapi: hashing scrypt (bukan argon2), tanpa grace period dan lockout akun, tidak menerbitkan JWKS, alur OAuth dijalankan oleh API dengan cookie di domain API, dan belum ada adapter Prisma (6 store harus ditulis sendiri).

## Keputusan

Auth ditulis sendiri di module `auth` dengan pustaka kecil yang teruji: `jose` (JWT/JWKS), `argon2`, pustaka TOTP. Kredensial (password, MFA, OAuth, session) milik module `auth`; profil user milik module `users`.

## Konsekuensi

- Positif: cocok persis dengan arsitektur BFF dan kontrak next-boilerplate; kontrol penuh atas klaim token dan bentuk response.
- Negatif: kode keamanan menjadi tanggung jawab kita — wajib dicakup unit + e2e test (reuse detection, grace period, lockout, MFA, revoke).
- Evaluasi ulang ketika `@nestjs/authentication` mendukung kebutuhan di atas.
