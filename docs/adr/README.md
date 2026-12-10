# Architecture Decision Records (ADR)

Catatan keputusan arsitektur template ini: **apa** yang diputuskan, **kenapa**, dan **konsekuensinya**. Baca ini sebelum mengubah fondasi project.

| #                                    | Keputusan                                                         | Status   |
| ------------------------------------ | ----------------------------------------------------------------- | -------- |
| [0001](0001-modular-monolith.md)     | Modular monolith yang siap dipecah                                | Diterima |
| [0002](0002-hexagonal-cqrs.md)       | Hexagonal + CQRS per module                                       | Diterima |
| [0003](0003-schema-per-module.md)    | Schema PostgreSQL per module, tanpa FK lintas module              | Diterima |
| [0004](0004-transactional-outbox.md) | Transactional outbox dengan `@nestjs/outbox`                      | Diterima |
| [0005](0005-custom-auth.md)          | Auth ditulis sendiri (bukan `@nestjs/authentication`)             | Diterima |
| [0006](0006-http-contract.md)        | Kontrak HTTP: envelope, versioning `/v1`, error code              | Diterima |
| [0007](0007-runtime-stack.md)        | Runtime: Nest 12 ESM, Fastify, Node 24, Vitest                    | Diterima |
| [0008](0008-data-patterns.md)        | Pola data: UUID v7, soft delete, audit fields, optimistic locking | Diterima |
| [0009](0009-two-factor-and-oauth.md) | 2FA (TOTP) dan login Google                                       | Diterima |
| [0010](0010-retention-purge.md)      | Retensi: purge user terhapus & pemangkasan audit log              | Diterima |

## Menambah ADR baru

1. Salin [`0000-template.md`](0000-template.md) menjadi `NNNN-judul-singkat.md` (nomor berikutnya).
2. Isi konteks, keputusan, alternatif yang ditolak, dan konsekuensi.
3. Tambahkan baris di tabel di atas.
4. ADR tidak diedit setelah diterima. Kalau keputusan berubah, buat ADR baru dengan status "Menggantikan NNNN" dan ubah status ADR lama menjadi "Digantikan oleh NNNN".
