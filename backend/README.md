# RentACar — Backend (Laravel API)

REST API `/api/v1` untuk website pelanggan, admin panel, dan (v1.1) perangkat GPS.

## Stack

- PHP ≥ 8.3 (CI: 8.4), Laravel 13
- Laravel Sanctum 4 (SPA, cookie) — guard pelanggan dan admin ditambahkan di story autentikasi
- PostgreSQL ≥ 16 (lokal & CI: 18)
- Driver sesi, cache, dan antrean dari env: `database` (lokal & CI), `redis` opsional lewat `predis`
- Pest 4, Laravel Pint, Larastan (PHPStan level 6), Scramble (OpenAPI di `/docs/api`, hanya `local`)

## Struktur utama

```
app/
├── Http/Controllers/Api/V1/   Controller API berversi
├── Support/                   Infrastruktur (mis. Health/HealthChecker)
└── Providers/                 Termasuk proses `composer dev`
bootstrap/app.php              Routing, middleware (statefulApi, trustProxies), render JSON untuk /api/*
database/                      migrations, seeders, factories
routes/api.php                 /api/v1/...
tests/                         Pest (Feature, Unit)
```

## Menjalankan

```bash
composer install
cp .env.example .env        # isi DB_PASSWORD
php artisan key:generate
php artisan migrate
composer dev                # server 127.0.0.1:8000 + queue:listen + schedule:work
```

Frontend (`../frontend`, `npm run dev`) meneruskan `/api`, `/sanctum`, `/docs`, `/storage` ke server ini.

## Perintah

| Tujuan | Perintah |
|---|---|
| Tes | `php artisan test` |
| Format | `./vendor/bin/pint` (cek: `composer lint`) |
| Analisis statis | `composer analyse` |
| Migrasi | `php artisan migrate` |
| Dokumentasi API | `http://localhost:3000/docs/api` (lokal) |

> Tes hanya berjalan pada PostgreSQL dengan database berakhiran `_test` (`rentacar_test`). Perintah yang menghapus data (`migrate:fresh`, `db:wipe`, dll.) tidak dijalankan tanpa memastikan environment dan database tujuan.

## Format respons

Semua respons `/api/*` dibangun lewat `App\Support\ApiResponse`:

```json
{ "code": 200, "success": true, "message": "...", "data": {}, "errors": null, "meta": null }
```

- `code` = status HTTP. Gagal → `success: false`, `data: null`, `errors` = daftar `{ field, code, message, details? }`.
- Koleksi → `data` berisi daftar, `meta` = `{ page, per_page, total, total_pages }`.
- Semua exception di `/api/*` dirender oleh `App\Exceptions\ApiExceptionRenderer` dengan pesan aman berbahasa Indonesia (tanpa stack trace/SQL/path). `meta.debug` hanya muncul untuk error server saat `APP_DEBUG=true`.
- Kode error umum: `malformed_json` 400 · `unauthenticated` 401 · `forbidden` 403 · `not_found` 404 · `method_not_allowed` 405 · `conflict` 409 · `payload_too_large` 413 · `unsupported_media_type` 415 · `csrf_token_mismatch` 419 · validasi 422 (`required`, `invalid_format`, `too_short`, `too_long`, `out_of_range`, `not_unique`, `invalid_file_type`, `file_too_large`, `mismatch`, `invalid`, `unknown_filter`) · `rate_limited` 429 · `internal_error` 500 · `service_unavailable` 503.
- Exception domain bisa mengimplementasikan `App\Exceptions\ApiRenderable` untuk status/kode/details sendiri.

Contoh: `GET /api/v1/health` → 200 jika database dan cache sehat, 503 jika salah satunya gagal.

## Pelacakan, rate limit, dan penjaga permintaan

- **`X-Request-Id`** di setiap respons (UUID dari klien dipakai ulang, jika tidak valid dibuat baru) dan di konteks setiap log. Nilai sensitif (`password*`, `token`, `*_token`, `authorization`, `cookie`, nomor SIM) disamarkan `[REDACTED]` di log.
- **Rate limiter bernama** (pasang dengan `throttle:<nama>`): `public` 60/menit/IP · `auth` 5/menit/IP+email · `customer` 120/menit · `admin` 300/menit · `booking-create` dan `payment-upload` 10/jam · `telemetry` 60/menit/perangkat. Header `X-RateLimit-*`, dan `Retry-After` saat 429.
- **Penjaga `/api/*`:** body non-multipart > 256 KB → 413 (`limit_body:<bytes>` untuk batas lain), tipe konten selain JSON/multipart/form → 415, JSON rusak → 400, `Cache-Control: no-store` kecuali route memilih cache.

