# 0004. Transactional outbox dengan `@nestjs/outbox`

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Konteks

Setelah data disimpan, sering ada efek samping (kirim email, tulis audit log, beri tahu module lain). Mengirimnya langsung setelah commit berisiko hilang bila proses mati; mengirimnya di dalam transaksi berisiko terkirim padahal transaksi gagal (_dual write_).

## Keputusan

- Event domain ditulis ke outbox **di transaksi yang sama** dengan perubahan data (`outbox.add(tx, ...)`, dengan `tx` dari `TransactionHost` nestjs-cls).
- Relay `@nestjs/outbox` berjalan **di dalam proses API** (polling, lease + `SKIP LOCKED`, retry dengan backoff, dead letter). Bisa dimatikan per instance dengan `OUTBOX_RELAY=off`.
- Consumer memakai `@OnOutboxMessage(topic, { consumer })` dengan inbox per consumer untuk idempotensi.
- Template menambahkan: job pembersih (inbox & pesan lama), dan metrik pending/dead di `/health/ready`.

## Alternatif yang ditolak

- **Outbox buatan sendiri** — kontrol penuh dan integrasi langsung ke `EventBus` CQRS, tetapi lebih banyak kode yang harus dirawat dan diuji.
- **Redis/BullMQ** — tidak bisa ikut commit dengan data di PostgreSQL dan menambah infrastruktur.

## Konsekuensi

- Positif: event tidak hilang dan tidak terkirim untuk transaksi yang gagal; aman untuk banyak instance.
- Negatif: pengiriman **at-least-once** — handler wajib idempoten; ada jeda sebesar interval polling; urutan hanya dijamin per key.
- Aksi yang kritis keamanan (mis. mencabut session) **tidak** menunggu outbox: dijalankan sinkron lewat `CommandBus`, outbox hanya jaring pengaman.
