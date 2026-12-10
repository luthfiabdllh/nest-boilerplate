# nest-boilerplate

Template backend **NestJS 12** berarsitektur _modular monolith_ (Hexagonal + CQRS per module), pasangan dari [`next-boilerplate`](../next-boilerplate). Siap dipakai lewat tombol **"Use this template"** di GitHub.

> Status: fase F1–F5 selesai (fondasi, eventing + users, auth, 2FA + Google, operasional). F6 — integrasi penuh dengan next-boilerplate — menyusul.

> Menjalankan bersama next-boilerplate & Playwright-Boilerplate (konfigurasi lintas repo, staging, upgrade, sinkron template): **[docs/orkestrasi.md](docs/orkestrasi.md)**.

## Isi

| Area        | Yang sudah ada                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------ |
| Arsitektur  | Modular monolith, schema PostgreSQL per module, Hexagonal + CQRS, aturan batas dicek dependency-cruiser            |
| Auth        | JWT RS256 + JWKS, refresh token berotasi (deteksi reuse + grace period), lockout, verifikasi email, reset password |
| 2FA & OAuth | TOTP + recovery code, wajib per role, "ingat perangkat", reset oleh admin; login Google (PKCE)                     |
| Users       | CRUD + search/filter/sort, undangan, soft delete, optimistic locking (`version`)                                   |
| Event       | Transactional outbox (`@nestjs/outbox`), consumer idempoten, audit trail                                           |
| Email       | `@nestjs/mail` + template React Email; Mailpit di development                                                      |
| HTTP        | Fastify, versioning `/v1`, envelope `{ success, data, error, meta }`, validasi Zod, OpenAPI 3.1                    |
| Operasional | OpenTelemetry, Prometheus (port internal), Sentry, health live/ready, Docker + service migrate                     |
| Kualitas    | Vitest (unit, integration, e2e), ESLint, Prettier, commitlint, CI GitHub Actions, release-please → GHCR            |
| DX          | Generator module (`npm run g:module`), seed admin, `openapi:export`, konvensi di `CLAUDE.md`                       |

Alasan di balik setiap pilihan: [`docs/adr/`](docs/adr/README.md).

## Mulai cepat

Prasyarat: Node 24 (`nvm use`), Docker.

```bash
nvm use
npm install
cp .env.example .env
docker compose up -d          # postgres, postgres-test, mailpit
npm run db:deploy             # terapkan migration
npm run db:seed               # admin pertama: SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
npm run start:dev             # http://localhost:4000
```

| URL                                         | Isi                                        |
| ------------------------------------------- | ------------------------------------------ |
| http://localhost:4000/docs                  | Swagger UI (mati di production)            |
| http://localhost:4000/.well-known/jwks.json | Kunci publik JWT (dipakai Next.js)         |
| http://localhost:4000/health/ready          | Readiness (database + outbox)              |
| http://localhost:9464/metrics               | Metrik Prometheus (port internal)          |
| http://localhost:8025                       | Mailpit — semua email yang terkirim di dev |

Di development, kunci JWT dan kunci enkripsi boleh kosong (dibuatkan otomatis, tidak untuk production). Untuk kunci tetap: `npm run keys:generate` lalu salin hasilnya ke `.env`.

### Memakai template ini untuk project baru

1. **Use this template** di GitHub → repo baru.
2. Ganti nama: `name` di `package.json` dan `release-please-config.json`, `APP_NAME` / `OTEL_SERVICE_NAME` di `.env.example`, judul Swagger di `src/core/http/swagger.ts`.
3. `npm install`, lalu ikuti _Mulai cepat_.
4. Matikan yang tidak dipakai (login Google: biarkan `GOOGLE_CLIENT_ID` kosong; 2FA wajib: kosongkan `MFA_REQUIRED_ROLES`; tanpa landing page astro-boilerplate: biarkan `LEADS_API_KEYS` kosong atau hapus `src/modules/leads`).
5. Tambah fitur dengan `npm run g:module` (lihat di bawah).

## Script