## Daftar (paginasi, sortir, cari, filter)

```php
$spec = new QuerySpec(
    audience: QuerySpec::AUDIENCE_PUBLIC,           // per_page 12/24/48 (admin: 10/25/50/100)
    sorts: ['name' => 'name', 'price' => 'daily_price'],
    defaultSort: 'name',                             // sort tidak dikenal → default
    searchColumns: ['name'],                         // q: 2–100 karakter, ILIKE dengan wildcard di-escape
    filters: ['status' => 'status'],                 // filter[...] tidak dikenal → 422 unknown_filter
);

$page = CollectionQuery::fromRequest($request, $spec)->paginate(Car::query());

return ApiResponse::paginated($page);
```

## Skema database

Tabel v1.0 (migrasi di `database/migrations`): `branches`, `brands`, `categories`, `admins`, `customers`, `cars`, `car_photos`, `car_models_3d`, `car_conditions` (+ foto), `car_inspections`, `bookings`, `booking_status_histories`, `payments`, `idempotency_keys`, `settings`, `audit_logs`, `events`, `testimonials`.

Aturan yang dijaga **database**, bukan hanya kode:

- **Tidak ada pemesanan ganda:** exclusion constraint `bookings_no_overlap` (ekstensi `btree_gist`) menolak rentang `[pickup_at, blocked_until)` yang tumpang tindih untuk mobil yang sama selama statusnya menahan jadwal (`pending_payment`, `pending_verification`, `confirmed`, `ongoing`) → SQLSTATE `23P01` → API 409.
- **Keunikan:** plat nomor unik di antara mobil yang belum dihapus; email pelanggan/admin dan nama merek/kategori unik tanpa peka huruf besar/kecil; satu pembayaran `pending` per pemesanan.
- **CHECK:** daftar nilai enum (dibuat dari enum PHP di `app/Enums`), rentang harga/tahun/kursi, Staf wajib punya cabang dan Super Admin tidak, total pemesanan = hari × harga + deposit.

Uang disimpan `bigint` Rupiah, waktu `timestamptz` (UTC).

## Autentikasi pelanggan

Sanctum SPA (cookie sesi + CSRF) di origin yang sama dengan frontend. Guard `web` (tabel `customers`), password broker `customers` (tabel `customer_password_reset_tokens`, token 60 menit, sekali pakai).

| Endpoint (`/api/v1`) | Keterangan |
|---|---|
| `POST /auth/register` | Daftar + langsung masuk (201). Email disimpan huruf kecil, No. HP sebagai `62…` |
| `POST /auth/login` | Masuk; pesan gagal selalu "Email atau kata sandi salah."; 5 kegagalan/menit per IP + email → 429 + `Retry-After`; akun diblokir → 403 `account_blocked` |
| `POST /auth/logout` | Keluar (sesi dihapus di server) |
| `POST /auth/forgot-password` | Respons selalu sama; email berisi tautan ke `{FRONTEND_URL}/atur-ulang-kata-sandi` |
| `POST /auth/reset-password` | Token tidak valid/kedaluwarsa → 422 pada `token` |
| `GET` / `PATCH /me`, `PUT /me/password` | Profil sendiri; ubah kata sandi wajib kata sandi lama |

- Rute pelanggan memakai `auth:web` + `AuthenticateSession` (Sanctum): setelah kata sandi diubah atau diatur ulang, sesi lain keluar otomatis pada permintaan berikutnya.
- Login gagal, login akun diblokir, atur ulang dan ubah kata sandi dicatat di `audit_logs` (tanpa kata sandi).
- Lokal `MAIL_MAILER=log`: tautan atur ulang ada di `storage/logs/laravel.log`.
- Koneksi PostgreSQL memakai zona waktu sesi `UTC` (`config/database.php`), sehingga `timestamptz` selalu benar apa pun zona waktu server.

## Pemesanan pelanggan (`/api/v1/me/bookings`)

