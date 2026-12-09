# nest-boilerplate

Template backend **NestJS 12** berarsitektur _modular monolith_ (Hexagonal + CQRS per module), pasangan dari [`next-boilerplate`](../next-boilerplate).

> 🚧 Template ini dibangun bertahap. Status saat ini: **F1 — Fondasi** (tooling, core, shared kernel, Prisma, aturan arsitektur). Module `users`, `auth`, outbox, email, observability, Docker production dan CI menyusul di fase berikutnya.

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

Alasan di balik setiap pilihan ada di [`docs/adr/`](docs/adr/README.md).

## Menjalankan secara lokal

Prasyarat: Node 24 (`nvm use`), Docker.

```bash
nvm use
npm install
cp .env.example .env
docker compose up -d          # postgres, postgres-test, mailpit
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
