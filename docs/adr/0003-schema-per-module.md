# 0003. Schema PostgreSQL per module, tanpa FK lintas module

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Konteks

Bagian tersulit saat memecah monolith biasanya database: tabel yang saling join dan foreign key lintas fitur.

## Keputusan

- Prisma `multiSchema`: setiap model memakai `@@schema("<module>")` dan `@@map("<nama_tabel>")`. Schema awal: `users`, `auth`, `audit`; outbox dikelola `@nestjs/outbox` di schema `nest_outbox`.
- **Tidak ada `@relation` / foreign key lintas schema.** Module lain dirujuk dengan ID saja.
- Repository sebuah module hanya menyentuh model di schema miliknya.
- Konsistensi lintas module dijaga lewat command sinkron (untuk hal kritis keamanan) atau event outbox (untuk efek samping).

## Konsekuensi

- Positif: memindahkan satu module ke database lain cukup memindahkan satu schema.
- Negatif: database tidak menjamin integritas referensial lintas module — data "yatim" mungkin terjadi dan harus ditangani di event handler; laporan yang butuh join lintas module harus dirakit di aplikasi (atau lewat read model khusus).
- Prisma schema tidak bisa memeriksa aturan "repository hanya menyentuh schema sendiri"; ini dijaga lewat review dan konvensi di `CLAUDE.md`.