- `POST /me/bookings` (pelanggan login & tidak diblokir, `throttle:booking-create` 10/jam) wajib header `Idempotency-Key` (UUID). `App\Domain\Booking\CreateBooking` dalam satu transaksi: kunci baris mobil (`FOR UPDATE`) → tandai `expired` pemesanan `pending_payment` mobil itu yang lewat batas bayar → validasi jadwal (WIB) & cabang → cek ketersediaan → batas 2 pemesanan terbuka → hitung harga & cocokkan `price_token` → simpan pemesanan (`pending_payment`, batas bayar dari pengaturan, snapshot harga & penyewa) + riwayat status. Pelanggaran `bookings_no_overlap` (`23P01`) → 409 `car_unavailable`.
- Idempotensi (`IdempotencyStore`): kunci per pelanggan 24 jam; kunci + isi sama → respons 201 yang sama tanpa pemesanan baru; isi berbeda → 409 `idempotency_key_reused`; permintaan gagal tidak memakai kunci. `bookings:prune-idempotency-keys` dijadwalkan harian 03:00.
- Error lain: 409 `price_changed` (`errors[0].details` = `{price, price_token}` baru), 422 `profile_incomplete` (profil & permintaan tanpa nomor SIM), 422 `open_booking_limit`, 403 `account_blocked`, 404 mobil tidak aktif. Nomor SIM yang diisi saat checkout disimpan ke profil yang masih kosong.
- `GET /me/bookings/{code}`: hanya milik sendiri (lainnya 404). Respons tanpa ID internal, nomor SIM dimasking, `payment_instructions` (rekening fiktif dari pengaturan, `is_simulation: true`) selama `pending_payment`.
- **Siklus status** (`BookingStateMachine`): satu tabel transisi (dari → ke → pelaku customer/admin/system); semua perubahan status lewat `transition()` yang menulis status, alasan, `version + 1`, dan riwayat (`actor_id` null untuk system). Transisi lain → 409 `invalid_status_transition`. Status `completed`, `cancelled`, `rejected`, `expired` final. Pemanggil memegang kunci baris pemesanan.
- `GET /me/bookings?filter[group]=active|history|cancelled` (default `active`; tidak dikenal → 422), terbaru dulu, `per_page` 12/24/48; pemesanan pelanggan yang lewat batas bayar dikedaluwarsakan dulu. `POST /me/bookings/{code}/cancel` (alasan opsional ≤ 300) hanya dari `pending_payment`/`pending_verification`; selain itu 409, milik orang lain 404. Detail menambah `timeline`, `can_cancel`, `created_at`; tidak pernah memuat plat, GPS, atau ID internal.
- **Kedaluwarsa** (`ExpireOverdueBookings`): `pending_payment` yang lewat `payment_deadline` → `expired` + riwayat `system`, jadwal mobil lepas. Dipicu oleh `bookings:expire` (dijadwalkan tiap menit, `withoutOverlapping`, `SKIP LOCKED`), saat pemilik membuka pemesanan, saat unggah bukti, dan per mobil saat checkout. `php artisan dev` sudah menjalankan `schedule:work`.
- **Bukti bayar** `POST /me/bookings/{code}/payments` (pemilik, multipart `proof`, `throttle:payment-upload` 10/jam): tipe dicek dari isi (magic bytes + finfo) — > 2 MB → 422 `file_too_large`, bukan JPG/PNG/PDF, polyglot (gambar berisi tanda PDF/ZIP/HTML/PHP atau tidak bisa didekode) atau PDF dengan `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/OpenAction`, `/AA` → 415 `invalid_file_type`. Gambar diproses ulang langsung (format sama, maks 2000 px, tanpa EXIF; file asli tidak pernah disimpan), PDF disimpan apa adanya; disk privat `local`, `payments/{kode}/{uuid}.{ext}`. Lewat batas → pemesanan `expired` lalu 409 `payment_deadline_passed`; status lain → 409 `invalid_status_transition`; indeks unik bukti `pending` → 409 `payment_already_pending`.
- `GET /me/bookings/{code}/payments/{attempt}/proof`: hanya pemilik (lainnya 404), `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store, private`.
- Tes konkurensi `CreateBookingConcurrencyTest` (grup `concurrency`) menjalankan dua proses PHP (`tests/Support/booking-race.php`) dengan koneksi database masing-masing; memakai `DatabaseTruncation` dan mengosongkan tabel lagi setelahnya.

## API publik: katalog, ketersediaan, harga, konten

