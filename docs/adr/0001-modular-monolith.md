# 0001. Modular monolith yang siap dipecah

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Konteks

Template ini dipakai untuk project yang belum tentu besar (dashboard internal sampai SaaS publik). Microservices sejak awal menambah biaya besar: message broker, API gateway, tracing terdistribusi, CI/deploy per service, dan eventual consistency di mana-mana. Di sisi lain, monolith tanpa batas yang jelas sulit dipecah ketika suatu bagian butuh di-scale atau dipegang tim lain.

## Keputusan

Satu aplikasi Nest, satu deployable, satu database — tetapi setiap module di `src/modules/*` diperlakukan seperti calon service:

- Module **tidak boleh saling import**. Komunikasi hanya lewat `CommandBus` / `QueryBus` (sinkron) dan event outbox (asinkron), dengan kontrak berupa data biasa di `src/shared/contracts/<module>/`.
- Setiap module punya **schema PostgreSQL sendiri** (lihat [0003](0003-schema-per-module.md)).
- Batas ini dijaga otomatis oleh dependency-cruiser (`npm run arch:check`, jalan di CI).

## Alternatif yang ditolak

- **Microservices sejak awal** — biaya operasional dan kompleksitas tidak sebanding untuk mayoritas project.
- **Monolith berlapis biasa** (`controllers/`, `services/`) — cepat di awal, tetapi tidak ada batas antar fitur sehingga coupling tumbuh diam-diam.
- **Nest monorepo (`apps/` + `libs/`)** — berguna saat sudah ada banyak deployable; untuk satu app menambah kompleksitas build tanpa manfaat.

## Konsekuensi

- Positif: satu proses untuk di-deploy dan di-debug; module bisa diekstrak tanpa menulis ulang domain/use case.
- Negatif: butuh disiplin (dan aturan CI) agar batas tidak dilanggar; query lintas module harus dirakit di aplikasi.
- Cara mengekstrak module menjadi service:
  1. Pindahkan `src/modules/<x>` dan schema `<x>` ke repo/DB baru.
  2. Di monolith, ganti handler bus untuk kontrak `<x>` dengan client HTTP/gRPC.
  3. Ubah transport outbox untuk topik `<x>.*` ke broker (RabbitMQ/Kafka/NATS).
