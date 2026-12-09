# 0002. Hexagonal + CQRS per module

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Konteks

Logika bisnis harus bisa diuji tanpa database/HTTP dan bertahan ketika framework, ORM, atau cara deploy berganti.

## Keputusan

Setiap module punya empat lapisan:

| Lapisan          | Isi                                                    | Boleh bergantung pada                 |
| ---------------- | ------------------------------------------------------ | ------------------------------------- |
| `domain`         | Entity/aggregate, value, domain event, port repository | `src/shared` saja (tanpa Nest/Prisma) |
| `application`    | Command/query + handler (`@nestjs/cqrs`), port lain    | `domain`, `src/shared`, `src/core`    |
| `infrastructure` | Adapter: repository Prisma + mapper, klien eksternal   | semua lapisan di module sendiri       |
| `presentation`   | Controller + schema Zod request/response               | `application` (lewat bus), `src/core` |

- Controller hanya memanggil `CommandBus.execute()` / `QueryBus.execute()`.
- Satu use case = satu command/query + satu handler.
- Entity tidak tahu Prisma; repository memetakan row ↔ entity lewat mapper.
- Aturan impor ini dicek oleh dependency-cruiser.

## Alternatif yang ditolak

- **Controller → Service → Prisma langsung** — paling sedikit file, tetapi logika bisnis menempel ke ORM dan sulit di-unit test.
- **Application service per module** (satu class banyak method) — lebih sedikit file, tetapi class cepat membengkak.

## Konsekuensi

- Positif: handler dan entity bisa di-unit test dengan fake repository in-memory; batas jelas bagi tim.
- Negatif: banyak file per fitur (±15–20 untuk CRUD); "go to definition" dari controller tidak langsung ke handler. Generator `npm run g:module` (F5) mengurangi biaya ini.