| Endpoint (`/api/v1/public`) | Keterangan |
|---|---|
| `GET /cars` | Tanpa tanggal: semua mobil aktif (`estimate: null`, bisa `branch=<slug>`). Dengan `branch` + `pickup_at` + `return_at`: hanya mobil tersedia di cabang itu, masing-masing dengan `estimate`. Filter `filter[category]`, `filter[brand]` (slug, daftar), `filter[transmission]`, `filter[seats_min]`, `filter[fuel_type]`, `filter[price_min]`/`filter[price_max]`; sortir `popular` (default), `price`, `-price`, `-newest`; `per_page` 12/24/48 |
| `GET /cars/{slug}` | Detail publik: spesifikasi, foto (`srcset`), model 3D + kredit, penanda kondisi aktif saja, ringkasan inspeksi. Tanpa ID, plat, GPS |
| `GET /cars/{slug}/availability` | `available`, `reason` (`booked`/`other_branch`/`unavailable`/`null`), `price`, `price_token` |
| `GET /cars/{slug}/similar` | Maksimal 4 mobil satu kategori dengan harga terdekat (dengan tanggal: hanya yang tersedia) |
| `GET /branches`, `/categories`, `/brands` | Daftar referensi (cabang aktif) |
| `GET /testimonials` | Maksimal 6 testimoni terbit, terbaru dulu: `name`, `city`, `quote`, `rating`, `avatar_url`, `is_demo` (tanpa ID atau tautan pemesanan) |
| `GET /stats` | Jumlah dari database saat diminta: `cars` (mobil aktif), `branches` (cabang aktif), `categories`, `completed_bookings` |
| `GET /settings` | Daftar kunci publik saja (`App\Domain\Catalog\PublicSettings`): `booking` (`min_days`, `max_days`, `min_lead_minutes`, `max_advance_days`, `payment_window_minutes`), `gps.retention_days`, `content.terms_markdown` (≤ 50.000 karakter); nilai tersimpan atau bawaan seeder, dibatasi ke rentang aman. Rekening bank dan batas internal tidak pernah dikirim |
| `GET /credits` | Sumber & lisensi model 3D milik mobil aktif, urut nama mobil: `car {slug, name}`, `source_name`, `source_url`, `license`, `is_illustrative` |

- **Jadwal sewa** (`App\Domain\Booking\RentalWindowValidator`, nilai dari tabel `settings`): ambil ≥ sekarang + 2 jam dan ≤ 90 hari, menit :00/:30, di dalam jam operasional cabang (WIB), durasi 1–30 hari. Waktu tanpa offset dibaca sebagai WIB. Error 422: `required`, `invalid_format`, `too_soon`, `too_far`, `invalid_slot`, `outside_operating_hours`, `duration_out_of_range`.
- **Ketersediaan** (`AvailabilityQuery`): mobil aktif di cabang itu tanpa pemesanan penahan jadwal (menunggu bayar yang belum lewat batas, menunggu verifikasi, dikonfirmasi, berjalan) yang bentrok dengan `[ambil, kembali + jeda 2 jam)` — ekspresi sama dengan constraint `bookings_no_overlap`.
- **Harga** (`PriceCalculator`): `hari = max(1, ceil(menit / 1440))`, total = hari × harga/hari + deposit. `price_token` = HMAC (kunci turunan `APP_KEY`) atas mobil, cabang, waktu, dan semua angka harga; dipakai saat membuat pemesanan.
- **Cache:** respons tanpa tanggal `public, max-age=60, stale-while-revalidate=300`; dengan tanggal/ketersediaan `no-store`. Rate limit 60/menit per IP.
- **Ukur performa lokal:** `php artisan rentacar:measure-catalog --cars=60 --bookings=600 --runs=50` (hanya `local`/`testing`; data dibuat dalam transaksi lalu dibatalkan).

## Admin panel: autentikasi, peran, cakupan cabang

Guard `admin` (tabel `admins`) terpisah dari guard pelanggan `web`; password broker `admins`. Aturan login, batas percobaan, atur ulang, dan ubah kata sandi sama dengan pelanggan. Admin nonaktif → 403 `account_blocked`; admin terhapus → 401.

| Endpoint (`/api/v1/admin`) | Keterangan |
|---|---|
| `POST /auth/login`, `POST /auth/logout` | Masuk/keluar admin |
| `POST /auth/forgot-password`, `POST /auth/reset-password` | Tautan ke `{FRONTEND_URL}/admin/atur-ulang-kata-sandi` |
| `GET /me` | `id`, `name`, `email`, `role`, `branch` (`{id,name}` untuk Staf), `menu` (kunci menu sesuai peran), `created_at` |
| `PUT /me/password` | Ubah kata sandi (wajib kata sandi lama) |