| Perintah                                              | Fungsi                                                         |
| ----------------------------------------------------- | -------------------------------------------------------------- |
| `npm run start:dev`                                   | Jalankan dengan watch mode                                     |
| `npm run build` / `start:prod`                        | Build ke `dist/` / jalankan build (dengan tracing)             |
| `npm run typecheck`, `lint`, `format`, `format:check` | Kualitas kode                                                  |
| `npm run arch:check`                                  | Aturan arsitektur (batas layer & module)                       |
| `npm test` / `test:cov`                               | Unit test (/ dengan coverage)                                  |
| `npm run test:int`, `test:e2e`                        | Integration / E2E (butuh `docker compose up -d postgres-test`) |
| `npm run db:migrate`                                  | Buat & terapkan migration (development)                        |
| `npm run db:deploy`                                   | Terapkan migration yang belum ada                              |
| `npm run db:seed`                                     | Buat admin pertama (idempoten)                                 |
| `npm run db:studio`                                   | Prisma Studio                                                  |
| `npm run keys:generate`                               | Kunci JWT (RS256) + kunci enkripsi                             |
| `npm run g:module`                                    | Generator module baru                                          |
| `npm run openapi:export`                              | Tulis `openapi.json` (untuk generate tipe di Next.js)          |

## Struktur

```
src/
  main.ts, instrumentation.ts, app.factory.ts, app.module.ts
  core/      infrastruktur global: config, database, context, http, logger, security,
             outbox, mail, observability, health
  shared/    kernel: base class domain, error code, pagination, rbac,
             contracts/<module> (API publik tiap module: command, query, event)
  modules/   users · auth · audit · notifications · leads — masing-masing:
             domain/ application/ infrastructure/ presentation/ <name>.module.ts
  scripts/   seed, openapi-export
prisma/      schema.prisma (satu schema PostgreSQL per module) + migrations
generators/  template generator module (plop)
test/        e2e + helper (createTestApp, flushOutbox, mailbox, akun test)
docs/adr/    catatan keputusan arsitektur
```

Aturan lengkap (dipakai juga oleh AI assistant): [`CLAUDE.md`](CLAUDE.md).

## Menambah fitur: generator module

```bash
npm run g:module -- product products      # singular, plural
npm run db:migrate                         # migration untuk schema/tabel baru
```

Hasilnya module `src/modules/products` lengkap: aggregate, command/query CQRS, repository Prisma (soft delete + `version`), read model, controller dengan RBAC (`products:read|create|update|delete`), event outbox, dan unit test — sudah terdaftar di `AppModule`, `rbac.ts`, `schema.prisma`, dan daftar error code. Salin permission baru ke `src/lib/rbac.ts` di next-boilerplate.

## API

Semua route berprefiks `/v1` dan butuh `Authorization: Bearer <access token>` kecuali yang publik. Response selalu `{ success, data?, error?: { code, message, details?, requestId }, meta? }`; klien membaca `error.code` (daftar lengkap: `src/shared/errors/error-codes.ts`).

| Method & path                                                                                                      | Akses                          |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| `POST /v1/auth/login`, `/auth/register`, `/auth/refresh`                                                           | publik                         |
| `POST /v1/auth/forgot-password`, `/reset-password`, `/verify-email`, `/verify-email/resend`, `/invitations/accept` | publik                         |
| `POST /v1/auth/mfa/verify`, `/mfa/enroll/start`, `/mfa/enroll/confirm` (dengan `mfaToken`)                         | publik                         |
| `GET/PATCH /v1/auth/me`, `POST /v1/auth/logout`, `/change-password`                                                | login                          |
| `GET /v1/auth/mfa`, `POST /v1/auth/mfa/setup`, `/enable`, `/disable`, `/recovery-codes`                            | login                          |
| `GET /v1/auth/oauth/providers`, `POST /v1/auth/oauth/:provider`                                                    | publik                         |
| `GET /v1/auth/oauth/accounts`, `DELETE /v1/auth/oauth/accounts/:id`                                                | login                          |
| `GET/POST /v1/users`, `GET/PATCH/DELETE /v1/users/:id`                                                             | `users:*`                      |
| `POST/GET /v1/users/invitations`, `DELETE /v1/users/invitations/:id`                                               | `users:invite`                 |
| `DELETE /v1/users/:id/mfa`                                                                                         | `users:update`                 |
| `POST /v1/leads` (dari server astro-boilerplate)                                                                   | `X-Api-Key` (`LEADS_API_KEYS`) |
| `GET /v1/leads`, `GET/PATCH/DELETE /v1/leads/:id` (triase: `new` → `contacted` → `closed`)                         | `leads:*`                      |
| `GET /v1/audit-logs` (cursor)                                                                                      | `audit:read`                   |
| `GET /.well-known/jwks.json`, `/health/live`, `/health/ready`                                                      | publik, tanpa `/v1`            |

