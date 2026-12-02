# AsyncCRUD Registry — Data Mahasiswa & Karyawan Terintegrasi REST API

Aplikasi web CRUD **asynchronous** untuk mengelola **Data Mahasiswa & Karyawan** (beserta atribut tambahan bebas per entri) yang terintegrasi penuh dengan **REST API Node.js** dan mendukung koneksi ke **Endpoint API Eksternal** (seperti JSONPlaceholder atau MockAPI).

## Fitur Utama

1. **Asynchronous JavaScript (`fetch` + `async/await`)**
   - Seluruh operasi `GET`, `POST`, `PUT`, `PATCH`, dan `DELETE` berjalan secara asynchronous dengan penanganan `try / catch / finally`.
   - **AbortController**: Mengetik cepat di kolom pencarian otomatis membatalkan request `GET` sebelumnya yang belum selesai agar tidak terjadi race condition UI.
   - **`Promise.all()`**: Tombol **Sinkron (Promise.all)** menjalankan pengecekan `/api/health` dan pembacaan `/api/records` secara paralel.
   - **Live Async API Monitor**: Panel di sisi kanan menampilkan log real-time setiap request (`PENDING`, `200 OK`, `201 Created`, `ABORTED`, `ERROR`), durasi eksekusi (ms), dan pratinjau JSON.
   - **Simulasi Latensi & Error API**: Pengujian langsung state *skeleton loading*, tombol *disabled* saat proses async berlangsung, serta penanganan error `503` dan tombol *Coba Lagi*.

2. **CRUD Data Mahasiswa & Karyawan + Atribut Bebas**
   - **Create (`POST /api/records`)**: Tambah data Mahasiswa atau Karyawan lengkap dengan validasi server & pengecekan duplikat NIM/NIP serta Email (`409 Conflict`).
   - **Read (`GET /api/records` & `GET /api/records/:id`)**: Pencarian, filter kategori (`Mahasiswa`/`Karyawan`), filter status (`Aktif`, `Cuti`, `Lulus`, `Nonaktif`), pengurutan, dan modal detail.
   - **Update (`PUT /api/records/:id` & `PATCH /api/records/:id`)**: Edit penuh lewat modal atau ubah status langsung secara cepat dari tabel (`PATCH`).
   - **Delete (`DELETE /api/records/:id`)**: Hapus permanen dengan modal konfirmasi.
   - **Atribut Tambahan (Data Bebas)**: Tambahkan pasangan key-value dinamis pada setiap data (misalnya `IPK: 3.88`, `Lokasi: Jakarta`, `Beasiswa: Unggulan`).

3. **Dual Mode Integrasi API**
   - **REST API Lokal (Default)**: Server HTTP Node.js tanpa dependensi eksternal dengan penyimpanan persisten `data/records.json` dan antrean tulis berurutan (*write queue*) agar aman terhadap request paralel.
   - **Endpoint API Eksternal**: Buka **Pengaturan API** di header untuk menghubungkan UI ke URL REST API eksternal (misal `https://jsonplaceholder.typicode.com/users` atau endpoint MockAPI Anda).

## Cara Menjalankan

```bash
npm start
```

Buka browser di `http://127.0.0.1:3000`.

Untuk menjalankan mode watch pengembangan:

```bash
npm run dev
```

Untuk menjalankan pengujian otomatis REST API & konkurensi:

```bash
npm test
```

## Daftar Endpoint REST API Lokal

| Metode | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Status kesehatan API dan statistik ringkas |
| `GET` | `/api/records` | Ambil daftar data (`?search=`, `?kategori=`, `?status=`, `?sort=`) |
| `GET` | `/api/records/:id` | Ambil 1 detail data berdasarkan ID |
| `POST` | `/api/records` | Tambah data baru (`201 Created`) |
| `PUT` | `/api/records/:id` | Perbarui seluruh data berdasarkan ID |
| `PATCH` | `/api/records/:id` | Perbarui sebagian field (misal `status`) |
| `DELETE` | `/api/records/:id` | Hapus data berdasarkan ID |
| `POST` | `/api/records/reset` | Kembalikan data demo awal |