- **Peran:** batasi route khusus Super Admin dengan middleware `admin.role:super_admin` (Staf → 403 `forbidden`).
- **Cakupan cabang:** model `Car` dan `Booking` memakai `BranchScoped`. Modul admin wajib memuat data lewat `Model::visibleTo($admin)` dan `Model::findVisibleOrFail($id, $admin)`: Staf hanya melihat cabangnya; data cabang lain → 404 yang sama dengan ID yang tidak ada. Scope ini eksplisit (bukan global) agar query publik tidak ikut terfilter.
- **Menu:** `App\Enums\AdminMenu` menentukan menu per peran; UI hanya menyembunyikan, server tetap memeriksa.
- Pelanggan dan admin bisa masuk bersamaan di satu browser (guard berbeda, satu cookie sesi).

## Admin panel: data master (merek, kategori, cabang)

| Endpoint (`/api/v1/admin`) | Akses | Keterangan |
|---|---|---|
| `GET /brands`, `GET /brands/{id}` | Semua admin | Daftar (`q`, `sort` = `name`/`updated_at`, `page`, `per_page`) dan detail |
| `POST /brands`, `PATCH /brands/{id}`, `DELETE /brands/{id}` | Semua admin | Nama unik tanpa membedakan huruf besar/kecil; slug dibuat otomatis |
| `POST /brands/{id}/logo`, `DELETE /brands/{id}/logo` | Semua admin | `multipart/form-data` field `logo`: JPG/PNG/WebP/SVG ≤ 1 MB (tipe dicek dari isi file) |
| `GET /categories`, `GET /categories/{id}` | Semua admin | `sort` = `sort_order`/`name`; urutan nama sebagai pemecah seri |
| `POST /categories`, `PATCH /categories/{id}`, `DELETE /categories/{id}` | Semua admin | `name`, `description` (opsional), `sort_order` 0–999 |
| `GET /branches`, `GET /branches/{id}` | Semua admin | Filter `filter[is_active]`, `filter[city]` |
| `POST /branches`, `PATCH /branches/{id}`, `DELETE /branches/{id}` | Super Admin | Jam `HH:mm` (tutup setelah buka), telepon 8–15 digit (disimpan `62…`/`0…` tanpa spasi), koordinat |

- **Kunci optimistis:** setiap respons berisi `version`. `PATCH` wajib mengirim `version` terakhir; bila data sudah diubah admin lain → 409 `version_conflict` (field `version`). Muat ulang lalu kirim lagi.
- **Data yang masih dipakai:** `DELETE` → 409 `resource_in_use` dengan `errors[0].details.usage` (mis. `{"cars": 3}`) dan pesan seperti "Merek masih dipakai 3 mobil."
- **Logo:** disimpan di disk `public` dengan nama acak (`brands/<uuid>.<ext>`); file lama dihapus saat diganti/dihapus. SVG dibersihkan dengan allowlist elemen/atribut (`App\Support\Svg\SvgSanitizer`: tanpa skrip, event handler, `foreignObject`, DOCTYPE/entity, atau URL eksternal). Jalankan `php artisan storage:link` sekali agar `/storage/...` bisa diakses. URL file publik relatif (`/storage/...`, lewat proxy frontend); isi `PUBLIC_STORAGE_URL` bila perlu URL absolut (mis. CDN).
- Semua perubahan dicatat di `audit_logs` (`admin.brand.created`, `admin.branch.updated`, `admin.brand.logo_updated`, …) beserta kolom yang berubah.

## Admin panel: armada (mobil & foto)

| Endpoint (`/api/v1/admin`) | Keterangan |
|---|---|
| `GET /cars` | Daftar: `q` (model, plat, merek), `sort` = `model_name`/`year`/`daily_price`/`created_at` (default `-created_at`), filter `status`, `category_id`, `brand_id`, `branch_id` (Super Admin saja). Item berisi `thumbnail_url`, `photos_count`, `has_3d` |
| `GET /cars/{id}` | Detail + `photos` (`urls` per lebar 480/960/1440 atau `null` selama diproses) + `version` |
| `POST /cars`, `PATCH /cars/{id}`, `DELETE /cars/{id}` | Tambah, ubah (wajib `version`), hapus (*soft delete*) |
| `POST /cars/{id}/photos` | `multipart/form-data` field `photo` (+ `alt_text` opsional): JPG/PNG/WebP ≤ 2 MB, maksimal 6000 × 6000 px, maksimal 5 foto per mobil |
| `PATCH /cars/{id}/photos/order` | `{"photo_ids": [...]}` berisi semua foto mobil dalam urutan baru; foto pertama = foto utama |
| `DELETE /cars/{id}/photos/{photoId}` | Hapus foto + filenya; urutan sisa dirapikan |