Detail tiap endpoint di `/docs`.

## Auth

- **Access token**: JWT RS256 (default 15 menit) berisi `userId`, `email`, `role`, `name`, `sid`. Setiap request mengecek session di database, jadi logout, ganti password, atau user dinonaktifkan langsung berlaku.
- **Refresh token**: token acak sekali pakai (disimpan sebagai hash). Setiap refresh menghasilkan pasangan baru. Token lama yang dipakai lagi dalam `REFRESH_REUSE_GRACE_SECONDS` (default 30 detik) masih diterima — untuk tab paralel. Setelah itu dianggap dicuri: seluruh session dicabut.
- **Lockout**: `LOGIN_MAX_ATTEMPTS` kali salah password → akun terkunci `LOGIN_LOCKOUT_MINUTES` menit (423). Reset password membuka kunci.
- **Registrasi**: `REGISTRATION_MODE=open | invite | closed`. User yang dibuat admin menerima email untuk membuat password. Verifikasi email wajib bila `EMAIL_VERIFICATION_REQUIRED=true`.
- **2FA**: `POST /auth/login` mengembalikan `status`: `authenticated`, `mfa_required` (kirim kode ke `/auth/mfa/verify` dengan `mfaToken`), atau `mfa_setup_required` (role di `MFA_REQUIRED_ROLES` wajib setup). 10 recovery code, "ingat perangkat" (`MFA_TRUSTED_DEVICE_DAYS`), admin bisa me-reset 2FA user lain.
- **Login Google**: isi `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. Next.js menjalankan redirect (PKCE) lalu mengirim `code` ke `POST /v1/auth/oauth/google`. Akun dengan email terverifikasi yang sama otomatis ditautkan; akun baru mengikuti `REGISTRATION_MODE`.
- Next.js memverifikasi token lewat `JWT_JWKS_URL=http://localhost:4000/.well-known/jwks.json` dengan `JWT_ISSUER` / `JWT_AUDIENCE` yang sama.

### Rotasi kunci

**JWT**: `npm run keys:generate -- 2027-01` → pindahkan kunci publik lama ke `JWT_PREVIOUS_PUBLIC_KEYS` (`[{"kid":"<kid lama>","publicKey":"<base64 PEM>"}]`), isi `JWT_KID` / `JWT_PRIVATE_KEY` baru, deploy. Hapus entri lama setelah `ACCESS_TOKEN_TTL` berlalu. Tidak ada user yang ter-logout.

**Enkripsi (secret 2FA)**: isi `ENCRYPTION_KEY` baru dan pindahkan yang lama ke `ENCRYPTION_PREVIOUS_KEYS`. Data lama tetap terbaca; data baru memakai kunci baru. Jangan hapus kunci lama selama masih ada secret yang memakainya.

## Deploy (Docker)

