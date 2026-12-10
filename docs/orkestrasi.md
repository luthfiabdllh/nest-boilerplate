# Orkestrasi tiga repo

Dokumen kanonik untuk menjalankan **nest-boilerplate** (API), **next-boilerplate** (UI + BFF), **Playwright-Boilerplate** (regresi E2E) dan **astro-boilerplate** (landing page, opsional) bersama. README dan `AGENTS.md` repo lain merujuk ke sini.

## Topologi

```
Browser ──► proxy / load balancer ──► Next (BFF, :3000) ──► Nest API (:4000) ──► PostgreSQL
                                          │                     ├──► SMTP (Mailpit di dev/staging)
                                          │                     └──► OTLP / Sentry / metrics (:9464, internal)
                                          └── JWKS: Nest /.well-known/jwks.json
Playwright ──► Next (UI & BFF) + Nest API (menyiapkan data) + Mailpit API (membaca email)
Pengunjung ──► Astro (landing, :4321) ──► Nest POST /v1/leads (X-Api-Key) — hanya bila LEAD_DESTINATIONS berisi `nest`
```

- Browser **hanya** bicara ke Next. Nest hanya boleh dijangkau BFF (jaringan internal / firewall); `TRUST_PROXY` hanya berisi alamat BFF.
- Next berada di belakang proxy yang mengisi `X-Forwarded-For` (`TRUSTED_PROXY_COUNT`). Tanpa proxy, klien bisa memalsukan IP-nya.
- Server Astro adalah klien mesin-ke-mesin kedua: lead masuk lewat API key, bukan token pengguna. Bila IP pengunjung perlu tercatat dan kuota `email` dihitung per pengunjung, alamat server Astro ikut dimasukkan ke `TRUST_PROXY`.
- Metrics (`METRICS_PORT`) dan Mailpit tidak dipublikasikan ke internet; Mailpit staging wajib basic auth.

## Checklist konfigurasi lintas repo

| Hal                   | Next (`.env`)                           | Nest (`.env`)                                  | Harus                                                                  | Gejala bila salah                                                    |
| --------------------- | --------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Alamat API            | `BACKEND_API_URL`                       | `PORT`                                         | URL Nest **termasuk `/v1`**                                            | Semua BFF 502/504                                                    |
| Verifikasi JWT        | `JWT_JWKS_URL`                          | `JWT_PRIVATE_KEY`, `JWT_KID`                   | JWKS Nest dapat dijangkau dari server Next                             | Login sukses tapi langsung kembali ke `/login`                       |
| Issuer / audience     | `JWT_ISSUER`, `JWT_AUDIENCE`            | `JWT_ISSUER`, `JWT_AUDIENCE`                   | Identik                                                                | Sama seperti di atas                                                 |
| Umur token            | `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL` | `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`        | Identik (cookie = umur token)                                          | Keluar lebih cepat / cookie basi                                     |
| Remember device (2FA) | `TRUSTED_DEVICE_TTL` (detik)            | `MFA_TRUSTED_DEVICE_DAYS` (hari)               | Sama panjangnya                                                        | Diminta kode 2FA lebih cepat dari janji UI                           |
| Link di email         | `NEXT_PUBLIC_APP_URL`                   | `APP_URL`                                      | URL publik Next yang sama                                              | Link reset/verifikasi/undangan ke host salah                         |
| Origin                | `ALLOWED_ORIGINS`                       | `CORS_ORIGINS`                                 | URL publik Next                                                        | 403 "Forbidden origin" pada POST                                     |
| IP klien              | `TRUSTED_PROXY_COUNT`                   | `TRUST_PROXY` (IP/CIDR BFF)                    | Jumlah proxy di depan Next; alamat BFF di Nest                         | Semua pengguna berbagi satu kuota rate limit; audit mencatat IP Next |
| OAuth Google          | (tombol muncul otomatis)                | `GOOGLE_CLIENT_*`, `OAUTH_REDIRECT_URIS`       | Redirect `<APP_URL>/api/auth/oauth/google/callback` terdaftar di kedua | `AUTH_OAUTH_REDIRECT_NOT_ALLOWED`                                    |
| Email                 | —                                       | `MAIL_TRANSPORT=smtp`, `SMTP_URL`, `MAIL_FROM` | `SMTP_STARTTLS=opportunistic` hanya untuk Mailpit tanpa TLS            | Email masuk dead letter (`doesn't offer STARTTLS`)                   |
| Versi                 | `APP_VERSION` (build arg rilis)         | `APP_VERSION` (build arg rilis)                | Diisi pipeline rilis                                                   | `/api/health` & `/health/live` melaporkan `dev`                      |
| Kontrak               | `contract/openapi.json`                 | `openapi.json`                                 | Identik (`npm run contract:pull` → `contract:check`)                   | Issue `contract-drift`; CI merah                                     |
| RBAC                  | `src/lib/rbac.ts`                       | `src/shared/rbac/rbac.ts`                      | Identik (dicek `contract:check`)                                       | Menu tampil tapi API 403, atau sebaliknya                            |

### Landing page (astro-boilerplate) → leads

