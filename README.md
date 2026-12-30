# Dashboard Reminder UTSG

Web dashboard multi-divisi untuk sistem reminder UTSG. Frontend statis (Vite + React + TypeScript); backend-nya workflow n8n **"new reminder"** yang menyimpan data di n8n Data Tables (`NR_*`).

## Menjalankan lokal

```bash
npm install
cp .env.example .env   # isi VITE_API_URL
npm run dev            # http://localhost:5173
```

## Deploy ke Vercel

- Framework preset: **Vite** (build `npm run build`, output `dist`)
- Environment variable: `VITE_API_URL` = URL webhook production n8n, misalnya
  `https://<host-n8n>/webhook/new-reminder-api`
- `vercel.json` sudah berisi rewrite SPA dan header keamanan.

Setelah deploy, login sebagai superadmin lalu isi **Pengaturan → Alamat dashboard** dengan domain Vercel. Alamat itu dipakai di email dan di link `/login` bot Telegram.

## Menghubungkan Telegram

1. Pengguna kirim `/start` ke bot. Kalau belum dikenal, bot meminta `/login`.
2. `/login` membalas link sekali pakai (10 menit): `<dashboard>/#/tautkan-telegram?t=…`.
3. Pengguna login di web, melihat akun Telegram yang akan ditautkan, lalu menekan **Hubungkan Telegram**.
4. Telegram ID tersimpan di `NR_Users`. Tautan bisa diputus dari Profil (atau oleh superadmin di menu Pengguna).

Isi **Pengaturan → Username bot Telegram** supaya halaman Profil menampilkan tombol untuk membuka bot.

## Status reminder

Aktif → **Diproses** → Selesai. Reminder yang sedang diproses tetap diingatkan sampai ditandai selesai, dan prosesnya bisa dibatalkan. Reminder yang dijeda tidak dikirim.

## Impor dari Excel

1. **Reminder → Impor Excel → Unduh template**, hapus baris contoh, lalu isi satu reminder per baris (maksimal 200).
2. Unggah filenya. Server memeriksa tiap baris dan menampilkan hasilnya; belum ada yang disimpan.
3. Tekan **Impor**. Hanya baris yang siap yang disimpan; baris yang salah atau duplikat dilewati.

Fitur ini membutuhkan workflow n8n versi "Status Diproses dan impor Excel" atau yang lebih baru.

## Aplikasi (PWA) dan notifikasi

- **Pasang:** Profil → Aplikasi → **Pasang aplikasi**, atau lewat menu browser. Di iPhone dan iPad: Safari → Bagikan → Tambah ke Layar Utama.
- **Notifikasi:** Profil → Notifikasi. Berlaku per perangkat (maksimal 10 per akun). Di iPhone dan iPad, notifikasi hanya tersedia dari aplikasi yang sudah dipasang.
- **Penerima dan jadwal** sama dengan reminder email: pengguna menerima reminder unit kerjanya, admin menerima unit kerja yang dikelolanya, superadmin menerima semuanya. Reminder yang hanya memakai Telegram tidak mengirim notifikasi.
- Keluar dari akun mematikan notifikasi di perangkat itu. Ganti atau reset password mematikan notifikasi di perangkat lain.
- Kunci server (VAPID) dibuat otomatis dan disimpan di `NR_Settings`, baris `VAPID_KEYS`. Jangan dihapus atau dibagikan: kalau hilang, semua perangkat harus mendaftar ulang.
- `sw/sw.js` diproses `vite.config.ts` menjadi `/sw.js`. Hanya berkas aplikasi yang disimpan untuk offline; data API tidak disimpan.

Fitur ini membutuhkan HTTPS dan workflow n8n versi "PWA: notifikasi push" atau yang lebih baru.