```bash
cp .env.example .env.production      # isi rahasia asli: keys:generate, SMTP, DATABASE_URL, ...
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Urutan: `postgres` sehat → `migrate` (Prisma + schema outbox, sekali jalan) → `api`.

| Target    | Isi                                                                                     |
| --------- | --------------------------------------------------------------------------------------- |
| `runtime` | API: dependency production saja, user non-root, `HEALTHCHECK`, port 4000 (+9464 metrik) |
| `migrate` | `prisma migrate deploy && nest-outbox migrate` — jalankan sebelum setiap rilis          |

Wajib di production: `JWT_PRIVATE_KEY`, `ENCRYPTION_KEY`, `MAIL_TRANSPORT=smtp` + `SMTP_URL` (STARTTLS wajib kecuali ke localhost; `SMTP_STARTTLS=opportunistic` hanya untuk mail catcher tanpa TLS seperti Mailpit di staging), `DATABASE_URL`, `APP_URL`; aplikasi menolak start bila ada yang kurang. **IP klien:** semua request datang dari BFF (next-boilerplate), yang meneruskan IP browser lewat `X-Forwarded-For`. Set `TRUST_PROXY` ke alamat BFF/jaringan internalnya (mis. `10.0.0.0/8`; lokal `127.0.0.1,::1`) — tanpa itu semua pengguna berbagi satu kuota rate limit dan audit log mencatat IP server Next. Pastikan API tidak bisa diakses langsung dari internet.

**Rate limit** endpoint auth publik per IP per menit: `THROTTLE_AUTH_LIMIT` (login, register, reset, kode 2FA, OAuth; default 10), `THROTTLE_EMAIL_LIMIT` (endpoint yang mengirim email; default 5), `THROTTLE_REFRESH_LIMIT` (default 30) — naikkan hanya di lingkungan E2E (mis. 1000), jangan di production. Batas disimpan di memory: per instance dan hilang saat restart. Untuk banyak instance, pasang storage Redis untuk `@nestjs/throttler` (mis. `@nest-lab/throttler-storage-redis`) atau batasi di reverse proxy / WAF.

## Observability

| Sinyal | Cara mengaktifkan                                                                                                                |
| ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Log    | Selalu: JSON (pino) dengan `requestId` dan `trace_id`; pretty di development                                                     |
| Trace  | `OTEL_EXPORTER_OTLP_ENDPOINT` (OTLP/HTTP). Lokal: `docker compose --profile observability up -d jaeger` → http://localhost:16686 |
| Metrik | `METRICS_PORT` (default 9464, jangan dibuka ke publik): latency HTTP per route, outbox pending/dead letters/lag, runtime Node    |
| Error  | `SENTRY_DSN`                                                                                                                     |
| Health | `/health/live` (proses hidup + `version` dari `APP_VERSION`), `/health/ready` (database + outbox tidak macet)                    |

Tracing dimulai oleh `src/instrumentation.ts`, yang dimuat dengan `node --import` (sudah diatur di `start:prod` dan Docker). Alert yang disarankan: `outbox_dead_letters > 0`, `outbox_lag_seconds > 300`, dan rasio `http_server_errors_total`.

## CI & rilis

- **CI** (`.github/workflows/ci.yml`, setiap PR dan push ke `main`): lint, format, typecheck, `arch:check`, audit dependency, unit + integration + e2e dengan PostgreSQL, build image Docker.
- **Rilis** (`.github/workflows/release.yml`): release-please membuka PR rilis dari Conventional Commits. Merge PR itu → tag `vX.Y.Z`, `CHANGELOG.md`, dan image `ghcr.io/<owner>/<repo>:X.Y.Z` (+ `-migrate`) dipublikasikan ke GitHub Container Registry.
- **Dependabot**: npm mingguan (dikelompokkan), Docker dan GitHub Actions bulanan.
- Pesan commit wajib [Conventional Commits](https://www.conventionalcommits.org/) (dicek commitlint), contoh `feat(users): tambah endpoint undangan`.

## Mengekstrak module menjadi microservice

Module tidak saling import dan setiap module punya schema database sendiri, jadi memecahnya tidak perlu menulis ulang domain:

1. **Pindahkan kode**: `src/modules/<x>`, `src/shared/contracts/<x>`, dan model `@@schema("<x>")` ke service baru (pakai template ini sebagai dasarnya).
2. **Pindahkan data**: dump schema `<x>` ke database service baru.
3. **Ganti panggilan sinkron**: di monolith, buat handler untuk kontrak `<x>` (mis. `GetUserByIdQuery`) yang memanggil service baru lewat HTTP/gRPC — pemanggil tidak berubah karena tetap memakai `QueryBus`/`CommandBus`.
4. **Ganti event**: tambahkan transport broker (RabbitMQ/Kafka/NATS) di `OutboxModule` dan arahkan topik `<x>.*` ke sana; consumer di service baru membaca dari broker.
5. **Auth**: service baru cukup memverifikasi access token lewat JWKS (`/.well-known/jwks.json`) — tidak perlu berbagi rahasia.
