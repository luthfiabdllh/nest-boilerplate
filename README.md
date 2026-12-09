# nest-boilerplate

Template backend **NestJS 12** berarsitektur _modular monolith_ (Hexagonal + CQRS per module), pasangan dari [`next-boilerplate`](../next-boilerplate).

> 🚧 Template ini dibangun bertahap. Selesai: **F1 — Fondasi**, **F2 — Eventing + Users**, **F3 — Auth inti**, **F4 — 2FA + login Google**. Berikutnya: F5 observability/Docker/CI, F6 integrasi Next.

## Stack

| Area       | Pilihan                                                                  |
| ---------- | ------------------------------------------------------------------------ |
| Runtime    | Node 24, ESM, TypeScript 6 (strict)                                      |
| Framework  | NestJS 12 + Fastify, `@nestjs/cqrs`                                      |
| Database   | PostgreSQL 18 + Prisma 7 (schema per module), `nestjs-cls` transactional |
| Validasi   | Zod v4 via `@Body({ schema })` — OpenAPI 3.1 otomatis di `/docs`         |
| Logging    | pino (`nestjs-pino`), request id di setiap log & response                |
| Keamanan   | helmet, CORS, rate limiting (`@nestjs/throttler`)                        |
| Test       | Vitest (unit, integration, e2e)                                          |
| Arsitektur | dependency-cruiser (`npm run arch:check`)                                |

## Module

| Module          | Isi                                                                     | Schema DB |
| --------------- | ----------------------------------------------------------------------- | --------- |
| `users`         | Profil user, role, status, undangan — **module referensi** untuk ditiru | `users`   |
| `audit`         | Audit trail dari event domain (`GET /v1/audit-logs`)                    | `audit`   |
| `notifications` | Email (React Email) yang dipicu event                                   | —         |

Event antar module lewat _transactional outbox_ (`@nestjs/outbox`, schema `nest_outbox`): event disimpan dalam transaksi yang sama dengan data, lalu dikirim ke consumer setelah commit.

## Endpoint

Semua route butuh `Authorization: Bearer <token>` kecuali yang ditandai publik. Dokumentasi lengkap di `/docs`.

| Method & path                           | Permission     |
| --------------------------------------- | -------------- |
| `GET /v1/users` (search, filter, sort)  | `users:read`   |
| `GET /v1/users/:id`                     | `users:read`   |
| `POST /v1/users`                        | `users:create` |
| `PATCH /v1/users/:id` (wajib `version`) | `users:update` |
| `DELETE /v1/users/:id` (soft delete)    | `users:delete` |
| `POST /v1/users/invitations`            | `users:invite` |
| `GET /v1/users/invitations`             | `users:invite` |
| `DELETE /v1/users/invitations/:id`      | `users:invite` |
| `GET /v1/audit-logs` (cursor)           | `audit:read`   |
| `GET /health/live`, `GET /health/ready` | publik         |

## Auth

- **Access token**: JWT RS256 (default 15 menit) berisi `userId`, `email`, `role`, `name`, `sid`. Setiap request mengecek session di database, jadi logout, ganti password, atau user dinonaktifkan langsung berlaku.
- **Refresh token**: token acak sekali pakai (disimpan sebagai hash). Setiap refresh menghasilkan pasangan baru. Token lama yang dipakai lagi dalam `REFRESH_REUSE_GRACE_SECONDS` (default 30 detik) masih diterima — untuk tab paralel. Setelah itu dianggap dicuri: seluruh session dicabut.
- **Lockout**: `LOGIN_MAX_ATTEMPTS` kali salah password berturut-turut → akun terkunci `LOGIN_LOCKOUT_MINUTES` menit (423). Reset password membuka kunci.
- **Registrasi**: `REGISTRATION_MODE=open | invite | closed`. User yang dibuat admin menerima email untuk membuat password.
- **Verifikasi email**: wajib bila `EMAIL_VERIFICATION_REQUIRED=true` (default).
- **2FA (TOTP)**: opsional per user, wajib untuk role di `MFA_REQUIRED_ROLES` (setup dipaksa saat login). `POST /auth/login` mengembalikan `status`: `authenticated`, `mfa_required` (kirim kode ke `/auth/mfa/verify` dengan `mfaToken`), atau `mfa_setup_required`. Ada 10 recovery code, opsi "ingat perangkat" (`MFA_TRUSTED_DEVICE_DAYS`), dan admin bisa me-reset 2FA user lain.
- **Login Google**: isi `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. Next.js menjalankan redirect (PKCE) lalu mengirim `code` ke `POST /v1/auth/oauth/google`. Akun dengan email terverifikasi yang sama otomatis ditautkan; akun baru mengikuti `REGISTRATION_MODE`.
- Next.js memverifikasi token lewat `JWT_JWKS_URL=http://localhost:4000/.well-known/jwks.json` dengan `JWT_ISSUER` / `JWT_AUDIENCE` yang sama.

