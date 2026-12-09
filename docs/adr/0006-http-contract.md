# 0006. Kontrak HTTP: envelope, versioning `/v1`, error code

- **Status:** Diterima
- **Tanggal:** 2026-12-09

## Keputusan

- **Envelope** sama dengan next-boilerplate `src/lib/api-response.ts`:
  - sukses: `{ success: true, data, meta? }` — `meta` untuk pagination (`page, limit, total, totalPages` atau `limit, nextCursor`).
  - gagal: `{ success: false, error: { code, message, details?, requestId } }`.
  - Controller mengembalikan data biasa (atau `Paginated` / `CursorPage`); envelope dibuat oleh `EnvelopeInterceptor` dan `AllExceptionsFilter`.
- **Versioning URI**: semua route `/v1/...`. Pengecualian (`VERSION_NEUTRAL`, tanpa envelope): `/health/*`, `/.well-known/jwks.json`, `/metrics`.
- **Error code** berupa string stabil (`VALIDATION_FAILED`, `AUTH_INVALID_CREDENTIALS`, ...) di `src/shared/errors/error-codes.ts`. Pesan berbahasa Inggris dan boleh berubah; klien (termasuk terjemahan Bahasa Indonesia di Next) bergantung pada `code`.
- **Validasi**: 422 `VALIDATION_FAILED` dengan `details: [{ path, message }]`.
- **Request id**: header `X-Request-Id` dipakai ulang bila valid (mis. diteruskan oleh BFF), dikembalikan di header response dan `error.requestId`, dan muncul di setiap baris log.

## Konsekuensi

- BFF Next harus membuka envelope (`data`) dari response backend.
- Breaking change pada API dibuat di versi baru (`/v2`) — controller lama tetap hidup selama masa transisi.
