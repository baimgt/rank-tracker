---
title: RankCast MLBB Rank Tracker
emoji: 🏆
colorFrom: yellow
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# RankCast V4 · MLBB Live Rank Tracker

Aplikasi dengan dashboard React, server Express, Socket.IO, dan penyimpanan MongoDB / JSON lokal. RankCast menggunakan alur ID pemain, ID server dan kode surat game dari sistem sebelumnya. Versi ini tidak terafiliasi dengan Moonton.

## Mulai (Lokal Windows)

1. Gunakan Node.js 22.12+ atau 24 LTS dan npm. Untuk instalasi bersih jalankan `install.bat` sekali. Internet diperlukan untuk mengunduh paket.
2. Klik dua kali `Mulai.cmd` atau `start.bat`. Server mendengarkan di `127.0.0.1` dan membuka `http://127.0.0.1:3001/dashboard`. Jika browser tidak muncul, buka tautan itu. Biarkan terminal aktif saat streaming.
3. Pilih LIVE. Isi kedua ID dan kode 4 digit di panel lokal. Jangan perlihatkan kode saat siaran. Pilih **Mulai sesi** sesudah profil terverifikasi. Bila sesi aktif dipulihkan setelah restart, verifikasi ulang akun yang sama.
4. Untuk latihan offline, buka **Demo Lab**, mulai sesi DEMO lalu klik **Victory** atau **+5**. Simulasi memiliki watermark dan URL tersendiri. Tombol `+N` menambah N kemenangan. **Reset** mengarsipkan sesi dan membuat baseline baru dari profil saat ini. Ganti season menghentikan sesi.
5. Sesuaikan tampilan lewat **Designer**. **Putar** hanya menguji efek pada panel. **Simpan ke OBS** menerapkan desain pada mode yang sedang dipilih. Salin URL dan atur ukuran di OBS Browser Source.
6. **Stop sesi** menyimpan ringkasan. **Lanjutkan** membuka kembali sesi dan meneruskan riwayat & win streak (WS) yang sama. **Mulai sesi** membuat batas waktu baru. Histori, koreksi beralasan dan ekspor tersedia di **Riwayat**.

## Deploy Gratis ke Hugging Face Spaces (Docker) + MongoDB Atlas

1. Buat cluster gratis **M0** di [MongoDB Atlas](https://www.mongodb.com/atlas), buat user database, dan izinkan Network Access `0.0.0.0/0` (karena IP Hugging Face Spaces dinamis). Salin connection string `mongodb+srv://...`.
2. Buat Space baru di [Hugging Face Spaces](https://huggingface.co/new-space) dengan SDK **Docker** (template **Blank**), lalu push repository ini ke Space tersebut.
3. Buka **Settings → Variables and secrets** pada Space Anda, lalu tambahkan **Secrets**:
   - `MONGODB_URI`: connection string MongoDB Atlas Anda (agar riwayat, desain OBS, dan WS tersimpan permanen meski Space restart/sleep).
   - `MONGODB_DB`: `rankcast` *(opsional, default otomatis dari URI atau `rankcast`)*.
   - `DASHBOARD_PASSWORD`: password pilihan Anda untuk mengunci halaman Dashboard publik.
   - `OVERLAY_KEY`: *(opsional)* kunci rahasia agar URL OBS menjadi `/overlay?key=...` (URL di tombol **Salin URL** pada Dashboard akan otomatis menyertakan `?key=...`).
4. Hugging Face otomatis mengisi `SPACE_HOST` dan menjalankan kontainer pada port `7860`. Setelah build selesai:
   - Dashboard: `https://<username>-<nama-space>.hf.space/dashboard` (atau langsung dari tab App di halaman Space).
   - Overlay OBS (LIVE): `https://<username>-<nama-space>.hf.space/overlay`
   - Overlay OBS (DEMO): `https://<username>-<nama-space>.hf.space/overlay/demo`

## Batas LIVE

Rank mengikuti `rank_level` pada profil. Informasi kemenangan, kekalahan dan streak memerlukan hasil final Ranked eksplisit. Jika bukti itu tidak tersedia, status `PARTIAL` dan tanda `—` atau `*` menjelaskan batas data. Mode ini tidak menebak hasil dari bintang.

Secara bawaan tidak perlu Python. Untuk FastAPI milik sendiri, salin `.env.example` sebagai `.env` dan isi `MLBB_API_BASE` dengan alamat tepercaya seperti `http://127.0.0.1:8000/api/user`. Jika daftar season tidak tersedia, `MLBB_SEASON_ID` dapat diisi dari season akun yang sudah dikonfirmasi. Kosongkan untuk deteksi otomatis.

## Data & Penyimpanan

- **MongoDB** (bila `MONGODB_URI` diisi): seluruh state LIVE dan DEMO (profil, riwayat sesi, match, WS, desain OBS, log) disimpan atomik di koleksi `states` lengkap dengan field `summary` (`streak`, `bestStreak`, `wins`, `losses`, `rank`, `stars`).
- **JSON lokal** (default bila `MONGODB_URI` kosong): `backend/data/LIVE` dan `backend/data/DEMO` memuat `state.json` dan dua cadangan berputar. Token login MLBB hanya ada di memori dan kode OTP tidak pernah ditulis ke database/file.

## Pengembangan

`npm ci`, `npm run build`, `npm start`. Jalankan `npm run dev` untuk Vite pada `http://127.0.0.1:5173` dan proxy backend `3001`. Jalankan ulang `npm run build` setelah mengubah frontend. `npm run lint`, `npm run typecheck`, `npm test`, dan `npm run test:e2e` tersedia dari root. File `server.js`, `test.js`, `public/` serta `ranks.json` di root milik versi lama port `3210` (gambar rank PNG di `public/` juga dipakai langsung oleh versi terbaru).
# rank-tracker