- **Akses:** Super Admin dan Staf. Staf hanya melihat/mengubah mobil cabangnya (cabang lain → 404) dan mobil baru selalu masuk cabangnya (`branch_id` dari Staf diabaikan).
- **Validasi:** tahun 2000 s.d. tahun berjalan (WIB) + 1, kursi 2–16, harga per hari Rp100.000–Rp10.000.000, deposit Rp0–Rp10.000.000, maksimal 12 fasilitas. Plat dinormalisasi (`b1234xyz` → `B 1234 XYZ`) dan unik di antara mobil yang belum dihapus.
- **Slug** dibuat sekali saat tambah (`merek-model-tahun-warna`, akhiran `-2` bila sudah dipakai) dan tidak berubah saat mobil diubah.
- **Pemesanan aktif:** ubah status ke `maintenance`/`inactive`, pindah cabang, atau hapus mobil yang masih punya pemesanan penahan jadwal → 409 `car_has_active_bookings` dengan `errors[0].details.bookings` (`code`, `status`, `pickup_at`). Untuk perubahan status, kirim ulang dengan `force_cancel_bookings: true` + `cancel_reason` (5–300 karakter) untuk membatalkan pemesanan tersebut (riwayat status + audit); sewa yang sedang berjalan tidak pernah dibatalkan.
- **Foto:** file asli disimpan privat, lalu job antrean `ProcessCarPhoto` (Intervention Image 3, GD) membuat varian WebP 480/960/1440 px (tanpa memperbesar), membuang metadata (termasuk lokasi GPS), lalu menghapus file asli. Butuh worker antrean (`composer dev` sudah menjalankannya); tanpa worker foto tetap "diproses". `upload_max_filesize`/`post_max_size` PHP minimal 2 MB.
- Audit: `admin.car.created|updated|deleted|photo_added|photo_removed|photos_reordered`, dan `admin.booking.cancelled` untuk pemesanan yang dibatalkan.

## Admin panel: model 3D, penanda kondisi, inspeksi

| Endpoint (`/api/v1/admin/cars/{id}`) | Keterangan |
|---|---|
| `POST /model` | Unggah/ganti `.glb` (`multipart`: `file`, `source_name`, `license`, `source_url` opsional, `is_illustrative`). Mengganti file menaikkan `model_version` dan menghapus file + poster lama |
| `PATCH /model` | `camera` (`position`, `target`: 3 angka, ±1000), sumber, lisensi, `is_illustrative` |
| `POST /model/poster` | Gambar poster (`poster`): disimpan ulang sebagai WebP ≤ 1600 px tanpa metadata |
| `DELETE /model` | Hapus model + poster; penanda lama tetap ada dan ditandai perlu dipindahkan |
| `GET`/`POST /conditions`, `PATCH`/`DELETE /conditions/{conditionId}` | Penanda kondisi (`area`, `severity`, `description` 5–300, `inspected_on` ≤ hari ini WIB, `position`/`normal` wajib bila ada model). `PATCH` dengan posisi baru memakai versi model saat ini; `is_resolved` mengisi/mengosongkan `resolved_at` |
| `POST`/`DELETE /conditions/{conditionId}/photos[/{photoId}]` | Foto kondisi (maks 3; JPG/PNG/WebP ≤ 2 MB, ≤ 4000×4000 px) disimpan ulang sebagai WebP ≤ 1280 px tanpa metadata |
| `GET`/`POST /inspections` | Inspeksi (`inspected_at` ISO 8601 tidak di masa depan, `odometer_km` 0–2.000.000, `notes`); memperbarui `cars.last_inspected_at` (yang terbaru) dan `odometer_km` (hanya naik) |

- **Validasi `.glb`** (`App\Domain\Fleet\GlbValidator`): header `glTF` versi 2, panjang sesuai ukuran file (≤ 15 MB), chunk pertama JSON (≤ 4 MB) dengan `asset.version` 2.x, dan tanpa rujukan file eksternal (`buffers[].uri`/`images[].uri` hanya boleh kosong atau `data:`). Gagal → 422 pada `file` dengan alasan.
- `needs_reposition` = penanda punya posisi tetapi model sudah diganti (versi berbeda) atau dihapus.
- Audit: `admin.car.model_uploaded|model_updated|model_removed`, `admin.car.condition_created|condition_updated|condition_deleted`, `admin.car.inspection_recorded`.
- File `.glb` sebaiknya dikompres dengan `gltf-transform` sebelum diunggah. Server web produksi perlu menyajikan `.glb` sebagai `model/gltf-binary`.

