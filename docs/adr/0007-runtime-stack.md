# 0007. Runtime: Nest 12 ESM, Fastify, Node 24, Vitest

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Konteks

NestJS 12 mengirim semua paketnya sebagai ESM. Jest hanya bisa memuat paket ESM-only mulai Node 24.9; project ESM baru Nest 12 memakai Vitest secara default.

## Keputusan

- **Node 24 LTS** (`.nvmrc`, `engines`), **ESM** (`"type": "module"`, import relatif berakhiran `.js`, `import.meta.dirname`).
- **Fastify** sebagai HTTP adapter (`@nestjs/platform-fastify`), `trustProxy` lewat `TRUST_PROXY`.
- **Vitest** (sama dengan next-boilerplate) untuk unit (`*.spec.ts`), integration (`*.int-spec.ts`) dan e2e (`test/*.e2e-spec.ts`, Fastify `inject`).
- **TypeScript 6**, `strict`, path alias `@core/*`, `@shared/*`, `@modules/*`, `@generated/*` (di-rewrite ke path relatif oleh `nest build`).
- Fitur resmi Nest 12 dipakai bila ada: `StandardSchemaValidationPipe` + `@Body({ schema })` dengan Zod (Swagger otomatis), `@nestjs/config` dengan validasi Zod, `@nestjs/outbox`, `@nestjs/mail`.
- **Prisma 7.10** (stabil) dengan `prisma.config.ts`, driver adapter `@prisma/adapter-pg`, client ESM di `src/generated/prisma`.

## Konsekuensi

- Developer wajib Node ≥ 24.9 (`nvm use`).
- `.env` dimuat oleh `src/load-env.ts` (diimpor paling awal di `main.ts`) karena ConfigModule memvalidasi env saat diimpor.
- ESLint (bukan Oxlint default Nest 12) dipertahankan agar konsisten dengan next-boilerplate.