| Hal           | Astro (`.env`)                    | Nest (`.env`)                         | Harus                                                                                               | Gejala bila salah                                                                         |
| ------------- | --------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Tujuan lead   | `LEAD_DESTINATIONS` berisi `nest` | —                                     | —                                                                                                   | Lead tidak sampai ke Nest (hanya email/webhook/log)                                       |
| Alamat API    | `NEST_API_URL`                    | `PORT`                                | URL Nest **termasuk `/v1`**, dapat dijangkau server Astro                                           | Form menampilkan gagal; log Astro `delivery to "nest" failed`                             |
| API key       | `LEADS_API_KEY`                   | `LEADS_API_KEYS` (koma)               | Kunci Astro ada di daftar Nest. Rotasi: tambah kunci baru di Nest → deploy Astro → hapus kunci lama | 401 `API_KEY_INVALID`; Nest tanpa kunci menolak semua lead                                |
| IP pengunjung | —                                 | `TRUST_PROXY` (+ alamat server Astro) | Astro meneruskan `X-Forwarded-For`                                                                  | Semua pengunjung berbagi satu kuota `THROTTLE_EMAIL_LIMIT`; lead mencatat IP server Astro |
| Retensi       | —                                 | `PURGE_DELETED_AFTER_DAYS`            | Lead yang dihapus admin ikut di-purge                                                               | Data pribadi lead tersimpan selamanya                                                     |

Perilaku yang memengaruhi skenario E2E: `REGISTRATION_MODE`, `EMAIL_VERIFICATION_REQUIRED`, `MFA_REQUIRED_ROLES` — suite men-skip skenario yang tidak berlaku, dengan alasan tertulis.

## Staging untuk E2E

Suite regresi membuat dan menghapus akun sungguhan, jadi staging harus:

1. **Terlindungi**: allowlist IP atau basic auth di depan Next; API dan metrics tidak publik; tanpa data pengguna nyata.
2. **Mailpit** (atau mail catcher setara) menerima semua email: `MAIL_TRANSPORT=smtp`, `SMTP_URL` ke Mailpit, `SMTP_STARTTLS=opportunistic` bila tanpa TLS; Mailpit diakses runner lewat HTTPS + basic auth (`MAILPIT_USERNAME/PASSWORD`).
3. **Batas dilonggarkan untuk runner**: `THROTTLE_LIMIT` (mis. 10000), `THROTTLE_AUTH_LIMIT`, `THROTTLE_EMAIL_LIMIT`, `THROTTLE_REFRESH_LIMIT` (mis. 1000). **Jangan** di production.
4. **Admin bootstrap** dari `npm run db:seed`; bila role admin wajib 2FA, simpan secret-nya sebagai `E2E_ADMIN_TOTP_SECRET`.
5. **Retensi aktif**: `PURGE_DELETED_AFTER_DAYS` (mis. 7) dan `AUDIT_RETENTION_DAYS` (mis. 30), agar akun uji yang dihapus setiap malam benar-benar hilang (ADR 0010).
6. Di repo Playwright: variable `E2E_ALLOWED_HOSTS` hanya berisi host staging — suite menolak host lain.

Lokal, semuanya sudah tersusun di `Playwright-Boilerplate/stack.yml` (`npm run stack:keys && npm run stack:up`).

## Alur perubahan kontrak API

1. Nest: ubah route/schema/RBAC/kode error → `npm run openapi:export` → commit `openapi.json` (CI gagal bila basi).
2. Next: `npm run contract:pull` (default `../nest-boilerplate/openapi.json`, atau URL raw GitHub) → `npm run contract:check` → sesuaikan tipe, `rbac.ts`, penanganan kode error → commit.
3. Bila langkah 2 terlupa, `contract-drift.yml` di repo Next membuka issue setiap hari sampai sinkron.
4. Selektor UI baru untuk E2E: tambahkan di Next + tabel **Selector contract** (`AGENTS.md`), baru dipakai page object Playwright.

## Upgrade terkoordinasi

| Komponen        | Repo                                  | Aturan                                                                                                             |
| --------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Node            | Nest & Astro 24; Next & Playwright 22 | Ubah `.nvmrc`, `engines`, `@types/node` (major mengikuti Node), Dockerfile `NODE_VERSION`, CI ikut `.nvmrc`        |
| TypeScript      | keempatnya                            | Tertahan di 6.0.x sampai `typescript-eslint` mendukung 7 (dependabot memblokir major)                              |
| ESLint          | Nest, Next, Playwright                | Tertahan di 9 (`eslint-config-next` / `typescript-eslint`); Astro sudah di 10 (tidak terikat `eslint-config-next`) |
| Playwright      | Next, Astro, Playwright-Boilerplate   | Versi **exact** dan sama di ketiganya (satu set browser); naikkan bersamaan                                        |
| Zod             | Nest + Next (+ Playwright)            | Major sama (v4); skema validasi dibagi lewat kontrak, bukan paket                                                  |
| Next.js / React | Next                                  | `next`, `react`, `react-dom`, `eslint-config-next` exact dan naik bersama                                          |
| Prisma          | Nest                                  | `prisma` + `@prisma/*` satu grup dependabot; jalankan `docker build` (image migrate)                               |

Urutan aman: backend dulu (kontrak kompatibel ke belakang) → `contract:pull` di Next → suite regresi di staging.

## Sinkron dari template

"Use this template" hanya menyalin sekali; perbaikan template tidak mengalir otomatis ke proyek.

1. Catat versi template di README proyek: `TEMPLATE_VERSION=vX.Y.Z` (tag rilis release-please).
2. Mengambil versi baru:
   ```bash
   git remote add template https://github.com/<owner>/nest-boilerplate.git   # sekali
   git fetch template --tags
   git merge vX.Y.Z --allow-unrelated-histories   # --allow-unrelated-histories hanya pertama kali
   ```
3. Baca `CHANGELOG.md` template di antara dua versi (breaking change ditandai `!`), selesaikan konflik, jalankan Definition of Done, perbarui `TEMPLATE_VERSION`.
4. Lakukan untuk ketiga repo pada versi yang saling cocok (lihat kontrak), lalu jalankan suite regresi.