## Admin panel: pemesanan & verifikasi pembayaran

| Endpoint (`/api/v1/admin`) | Keterangan |
|---|---|
| `GET /bookings` | Daftar (`q` = kode, nama penyewa, email pelanggan; `filter[status]` boleh dipisah koma, `filter[flag]` = `needs_action`/`proof_pending`/`no_show`/`overdue`, `filter[pickup_from]`/`filter[pickup_to]` tanggal WIB, `filter[branch_id]` hanya Super Admin; `sort` `pickup_at`/`created_at`, bawaan `-created_at`) |
| `GET /bookings/{id}` | Detail: pelanggan, penyewa (SIM tersamar), mobil, harga, semua bukti, riwayat status dengan nama pelaku, `flags`, `allowed_actions` |
| `POST /bookings/{id}/reveal-license` | Nomor SIM lengkap (tidak di-cache, diaudit) |
| `POST /bookings/{id}/start` | `odometer_start`; `confirmed` → `ongoing`, paling cepat 60 menit sebelum jadwal ambil (selain itu 409 `too_early`) |
| `POST /bookings/{id}/complete` | `odometer_end` (≥ kilometer awal), `condition_notes` (wajib, ≤ 2000); mencatat inspeksi mobil |
| `POST /bookings/{id}/cancel`, `POST /bookings/{id}/reject` | `reason` 5–300 karakter |
| `GET /payments` | Antrean bukti yang menunggu verifikasi, paling lama di atas |
| `POST /payments/{id}/verify`, `POST /payments/{id}/reject` | Terima (→ `confirmed`) atau tolak dengan `reason`; tolak ke-3 menolak pemesanan, selain itu kembali ke `pending_payment` dengan batas bayar baru |
| `GET /payments/{id}/proof` | File bukti: gambar `inline`, PDF `attachment`; `nosniff`, `no-store`, CSP `sandbox` |

- **Penanda:** `proof_pending` (bukti menunggu), `no_show` (belum diambil 24 jam setelah jadwal ambil), `overdue` (sewa berjalan melewati jadwal kembali).
- **Balapan antar admin:** baris pemesanan lalu pembayaran dikunci (`SELECT … FOR UPDATE`); aksi yang kalah mendapat 409 `already_processed` atau `invalid_status_transition`.
- Akses per cabang seperti modul lain (cabang lain → 404). Audit: `admin.payment.verified|rejected`, `admin.booking.started|completed|cancelled|rejected|license_revealed`.

## Admin panel: pelanggan, akun admin, log audit

| Endpoint (`/api/v1/admin`) | Akses | Keterangan |
|---|---|---|
| `GET /customers` | Semua admin | Daftar (`q` = nama, email, telepon; `filter[status]` = `active`/`blocked`; `sort` `name`/`created_at`/`last_login_at`, bawaan `-created_at`); telepon & SIM tersamar, `bookings_count` |
| `GET /customers/{id}` | Semua admin | Detail (telepon lengkap, SIM tersamar, alasan blokir, `version`) + 50 pemesanan terakhir; Staf hanya melihat pemesanan cabangnya |
| `POST /customers/{id}/reveal-license` | Semua admin | Nomor SIM lengkap (tidak di-cache, diaudit) |
| `PATCH /customers/{id}` | Super Admin | Nama, email, telepon, alamat, SIM; wajib `version` (409 `version_conflict` bila basi) |
| `POST /customers/{id}/block`, `POST /customers/{id}/unblock` | Super Admin | Blokir dengan `reason` 5–300 karakter; sesi "ingat saya" langsung tidak berlaku, pelanggan ditolak saat masuk |
| `DELETE /customers/{id}` | Super Admin | Batalkan pemesanan yang menunggu, hapus lunak, lalu anonimkan; 409 `customer_has_active_bookings` bila masih ada pemesanan terkonfirmasi/berjalan |
| `GET /admins`, `POST /admins`, `PATCH /admins/{id}`, `DELETE /admins/{id}` | Super Admin | Akun admin (`filter[role]`, `filter[branch_id]`, `filter[is_active]`); Staf wajib punya cabang, Super Admin tidak; kata sandi baru opsional saat ubah |
| `GET /audit-logs` | Super Admin | Hanya baca, terbaru di atas (`filter[action]` = awalan, `filter[actor_type]`, `filter[admin_id]`, `filter[from]`/`filter[to]` tanggal WIB) |