### Rotasi kunci JWT

1. `npm run keys:generate -- 2027-01` → kunci baru.
2. Pindahkan kunci publik lama ke `JWT_PREVIOUS_PUBLIC_KEYS` (`[{"kid":"<kid lama>","publicKey":"<base64 PEM>"}]`), isi `JWT_KID` / `JWT_PRIVATE_KEY` baru, deploy.
3. Setelah `ACCESS_TOKEN_TTL` berlalu, hapus entri lama dari `JWT_PREVIOUS_PUBLIC_KEYS`.

Tidak ada user yang ter-logout: token lama tetap valid sampai kedaluwarsa, token baru memakai kunci baru.

Alasan di balik setiap pilihan ada di [`docs/adr/`](docs/adr/README.md).

## Menjalankan secara lokal

Prasyarat: Node 24 (`nvm use`), Docker.

```bash
nvm use
npm install
cp .env.example .env
docker compose up -d          # postgres, postgres-test, mailpit
npm run db:deploy             # terapkan migration
npm run keys:generate         # salin JWT_KID + JWT_PRIVATE_KEY ke .env (opsional di dev)
npm run db:seed               # admin pertama dari SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
npm run start:dev             # http://localhost:4000
```

| URL                                | Isi                                  |
| ---------------------------------- | ------------------------------------ |
| http://localhost:4000/docs         | Swagger UI (mati di production)      |
| http://localhost:4000/docs-json    | Dokumen OpenAPI 3.1                  |
| http://localhost:4000/health/live  | Liveness probe                       |
| http://localhost:4000/health/ready | Readiness probe (cek database)       |
| http://localhost:8025              | Mailpit (email yang terkirim di dev) |

## Script

| Perintah             | Fungsi                                                        |
| -------------------- | ------------------------------------------------------------- |
| `npm run start:dev`  | Jalankan dengan watch mode                                    |
| `npm run build`      | Build ke `dist/`                                              |
| `npm run typecheck`  | Cek tipe TypeScript                                           |
| `npm run lint`       | ESLint                                                        |
| `npm run format`     | Prettier                                                      |
| `npm run arch:check` | Cek aturan arsitektur (batas layer & module)                  |
| `npm test`           | Unit test                                                     |
| `npm run test:int`   | Integration test (butuh `docker compose up -d postgres-test`) |
| `npm run test:e2e`   | E2E test (butuh `docker compose up -d postgres-test`)         |
| `npm run db:migrate` | Buat & jalankan migration (development)                       |
| `npm run db:deploy`  | Jalankan migration yang belum diterapkan                      |
| `npm run db:studio`  | Prisma Studio                                                 |

## Struktur

```
src/
  main.ts, app.factory.ts, app.module.ts
  core/      infrastruktur global (config, database, context, http, logger, security, health)
  shared/    kernel: base class domain, error code, pagination, rbac, kontrak antar module
  modules/   bounded context — satu folder per module, masing-masing domain/application/infrastructure/presentation
prisma/      schema.prisma (satu schema PostgreSQL per module) + migrations
test/        e2e test + setup
docs/adr/    catatan keputusan arsitektur
```

Konvensi lengkap (dipakai juga oleh AI assistant) ada di [`CLAUDE.md`](CLAUDE.md).

## Commit

Pesan commit mengikuti [Conventional Commits](https://www.conventionalcommits.org/) dan dicek oleh commitlint, contoh: `feat(users): tambah endpoint undangan`.
