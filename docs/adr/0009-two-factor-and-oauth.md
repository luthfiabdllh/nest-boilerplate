# 0009. Two-factor authentication (TOTP) dan login Google

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Konteks

Template harus bisa dipakai untuk aplikasi internal maupun SaaS publik. Akun admin perlu perlindungan lebih dari password. Login Google diminta, tetapi token tetap harus berakhir di cookie httpOnly milik Next.js (pola BFF, ADR 0005).

## Keputusan

**2FA (TOTP, RFC 6238)**

- Opsional per user; **wajib** untuk role di `MFA_REQUIRED_ROLES`. User dengan role wajib yang belum punya 2FA harus menyelesaikan setup saat login (`mfa_setup_required`) sebelum mendapat session.
- Login dua langkah: `/auth/login` mengembalikan `status` (`authenticated` | `mfa_required` | `mfa_setup_required`) dan `mfaToken` sekali pakai (10 menit, maksimal 5 kode salah).
- Secret dienkripsi AES-256-GCM (`ENCRYPTION_KEY`, dukung rotasi). Kode yang sama tidak diterima dua kali (`last_used_step`).
- 10 recovery code sekali pakai (hanya hash yang disimpan).
- "Ingat perangkat ini" (`MFA_TRUSTED_DEVICE_DAYS`, default 30, 0 = mati): token perangkat dicabut saat password diganti/di-reset atau 2FA dimatikan/di-reset.
- Admin (`users:update`) bisa me-reset 2FA user lain — semua session user itu dicabut. Admin tidak bisa me-reset 2FA dirinya sendiri.
- Reset password lewat email **tidak** mematikan 2FA (akses ke mailbox saja tidak cukup).

**OAuth (Google, port `OAuthProvider`)**

- Next.js menjalankan redirect (state + PKCE + nonce) dan menerima callback; Nest menukar code dengan client secret dan memverifikasi `id_token` (JWKS Google, issuer, audience, nonce). `redirectUri` harus ada di `OAUTH_REDIRECT_URIS`.
- Urutan: identitas yang sudah tertaut → email terverifikasi yang cocok dengan akun (auto-link) → akun baru sesuai `REGISTRATION_MODE` (open: daftar; invite: hanya bila ada undangan terbuka; closed: ditolak).
- **Perlindungan pre-account takeover:** bila akun lokal dengan email itu belum terverifikasi, password-nya dihapus dan session-nya dicabut saat pemilik email asli login lewat Google.
- 2FA tetap berlaku untuk login OAuth.

## Alternatif yang ditolak

- **Masa tenggang setup 2FA** atau akses terbatas tanpa 2FA — lebih rumit dan membuka celah selama masa tenggang.
- **OAuth sepenuhnya di Nest** (redirect + callback di API) — butuh domain publik untuk API dan cookie di domain API, bertentangan dengan pola BFF.
- **Hanya recovery code untuk pemulihan** — akun bisa terkunci permanen.

## Konsekuensi

- Next.js perlu halaman/langkah baru: input kode 2FA, setup 2FA saat login dan di pengaturan, tombol Google + route callback, penyimpanan `trustedDeviceToken` di cookie (F6).
- `ENCRYPTION_KEY` wajib di production; kehilangan kunci = semua user harus setup 2FA ulang (admin reset).
- Menambah provider (GitHub, Microsoft): satu adapter `OAuthProvider` + daftarkan di `OAUTH_PROVIDERS`.