- **Penjaga akun admin:** tidak bisa menurunkan peran, menonaktifkan, atau menghapus akun sendiri (409 `self_modification`); minimal satu Super Admin aktif tetap ada (409 `last_super_admin`, dicek dengan kunci baris).
- **Anonimisasi:** nama → `Pelanggan dihapus`, email → `deleted-{id}@invalid`, telepon → `-`, alamat & SIM dikosongkan, kata sandi diacak; salinan penyewa di pemesanan ikut dikosongkan, file bukti bayar dihapus setelah transaksi berhasil. Pemesanan dan pembayaran tetap ada untuk laporan.
- `php artisan customers:anonymize {id}` — hapus & anonimkan satu pelanggan dari CLI (aman diulang; menolak pelanggan yang masih punya pemesanan aktif atau menunggu).
- Log audit tidak pernah menampilkan nilai kata sandi, token, atau nomor SIM (nilainya diganti `•`).
- Audit: `admin.customer.updated|blocked|unblocked|deleted|license_revealed`, `admin.admin.created|updated|deleted`, `system.customer.anonymized`.

## Seeding

```bash
php artisan db:seed     # aman diulang: hanya menambah yang belum ada, tidak pernah menghapus
```

- `SettingsSeeder` — pengaturan default (tidak menimpa nilai yang sudah diubah).
- `ReferenceSeeder` — kategori dan merek umum (berdasarkan `slug`).
- `SuperAdminSeeder` — Super Admin pertama dari `SEED_SUPERADMIN_EMAIL` dan `SEED_SUPERADMIN_PASSWORD` di `.env` (gagal jika kosong; password tidak pernah ditampilkan).
- `DemoDataSeeder` — data demo (lihat di bawah); dipanggil `DatabaseSeeder` hanya untuk `APP_ENV=local|demo` dengan tabel `cars` kosong, selain itu dilewati dengan satu baris pesan.

### Data demo

Prasyarat:

- database **kosong** (belum ada mobil, termasuk yang sudah dihapus lunak) — sebaiknya database terpisah dari database pengembangan;
- `APP_ENV=local` atau `demo`;
- `SEED_SUPERADMIN_EMAIL`, `SEED_SUPERADMIN_PASSWORD`, dan `SEED_DEMO_PASSWORD` terisi (seeder berhenti dengan error jika `SEED_DEMO_PASSWORD` kosong; nilainya tidak pernah ditampilkan atau dicatat);
- ekstensi PHP GD (foto diproses menjadi WebP saat seeding, tanpa worker antrean).

```bash
php artisan migrate --seed
```

Isi (dibuat dalam satu transaksi; file yang sudah ditulis dihapus lagi jika gagal):

- 3 cabang fiktif (Jakarta, Bandung, Surabaya) dan satu Staf per cabang;
- 20 mobil dari semua kategori dengan foto; 5 di antaranya punya model 3D ilustrasi, penanda kondisi (semua tingkat keparahan, satu sudah diperbaiki, satu dengan foto), dan log inspeksi; satu mobil berstatus perawatan;
- 11 pelanggan fiktif (satu diblokir);
- 25 pemesanan di semua status, dengan riwayat status, pembayaran, bukti transfer contoh di disk privat, dan inspeksi; waktu dihitung relatif terhadap saat seeding;
- 6 testimoni contoh (`is_demo = true`).

Nama dan email dibuat Faker (`id_ID`) dengan seed tetap, jadi hasilnya sama di setiap database kosong. Akun demo (password = `SEED_DEMO_PASSWORD`):

| Akun | Email |
|---|---|
| Pelanggan demo | `demo@example.test` |
| Staf per cabang | `staf.jakarta@example.test`, `staf.bandung@example.test`, `staf.surabaya@example.test` |

Aset ada di `database/seeders/assets/` dan tercatat di `manifest.json` (file, jenis, judul, pembuat, sumber, lisensi). Hanya lisensi CC0 / CC BY / CC BY-SA yang diterima; foto dari Wikimedia Commons dan model 3D dari Kenney Car Kit (CC0). Kreditnya tampil di halaman `/kredit`. Aset yang tidak boleh didistribusikan ulang bisa ditaruh di `database/seeders/assets/private/` (diabaikan git) dengan `manifest.json` sendiri; seeder tetap jalan tanpa folder itu. Lokasi aset bisa diganti lewat `SEED_DEMO_ASSETS_PATH`. Detail format ada di [`database/seeders/assets/README.md`](database/seeders/assets/README.md).

## Konfigurasi

Salin `.env.example` ke `.env`. Jangan commit `.env` atau nilai rahasia apa pun.
