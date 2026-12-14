# Sistem Reservasi Hotel Mini (Modul 5: Docker & Multi-Container Orchestration)

Aplikasi web **Sistem Reservasi Hotel Mini** berbasis 3 layanan terpisah (*multi-tier*) menggunakan **Nginx**, **Node.js (Express)**, dan **MariaDB** dengan konfigurasi keamanan siap produksi.

## Arsitektur Layanan

1. **Web / Frontend (`frontend`, Nginx `1.27-alpine`)**
   - Menyajikan aset statis (`index.html`, `styles.css`, `app.js`) dan bertindak sebagai *reverse proxy* ke `/api/`.
   - Berjalan sebagai user non-root (`nginx`) dengan root filesystem *read-only*, `server_tokens off`, dan header keamanan (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`).
2. **Backend API (`backend`, multi-stage build `node:20-alpine` -> `alpine:3.20` + `nodejs`)**
   - API REST untuk pengecekan kesehatan (`/api/health`), ketersediaan kamar (`/api/rooms`), dan pengelolaan reservasi (`/api/reservations`).
   - Dilengkapi `helmet`, pembatasan laju permintaan (`express-rate-limit`), validasi ketat dengan `zod`, kueri SQL berparameter (`mysql2/promise`), pencegahan *double-booking* berbasis transaksi (`SELECT ... FOR UPDATE`), serta kalkulasi tarif di sisi server.
   - Berjalan sebagai user non-root (`node`) dengan *read-only* root filesystem dan `cap_drop: ALL`.
3. **Database (`db`, MariaDB `11.4`)**
   - Menggunakan *named volume* `hotel_mariadb_data` untuk persistensi data.
   - Terisolasi di jaringan internal `backend_net` (`internal: true`) tanpa port yang diekspos ke host publik.
   - Dilengkapi `healthcheck` (`healthcheck.sh --connect --innodb_initialized`) sebelum layanan `backend` dijalankan (`depends_on: condition: service_healthy`).

## Menjalankan Aplikasi

1. Salin berkas konfigurasi environment dan isi kata sandi yang kuat:

```bash
cp .env.example .env
```

2. Build dan jalankan seluruh kontainer di WSL/Linux:

```bash
docker compose up -d --build
```

3. Cek status dan ukuran image:

```bash
docker compose ps
docker images | grep reservation-
```

4. Akses aplikasi web di `http://localhost:8080`.

## Endpoint API

- `GET /api/health` : Memeriksa status koneksi API dan MariaDB.
- `GET /api/rooms?checkIn=YYYY-MM-DD&checkOut=YYYY-MM-DD` : Daftar kamar dan status ketersediaan pada rentang tanggal.
- `GET /api/reservations?status=all|confirmed|cancelled&q=...` : Daftar reservasi (email dan nomor telepon dimasking).
- `POST /api/reservations` : Membuat reservasi baru.
- `PATCH /api/reservations/:id/cancel` : Membatalkan reservasi yang aktif.

## Uji Persistensi & Isolasi (Modul 5)

1. Input data reservasi via API atau formulir web:

```bash
curl -X POST http://localhost:8080/api/reservations \
  -H "Content-Type: application/json" \
  -d '{
    "roomId": 2,
    "guestName": "Andi Pratama",
    "guestEmail": "andi@example.id",
    "guestPhone": "081298765432",
    "guests": 2,
    "checkIn": "2026-12-25",
    "checkOut": "2026-12-27"
  }'
```

2. Hapus kontainer tanpa menghapus volume:

```bash
docker compose down
```

3. Jalankan ulang lalu verifikasi data tetap utuh:

```bash
docker compose up -d
curl http://localhost:8080/api/reservations
```
