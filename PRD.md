# Product Requirements Document (PRD)
# MLBB Live Rank Tracker V4.0 — API-first Animated Stream Overlay

| Informasi | Detail |
|---|---|
| Versi | 4.0.0 — Final spesifikasi produk |
| Tanggal | 28 Desember 2026 |
| Platform | Web lokal, Windows 10/11 (target utama) |
| Pengguna | Streamer Mobile Legends: Bang Bang (MLBB) |
| Framework | React + Vite + TypeScript; Node.js + Express |
| Penyimpanan | JSON lokal, tanpa ORM dan database server |
| Integrasi streaming | OBS Studio; Streamlabs dan TikTok Live Studio jika mendukung browser source |
| Status | Rancangan, belum terhubung atau diuji dengan API MLBB aktual |

> **Keputusan utama:** Sistem harus API-first. Tidak menggunakan OCR, screen capture, YOLO, Prisma, schema.prisma, SQL, MongoDB, Redis, Docker, ataupun GPU sebagai dependensi MVP. Seluruh hasil LIVE wajib bersumber dari akses API yang sah dan telah diuji. DEMO merupakan simulator yang terpisah dan tidak boleh disamarkan sebagai data aktual.

---

## 1. Ringkasan produk

MLBB Live Rank Tracker adalah aplikasi lokal yang mengambil rank, divisi, bintang, dan hasil pertandingan Ranked dari penyedia API yang sah, kemudian memperbarui statistik sesi streaming secara otomatis. Overlay transparan memperlihatkan data terkini dan animasi kemenangan, kekalahan, rank up/down, perlindungan bintang, serta tingkat win streak yang makin spektakuler. Streamer cukup menjalankan aplikasi, memilih akun, memulai sesi, dan memasukkan URL overlay ke OBS.

### 1.1 Permasalahan

- Streamer harus memperbarui jumlah win, lose, rank, dan bintang secara manual.
- Selisih bintang tidak selalu menunjukkan hasil pertandingan karena ada perlindungan, bonus, promosi, dan perubahan season.
- Overlay statis kurang menarik dan berisiko menutupi informasi gameplay.
- Akses API MLBB untuk data pemain pribadi belum terbukti tersedia atau diizinkan untuk integrasi ini.

### 1.2 Tujuan dan indikator keberhasilan

- Pengguna tidak perlu melakukan input hasil tiap match jika API mendukung data lengkap.
- Satu pertandingan Ranked final dihitung tepat satu kali.
- Rank dan bintang mengikuti data aktual, tidak ditebak dari win/lose.
- Statistik, overlay, dan efek visual diperbarui tanpa reload.
- Animasi berbeda pada 13 milestone win streak dari 1 hingga 30+.
- Overlay ringan, responsif, transparan, terbaca dan tidak mengganggu gameplay.
- Setup lokal sederhana: Node.js, npm, launcher Windows; tanpa pemasangan database.

### 1.3 Ruang lingkup

**P0 (MVP):** feasibility API; koneksi akun; rank dan bintang; riwayat Ranked; Win/Lose/WR/streak; session baseline; deduplikasi; JSON storage; Socket.IO; overlay transparan; animasi Victory/Defeat dan 13 milestone; demo; dashboard; pengaturan tampilan; OBS; penanganan koneksi.

**P1:** persistent aura, animasi lengkap rank up/down, bonus/protection, streak broken, target rank, enam tema, audio, histori sesi, koreksi terverifikasi, ekspor dan mode hemat performa. Seluruh P1 menjadi cakupan target V4.0; dapat dibuat bertahap setelah MVP stabil.

**P2 (opsional):** avatar, hero dan KDA jika tersedia dari API, multi-account, statistik season/hero, mode cloud. Tidak boleh menjadi penghambat MVP.

**Non-goals:** bot bermain, cheat, matchmaking automation, modifikasi atau pembacaan memori game, packet interception, bypass autentikasi, pengumpulan kredensial tidak resmi, scraping endpoint yang tidak diizinkan, atau duplikasi antarmuka/aset game.

## 2. Kelayakan API — gerbang wajib (Phase 0)

### 2.1 Status akses

Belum ada bukti dalam proyek bahwa API resmi publik Moonton menyediakan profil pribadi, rank aktual, bintang dan riwayat pertandingan secara kontinu. API-first adalah persyaratan produk, bukan klaim akses telah berhasil. Server internal MLBB tidak boleh diakses tanpa izin.

Kandidat referensi dari pembahasan sebelumnya, **belum diverifikasi ulang, bukan endorsement, dan bukan jaminan izin, ketersediaan atau keberhasilan endpoint**:

- MLBB Stats API (proyek komunitas): https://mlbb-stats.rone.dev/api/docs
- Repositori komunitas: https://github.com/vunixx/api-mobilelegends
- MLBBDex: https://mlbbdex.com/en/api-doc (kandidat data game/hero; belum terbukti mampu membaca riwayat akun pribadi).

Utamakan dokumentasi resmi atau akses mitra resmi bila tersedia. Jangan meminta password, OTP, token atau cookie akun melalui layanan yang tidak tepercaya. Kandidat pihak ketiga hanya dapat digunakan setelah legalitas akses, identitas penyedia, privasi, metode otorisasi dan ketentuan penggunaannya diperiksa.

### 2.2 Spike / feasibility testing

1. Verifikasi penyedia dan dokumentasi: apakah integrasi diizinkan, cara autentikasi, batas request, pagination, keterlambatan data, scope read-only, kebijakan penyimpanan dan pencabutan akses.
2. Gunakan akun pengujian milik pengguna secara sukarela melalui metode otorisasi yang sah. User ID/Zone ID saja bukan bukti bahwa data pribadi dapat diakses.
3. Buktikan setiap kemampuan menggunakan respons aktual yang disanitasi, tanpa token atau data identitas sensitif.
4. Rekam baseline sebelum pertandingan. Jalankan uji Ranked Victory, Defeat, mode non-Ranked, rank/divisi berubah, beberapa hasil terlambat, dan star protection/bonus jika dapat diuji secara wajar.
5. Bandingkan hasil API dengan tampilan akun/game secara manual hanya untuk validasi pengujian; tidak menggunakan OCR dalam sistem.
6. Ukur waktu pertandingan selesai hingga hasil tersedia di API. Periksa data terbaru, ID stabil, urutan, history depth, konsistensi profil, retry dan rate limit.
7. Simpan laporan feasibility berisi provider, tanggal, metode otorisasi, kelengkapan field, status tiap pengujian, batasan, contoh respons anonim, dan keputusan GO/NO-GO. Jangan menyimpan kredensial di laporan.

| Kemampuan wajib | Bukti kelulusan | Jika tidak tersedia |
|---|---|---|
| Identitas akun yang benar | Provider account ID stabil dan akun cocok | Jangan mengaktifkan LIVE |
| Rank, divisi dan stars | Nilai/season aktual cocok dengan game | Tampilkan unavailable/stale; jangan tebak |
| Riwayat pertandingan | Match ID stabil, mode, hasil final dan waktu | Tracking otomatis penuh tidak dapat diklaim |
| Victory/Defeat | Hasil eksplisit, cocok dengan pertandingan | Jangan menyimpulkan hasil dari selisih bintang |
| Ranked-only | Mode Ranked dapat dipastikan | Abaikan hasil unknown, tandai untuk verifikasi |
| Pagination | Dapat mengambil semua match baru sejak checkpoint | Tandai history gap; jangan mengarang data |
| Autentikasi dan rate limit | Terbukti sah, akses read-only dan polling diizinkan | NO-GO atau tunggu akses resmi |
| Sejarah stars per match | Nilai/rank sebelum-sesudah tersedia (opsional) | Hanya animasikan perubahan snapshot yang terverifikasi |
| Proteksi/bonus | Flag eksplisit tersedia (opsional) | Tampilkan perubahan stars faktual, tanpa menyatakan penyebab |

**GO:** seluruh kebutuhan wajib untuk LIVE penuh terbukti. **NO-GO:** bila tidak ada penyedia yang sah atau tidak memiliki data inti, LIVE tetap nonaktif atau terbatas dengan penjelasan; lanjutkan simulator dan UI secara terpisah. Jangan mengganti provider secara diam-diam, membuat endpoint fiktif, atau melakukan reverse engineering untuk melewati pembatasan.

### 2.3 API adapter contract

Buat antarmuka provider yang tidak terikat endpoint eksternal tertentu. Mapping URL, HTTP method, payload, enum, pagination, autentikasi dan rate limit harus berasal dari dokumentasi yang sudah diverifikasi.

```ts
type Result = 'WIN' | 'LOSS' | 'REMAKE' | 'UNKNOWN';
type Mode = 'RANKED' | 'CLASSIC' | 'BRAWL' | 'OTHER' | 'UNKNOWN';
type RankSnapshot = {
  accountId: string;
  seasonId: string | null;
  tier: string | null;
  division: string | null;
  stars: number | null;
  observedAt: string;
  sourceUpdatedAt: string | null;
};
type Match = {
  id: string; accountId: string; seasonId: string | null;
  mode: Mode; result: Result; completedAt: string; final: boolean;
  rankBefore?: RankSnapshot; rankAfter?: RankSnapshot;
  protectionConfirmed?: boolean; bonusConfirmed?: boolean;
  hero?: string; kills?: number; deaths?: number; assists?: number;
};
interface MlbbProvider {
  connect(): Promise<void>;
  getProfile(): Promise<{ accountId: string; nickname: string; avatarUrl?: string }>;
  getRank(): Promise<RankSnapshot>;
  getMatches(query: { cursor?: string; since?: string }): Promise<{
    items: Match[]; nextCursor?: string;
  }>;
  disconnect(): Promise<void>;
}
```

Gunakan `MockProvider` untuk DEMO dan pengujian. Buat adapter LIVE hanya setelah hasil spike tersedia. Validasi payload menggunakan Zod; reject data invalid, catat error sanitasi; nilai tidak tersedia adalah null, bukan nol. Normalisasi waktu ke UTC ISO-8601; format tampilan mengikuti zona lokal pengguna. Match ID harus stabil dalam namespace akun/provider, bukan hash selisih rank.

## 3. User flow

1. Jalankan `start.bat`, buka dashboard lokal.
2. Pilih LIVE atau DEMO. LIVE hanya jika provider lolos feasibility dan terkoneksi.
3. Hubungkan akun melalui otorisasi sah; tampilkan nickname, rank, divisi, bintang, timestamp sinkronisasi dan status.
4. Tekan Start Session; simpan baseline profil, rank, season dan watermark/ID riwayat terakhir secara atomik.
5. Pilih tema/layout, aktifkan animasi dan audio sesuai kebutuhan; preview dengan kontrol tes.
6. Salin URL overlay read-only ke OBS Browser Source. Overlay tampil tanpa tombol dashboard.
7. Backend polling hasil baru dan profil; memfilter Ranked final; menghitung statistik; lalu menyimpan dan memancarkan event.
8. Overlay menampilkan statistik terbaru, memainkan animasi tepat sekali, lalu mempertahankan aura milestone.
9. Saat sesi berakhir, simpan histori dan ringkasan; pengguna dapat memulai sesi baru tanpa kehilangan histori.

## 4. Functional requirements

| ID | Requirement | Prioritas |
|---|---|---|
| FR-01 | Pilih akun tunggal; connect/disconnect melalui provider yang diizinkan | P0 |
| FR-02 | Ambil profil, rank, divisi, bintang, season dan timestamp | P0 |
| FR-03 | Ambil riwayat Ranked final, paging dan checkpoint | P0 |
| FR-04 | Otomatis identifikasi Victory/Defeat dari hasil eksplisit | P0 |
| FR-05 | Deduplikasi match berdasarkan provider/account/match ID | P0 |
| FR-06 | Start/stop/resume/reset sesi; baseline dan histori terpisah | P0 |
| FR-07 | Win, Lose, total, WR, win/lose streak, highest streak | P0 |
| FR-08 | Perubahan bintang faktual; support division/season transition | P0 |
| FR-09 | Socket.IO snapshot dan event streaming tanpa refresh | P0 |
| FR-10 | Transparan, compact/full, horizontal/vertical, portrait/landscape | P0 |
| FR-11 | Victory, Defeat, Star Pop/Break dan 13 milestone | P0 |
| FR-12 | DEMO, test/replay animation, preview, tidak mencemari LIVE | P0 |
| FR-13 | Rank Up/Down, protected/bonus jika terkonfirmasi, target achieved | P1 |
| FR-14 | Persistent aura, streak broken dan lose streak visual | P1 |
| FR-15 | Enam tema dan Dynamic Rank Color | P1 |
| FR-16 | Designer: skala, posisi, warna, intensitas, opacity, modul visibility | P1 |
| FR-17 | Sound effects, mute, volume, preset performa | P1 |
| FR-18 | Histori, grafik perkembangan, ekspor JSON/CSV, audit koreksi | P1 |
| FR-19 | API status, stale/partial, retry, reconnect, log sanitasi | P0 |
| FR-20 | Logging, backup, recovery, aman saat restart | P0 |
| FR-21 | Hero, avatar, KDA, match detail jika API mendukung | P2 |
| FR-22 | Multi-account dengan isolasi session | P2 |

## 5. Aturan bisnis dan sinkronisasi

### 5.1 Statistik sesi

- Hitung hanya pertandingan mode RANKED, final, WIN atau LOSS, dalam batas sesi, untuk akun dan season yang sesuai.
- WIN: wins +1, winStreak +1, loseStreak = 0; LOSS: losses +1, loseStreak +1, winStreak = 0.
- Highest streak = maksimum winStreak sepanjang sesi. Total = wins + losses. WR = wins / total × 100%; jika total = 0, UI tampil “—” (internal null).
- Remake/invalid/unknown atau Classic/Brawl tidak mengubah statistik dan tidak memicu animasi.
- Default streak dihitung sejak baseline sesi, bukan streak lifetime/season.
- Pertandingan final tepat pada boundary harus ditangani konsisten; gunakan waktu completion API dan baseline ID. Pertandingan yang sebelumnya sudah ada di history tidak dihitung ulang.
- Reset sesi memulai sesi baru dengan baseline aktual dan statistik 0; tidak menghapus histori. Stop sesi menetapkan end boundary; backfill hasil yang selesai sebelum boundary diperbolehkan tanpa memutar animasi sesi yang sudah berakhir.
- Rank dan stars berasal dari snapshot API. Jangan menambahkan atau mengurangi bintang otomatis hanya karena W/L. Bonus, protection, promotion dan season reset bisa membuat selisih berbeda.
- Selisih net stars hanya ditampilkan bila baseline/current memiliki skala stars yang bisa dibandingkan. Untuk divisi berbeda atau season berubah, tampilkan rank progression/— kecuali aturan resmi sudah diketahui.
- Star protection hanya dinyatakan jika data eksplisit mendukung. Jika LOSS dan stars tetap, tetapi sebab belum diketahui, tampil “Bintang tidak berubah”, bukan “Protected”.
- Target rank opsional: progress pada skala yang terverifikasi (misalnya 78/100 untuk target Mythical Immortal jika memang konsisten dengan aturan season). Saat target pertama tercapai, event satu kali.
- Season reset: arsipkan sesi atau tandai kebutuhan baseline baru; jangan perlakukan penurunan season sebagai kekalahan.

### 5.2 Rank

Dukung semua rank, tier, divisi dan aturan season yang disediakan provider. Daftar tampilan awal yang harus diverifikasi terhadap season aktif: Warrior, Elite, Master, Grandmaster, Epic, Legend, Mythic, Mythical Honor, Mythical Glory, Mythical Immortal. Mapping ilustratif Mythic 0–24, Honor 25–49, Glory 50–99, Immortal 100+ tidak boleh di-hardcode sebagai kebenaran universal. Gunakan `rank-rules.json` yang versioned atau rank eksplisit dari provider. Unknown rank tetap ditampilkan secara aman, tanpa ikon/rank fiktif.

### 5.3 Algoritme polling

- Default 30 detik **hanya jika diizinkan** provider; configurable dengan batas minimum yang mematuhi limit. Gunakan satu polling worker per akun, hindari request overlap.
- Ambil halaman riwayat hingga checkpoint, validasi dan dedupe; urutkan oldest-first berdasarkan completedAt dan tie-break yang stabil. Jika chronology ambigu, tandai streak provisional.
- Jika gap pagination tidak dapat dipulihkan, tandai PARTIAL, jangan menyatakan streak pasti; lanjutkan backfill atau minta verifikasi.
- Profil dan match sources mungkin diperbarui pada waktu berbeda. Sinkronkan snapshot bertimestamp; jangan mengatribusikan delta snapshot ke satu match kecuali kaitannya terbukti.
- Tunda pengubahan statistik jika data final belum tersedia. Riwayat terlambat atau koreksi dari API menyebabkan recompute statistik secara deterministik dari ledger yang diurutkan, bukan double increment.
- Commit state, session dan match ledger secara atomik sebelum broadcast. Setelah commit, emit snapshot revisi baru dan pilihan efek visual.
- HTTP 429: hormati Retry-After dan rate-limit. Error jaringan/5xx: exponential backoff+jitter (mis. 5–120 detik, configurable). 401/403: hentikan polling jika perlu, minta reauthorisasi sah. Timeout default 10 detik (dapat diubah).
- Pertahankan last-known-good snapshot dengan `lastSyncedAt` dan kondisi CONNECTED / SYNCING / STALE / PARTIAL / DISCONNECTED / AUTH_REQUIRED / UNAVAILABLE. Tampilkan stale badge di overlay (tidak menghalangi gameplay).
- Jika provider tidak menyediakan delay yang terjamin, jangan menjanjikan deteksi seketika. Latensi sumber API dan latensi sistem lokal diukur terpisah.

## 6. Arsitektur dan technology stack

```mermaid
flowchart TD
 A[Authorized MLBB API / Mock Provider] --> B[Provider Adapter + Zod]
 B --> C[Sync Worker / Scheduler]
 C --> D[Match Ledger & Statistics Engine]
 D --> E[Atomic JSON Repository]
 E --> F[Express REST & Socket.IO]
 F --> G[React Dashboard + Overlay Designer]
 F --> H[Transparent OBS Browser Overlay]
 H --> I[Animation Orchestrator / Sound]
```

| Komponen | Teknologi dan peran |
|---|---|
| Frontend | React + Vite + TypeScript; routing React Router |
| UI | Tailwind CSS, Lucide React; komponen modular |
| Backend | Node.js LTS + Express + TypeScript |
| API client | Axios; timeout, retry terkendali |
| Validation | Zod |
| Storage | JSON lokal; node:fs/promises; tanpa ORM |
| Real-time | Socket.IO server/client |
| Animasi UI | Framer Motion (transisi, layout, counter) |
| Timeline efek | GSAP (cinematic, rank transition) |
| Partikel | tsParticles (api, energi, meteor, star burst) |
| Vektor animasi | Lottie (naga, mahkota, sayap original/berlisensi) |
| Audio | Howler.js (preload, volume, mute, one-shot) |
| Background ringan | CSS keyframes, transform/opacity |
| Testing | Vitest, React Testing Library, Supertest, Playwright |
| Dev | npm workspaces, concurrently, VS Code, Windows .bat |
| Deploy | Express menyajikan build Vite satu port; penggunaan lokal |

Gunakan satu animation orchestrator; Framer Motion dan GSAP tidak boleh mengendalikan properti DOM yang sama pada saat yang sama. Partikel berat hanya saat efek aktif. Tidak perlu Docker, Redis, Prisma, SQL server atau GPU.

## 7. Penyimpanan JSON tanpa Prisma

Gunakan satu file authoritative state yang memuat ledger, sesi, checkpoint dan hasil derivasi sehingga update lintas record atomik. File konfigurasi/setting terpisah hanya untuk data nontransaksional. Hindari player.json, matches.json, sessions.json sebagai tiga sumber kebenaran yang ditulis terpisah; jika diperlukan, ekspor sebagai view turunan.

| File | Fungsi |
|---|---|
| data/state.json | Source of truth: schemaVersion, revision, player, sessions, matches, checkpoints |
| data/settings.json | Provider ID, polling config, preferensi non-rahasia |
| data/overlay.json | Tema, posisi, modul, audio, animasi |
| config/streak-effects.json | 13 tier, aura bands, broken effects, SFX |
| config/rank-rules.json | Mapping rank yang versioned dan diverifikasi |
| data/backups/ | Snapshot cadangan rotasi |
| data/exports/ | Ekspor player/matches/sessions JSON atau CSV, optional |
| .env / OS credential storage | Secret konfigurasi; tidak masuk Git atau public assets |

Contoh state internal DEMO (bukan respons API):

```json
{
  "schemaVersion": 1,
  "revision": 42,
  "mode": "DEMO",
  "player": {
    "accountId": "demo-001",
    "nickname": "Streamer",
    "seasonId": "demo-season",
    "rank": "Mythical Glory",
    "division": null,
    "stars": 78
  },
  "sessions": [],
  "matches": [],
  "checkpoint": {
    "lastSuccessfulSyncAt": null,
    "cursor": null
  }
}
```

Aturan: satu writer (mutex/queue), satu instance proses, tulis temp file pada direktori yang sama, flush, rename atomik sesuai platform, backup terakhir yang valid; validasi Zod sebelum save/load; recovery dari backup dengan peringatan, jangan overwrite data rusak diam-diam. Buat migrasi schemaVersion sederhana dalam kode, bukan ORM. Simpan checkpoint dan match ID pada transaksi yang sama; turunkan statistik dari ledger. Simpan DEMO dan LIVE pada file/direktori terisolasi. Batasi histori dengan kebijakan retention yang dapat diubah; jangan membuang kunci dedupe selama masih dibutuhkan untuk sinkronisasi. Jangan simpan kredensial, OTP atau raw response sensitif di file data/log. Tombol export/reset/delete perlu konfirmasi.

## 8. UI/UX dan desain overlay

### 8.1 Visual direction

Premium Esports, original dan tidak menyalin UI resmi game. Default Luxury Gold: dasar charcoal #0B0E16, panel #151925, gold #E9C47E, teks #F4F6FA, muted #A9ADBD, win #52E5A7, lose #FF657B. Pilih font display tegas dan angka tabular yang terbaca; heading ringkas. Gunakan emblem original atau aset resmi yang pengguna berhak gunakan, tanpa menyalin ikon game proprietary tanpa izin.

Hierarki visual: emblem kecil + CURRENT RANK → nama rank/divisi → jumlah stars besar → WIN / LOSE / WR / STREAK → progress target dan baris 12 hasil W/L terakhir (opsional). Last match sebagai banner sementara. Connection stale kecil hanya ketika perlu. Jangan memasukkan tombol, sidebar, watermark demo tersamar, atau background layar padat dalam OBS.

```text
┌─────────────────────────────────────────────────────┐
│ [Emblem]  MYTHICAL GLORY           ★ 78             │
│           Ranked session           +9 stars         │
│  WIN 12     LOSE 03     WR 80%     STREAK 05         │
│  [W W L W W W W]               Target 78/100        │
└─────────────────────────────────────────────────────┘
```

Angka hanya mockup desain; tidak menunjukkan akun nyata.

### 8.2 Tema

| Tema | Accent | Karakter |
|---|---|---|
| Luxury Gold (default) | #E9C47E | Elegan, emas gelap |
| Cyber Neon | #42DCFF | Futuristik cyan |
| Mystic Purple | #BB8DFF | Fantasy ungu |
| Crimson Esports | #FF536B | Merah kompetitif |
| Immortal White | #E6EDFF | Putih silver |
| Emerald Gaming | #52E5AC | Hijau emerald |

Dynamic Theme opsional mengikuti rank aktual melalui mapping yang diverifikasi. Semua tema menjaga keterbacaan teks dan kontras W/L; label tidak hanya bergantung warna.

### 8.3 Layout, resolusi, safe areas

| Preset | Source canvas | Karakter |
|---|---|---|
| Horizontal compact | 800 × 160 | Rank + bintang + W/L/WR |
| Full card | 640 × 340 | Statistik dan histori |
| Vertical card | 360 × 520 | Sidebar sempit |
| Landscape canvas | 1920 × 1080 atau 2560 × 1440 | Widget dapat ditempatkan bebas |
| Portrait canvas | 1080 × 1920 | TikTok/short stream |

Dimensi merupakan preset awal. Canvas OBS transparan (html/body/root background transparent, no margin/scrollbar, pointer-events none pada overlay), panel opacity dapat dikustomisasi. Gunakan responsive design, safe margin 24 px (dapat diubah), skala 25–200%, position x/y dan anchor. Hindari minimap, tombol skill, scoreboard dan elemen inti; preview grid/checkerboard dan sample neutral game area. Jangan asumsikan semua software streaming memiliki browser source.

### 8.4 Dashboard

- Overview: akun, rank, stars, status provider, last sync, statistik sesi, grafik star progression, match history dan target.
- Connection: pilih provider, jalankan diagnostics, connect/reconnect/disconnect; status jelas dan error actionable.
- Session: start/stop/resume/reset, daftar sesi; hanya ranked; filter history; koreksi manual dengan audit, tidak diam-diam mengubah hasil API. Koreksi harus dibedakan dari data verified.
- Overlay Designer: preview live, enam tema, layout, accent/background, skala, opacity, posisi, avatar/nickname, visibilitas rank/stars/W/L/WR/streak/target/history, font, durasi, partikel, simple/standard/cinematic, mute/volume, test/replay per efek; simpan konfigurasi, copy URL.
- DEMO Lab: simulasi WIN, LOSS, bonus, protection, rank up/down, streak dari 1–30+, replay dan reset tanpa menyentuh LIVE; watermark DEMO pada output demo.
- System Logs: error sanitasi, rate limits, history gap, last sync, export diagnostics tanpa token.

## 9. Animation system — spesifikasi visual dan waktu

Efek wajib smooth, cinematic, tidak memakai musik/aset MLBB yang tidak diizinkan, tidak menggunakan flashing agresif. Gunakan transform/opacity, particle cap, reduced motion, audio default mute. Animasi sementara berakhir otomatis dan kembali ke statistik + aura aktif. Jangan menutupi seluruh gameplay; efek dalam widget atau area alert yang dipilih pengguna.

| Event | Efek visual | Durasi default |
|---|---|---:|
| Overlay opened | Fade + slide ringan, emblem settle | 0,5 s |
| Victory | Green glow, banner VICTORY, counter W pop, partikel hijau | 2–3 s |
| Defeat | Red pulse ringan, banner DEFEAT, counter L update | 2 s |
| Star increased | Angka count-up, star pop, sparkle; delta aktual | 0,8 s |
| Star decreased | Count-down, star fade/fragment; delta aktual | 0,8 s |
| Star unchanged | Angka tetap, label faktual jika perlu | 1 s |
| Star protected (confirmed) | Blue shield + bintang utuh | 2 s |
| Star bonus (confirmed) | Multi-star sparkle | 2 s |
| Rank up | Emblem crossfade, golden radial burst, RANK UP | 5 s |
| Rank down | Emblem crossfade, dim red aura | 2,5 s |
| Target achieved | Confetti original, target badge, banner | 4 s |
| Lose streak 3/5+ | Red outline, subtle warning, tidak merendahkan pengguna | 2 s |
| Ambient | Floating emblem, golden shimmer, subtle glow | Loop ringan |
| Match history | W/L chip slide-in | 0,3 s |
| Progress bar | Interpolasi menuju nilai aktual, bukan prediksi | 0,6 s |
| API disconnected | Status icon/text; statistik terakhir tetap | 0,3 s |

### 9.1 Dynamic Win Streak — 13 milestone

Nama efek adalah branding original overlay, bukan nama tier resmi game. Pada WIN pertama yang mencapai milestone, tampilkan angka streak aktual dengan headline, intro, burst, hold dan fade. Durasi mencakup semua fase; gunakan event spesifik agar sekali putar.

| Threshold | Nama | Animasi unik | Accent | Durasi | SFX original |
|---:|---|---|---|---:|---|
| 1 | FIRST VICTORY | Star pop + green halo | #55E5A5 | 2 s | Soft victory chime |
| 2 | DOUBLE WIN | Dua gelombang energi cyan yang bertemu | #62DFFF | 2,5 s | Double electric chime |
| 3 | TRIPLE WIN | Tiga bara menyala membentuk fire ring | #FFAD45 | 3 s | Fire ignition |
| 4 | UNSTOPPABLE | Fire slash + empat kilat pendek | #FF7545 | 3 s | Electric impact |
| 5 | DOMINATING | Fire burst merah, border menyala dan bara | #FF5368 | 4 s | Cinematic impact |
| 6 | MONSTER STREAK | Vortex ungu, orb energi berputar | #BE8AFF | 4 s | Deep pulse |
| 7 | GODLIKE | Petir emas, beam dan halo | #FFD36C | 4 s | Thunder strike |
| 8 | LEGENDARY | Mahkota emas terbentuk, ray burst | #FFDD91 | 5 s | Crown chime |
| 10 | MYTHICAL RAMPAGE | Naga api original mengitari panel, fire trail | #FF6464 | 5 s | Dragon roar |
| 15 | IMMORTAL FORCE | Sayap energi, kristal dan petir biru-putih | #B0DFFF | 6 s | Crystal impact |
| 20 | BEYOND GODLIKE | Portal kosmik, orbit bintang dan meteor | #DF9AFF | 6 s | Cosmic explosion |
| 25 | ABSOLUTE DOMINATION | Mahkota kerajaan, naga emas, gold rain | #FFE2A0 | 7 s | Royal fanfare |
| 30 | THE UNDEFEATED | Celestial burst, iridescent halo, starfield | #FFFFFF | 8 s | Celestial impact |

Pada streak 9, 11–14, 16–19, 21–24, 26–29, 31+ gunakan Victory biasa dan aura terakhir; angka tetap jumlah sebenarnya (contoh 31, bukan 30). Jangan memainkan ulang milestone pada setiap win di tier yang sama. Milestone boleh dicapai kembali setelah streak terputus. Semua efek naga, sayap dan mahkota perlu aset Lottie original/berlisensi atau fallback CSS/partikel original; bukan aset bawaan game.

### 9.2 Persistent aura

| Streak | Aura yang bertahan setelah animasi |
|---|---|
| 0–2 | Normal theme |
| 3–4 | Orange glowing border |
| 5–6 | Animated fire border |
| 7–9 | Golden lightning aura |
| 10–14 | Dragon fire aura |
| 15–19 | Immortal crystal aura |
| 20–24 | Cosmic galaxy aura |
| 25–29 | Royal golden aura |
| 30+ | Celestial rainbow aura (subtle) |

Aura harus berasal dari state, bukan hanya event, sehingga benar setelah refresh/reconnect. Saat LOSS, hilangkan aura lama dan reset streak menjadi 0. Aura tidak perlu audio loop. Mode economy / reduced motion mengganti loop dengan border static.

### 9.3 Streak broken

Gunakan previousWinStreak sebelum reset; tampilkan angka sebelumnya, bukan angka 0. Jika sebelumnya 0, Defeat biasa.

| Previous streak | Title | Efek | Durasi |
|---|---|---|---:|
| 1–2 | DEFEAT | Red fade | 2 s |
| 3–4 | FLAME EXTINGUISHED | Api meredup | 2 s |
| 5–7 | STREAK BROKEN | Ring retak, bara padam | 3 s |
| 8–9 | LEGENDARY FALLEN | Crown fade dan gold dust turun | 3 s |
| 10–14 | RAMPAGE ENDED | Naga menghilang menjadi bara | 3,5 s |
| 15–19 | IMMORTAL FALLEN | Kristal terfragmentasi | 4 s |
| 20–24 | GODLIKE SHUTDOWN | Portal mengecil, starfield fade | 4 s |
| 25–29 | KINGDOM FALLEN | Mahkota menjadi partikel | 4 s |
| 30+ | END OF AN ERA | Halo celestial memudar | 4,5 s |

Audio original soft glass break/bass impact opsional; jangan berlebihan. Defeat tetap dihitung tepat sekali walaupun bintang tidak berkurang.

### 9.4 Orchestration, timing, dedupe

- Data HUD diperbarui segera setelah accepted snapshot. Animasi bukan sumber perubahan statistik.
- Event baru yang live dipilih: rank change/target achieved, milestone win atau broken streak, Victory/Defeat dasar, star delta. Gabungkan efek yang berkaitan menjadi satu timeline; rank change dan milestone dapat menjadi dua fase yang dibatasi total waktu (default maksimum 10 s; efek sekunder disederhanakan).
- Jangan menjalankan banyak layar cinematic bersamaan. Antrian maksimal 3; state terbaru selalu menang. Jika banyak hasil datang karena backfill/reconnect, proses ledger kronologis tetapi tampilkan satu ringkasan terbaru tanpa replay animasi lama; persistent aura tetap berdasarkan state akhir.
- Identitas efek deterministik dari sessionId + matchId/observed revision + effect kind; unique event ID, sequence dan timestamp. Client simpan recent played IDs terbatas per sesi, dedupe ketika reconnect, jangan memutar snapshot.
- Socket reconnect/initial load hanya render snapshot + aura (tanpa replay, audio atau confetti), kecuali pengguna menekan test/replay melalui designer. Preview event tidak dikirim ke LIVE kecuali user secara eksplisit menggunakan test pada overlay dengan label TEST.
- Jika LOSS saat aura/efek win masih berjalan, batalkan efek yang sudah tidak relevan. Cleanup GSAP timelines, timers, Lottie dan particle instances ketika selesai/unmount.
- Prefers-reduced-motion dan economy: tanpa efek getar/flashes/partikel berat, gunakan opacity/label statis. Durasi, sound dan intensity configurable.

### 9.5 Sound effects

Gunakan Howler.js, preload asset lokal, one-shot, master volume 0–100%, mute default, pisahkan sound bus dari UI. Victory chime, fire ignition, cinematic impact, thunder, dragon roar, crystal, cosmic, fanfare, celestial, broken; gunakan sound original/berlisensi yang mengizinkan streaming. Tidak mengambil sound game atau lagu proprietary. Jika browser autoplay/audio diblokir, overlay visual tetap bekerja; tampilkan panduan aktivasi audio di OBS. Hindari clipping, overlapping audio, dan double sound.

## 10. Konfigurasi JSON

Contoh `config/streak-effects.json` lengkap untuk milestone, aura, broken, dan kontrol efek. Semua file referensi audio/Lottie merupakan nama aset yang harus dibuat/dilisensikan; fallback aman jika belum tersedia.

```json
{
  "version": 1,
  "enabled": true,
  "soundEnabled": false,
  "volume": 0.5,
  "persistentAura": true,
  "maxConcurrentEffects": 1,
  "maxQueue": 3,
  "maxTimelineMs": 10000,
  "tiers": [
    {"threshold":1,"title":"FIRST VICTORY","animation":"star_halo","color":"#55E5A5","durationMs":2000,"sound":"victory_chime.mp3"},
    {"threshold":2,"title":"DOUBLE WIN","animation":"double_wave","color":"#62DFFF","durationMs":2500,"sound":"double_chime.mp3"},
    {"threshold":3,"title":"TRIPLE WIN","animation":"fire_ring","color":"#FFAD45","durationMs":3000,"sound":"fire_ignition.mp3"},
    {"threshold":4,"title":"UNSTOPPABLE","animation":"fire_lightning","color":"#FF7545","durationMs":3000,"sound":"electric_impact.mp3"},
    {"threshold":5,"title":"DOMINATING","animation":"fire_burst","color":"#FF5368","durationMs":4000,"sound":"cinematic_impact.mp3"},
    {"threshold":6,"title":"MONSTER STREAK","animation":"purple_vortex","color":"#BE8AFF","durationMs":4000,"sound":"deep_pulse.mp3"},
    {"threshold":7,"title":"GODLIKE","animation":"gold_lightning","color":"#FFD36C","durationMs":4000,"sound":"thunder.mp3"},
    {"threshold":8,"title":"LEGENDARY","animation":"gold_crown","color":"#FFDD91","durationMs":5000,"sound":"crown_chime.mp3"},
    {"threshold":10,"title":"MYTHICAL RAMPAGE","animation":"dragon_fire","color":"#FF6464","durationMs":5000,"sound":"dragon_roar.mp3"},
    {"threshold":15,"title":"IMMORTAL FORCE","animation":"crystal_wings","color":"#B0DFFF","durationMs":6000,"sound":"crystal_impact.mp3"},
    {"threshold":20,"title":"BEYOND GODLIKE","animation":"cosmic_portal","color":"#DF9AFF","durationMs":6000,"sound":"cosmic_explosion.mp3"},
    {"threshold":25,"title":"ABSOLUTE DOMINATION","animation":"royal_dragon","color":"#FFE2A0","durationMs":7000,"sound":"royal_fanfare.mp3"},
    {"threshold":30,"title":"THE UNDEFEATED","animation":"celestial_burst","color":"#FFFFFF","durationMs":8000,"sound":"celestial_impact.mp3"}
  ],
  "auras": [
    {"min":0,"effect":"normal"},
    {"min":3,"effect":"orange_glow"},
    {"min":5,"effect":"fire_border"},
    {"min":7,"effect":"gold_lightning"},
    {"min":10,"effect":"dragon_fire"},
    {"min":15,"effect":"crystal"},
    {"min":20,"effect":"galaxy"},
    {"min":25,"effect":"royal_gold"},
    {"min":30,"effect":"celestial"}
  ],
  "broken": [
    {"minPrevious":1,"title":"DEFEAT","animation":"red_fade","durationMs":2000},
    {"minPrevious":3,"title":"FLAME EXTINGUISHED","animation":"fire_fade","durationMs":2000},
    {"minPrevious":5,"title":"STREAK BROKEN","animation":"ring_break","durationMs":3000},
    {"minPrevious":8,"title":"LEGENDARY FALLEN","animation":"crown_fade","durationMs":3000},
    {"minPrevious":10,"title":"RAMPAGE ENDED","animation":"dragon_fade","durationMs":3500},
    {"minPrevious":15,"title":"IMMORTAL FALLEN","animation":"crystal_break","durationMs":4000},
    {"minPrevious":20,"title":"GODLIKE SHUTDOWN","animation":"portal_close","durationMs":4000},
    {"minPrevious":25,"title":"KINGDOM FALLEN","animation":"royal_dust","durationMs":4000},
    {"minPrevious":30,"title":"END OF AN ERA","animation":"celestial_fade","durationMs":4500}
  ]
}
```

Pilih milestone dengan exact threshold; pilih aura dan broken dengan threshold terbesar yang <= streak relevan. Validasi threshold unik/urut, duration, color, asset path lokal allowlisted, volume/range.

Contoh `data/overlay.json`:

```json
{
  "theme": "luxury-gold",
  "dynamicTheme": false,
  "layout": "horizontal-compact",
  "canvas": {"width": 800, "height": 160},
  "anchor": "top-left",
  "position": {"x": 0, "y": 0},
  "scale": 1,
  "opacity": 0.95,
  "background": "glass",
  "accent": "#E9C47E",
  "font": "default",
  "visible": {"rank":true,"emblem":true,"stars":true,"nickname":false,"avatar":false,"wins":true,"losses":true,"winRate":true,"streak":true,"history":false,"target":false},
  "animation": {"enabled":true,"persistentAura":true,"preset":"standard","particleIntensity":0.6,"reducedMotion":false},
  "audio": {"enabled":false,"volume":0.5}
}
```

## 11. Internal API dan Socket.IO

Semua endpoint di bawah adalah **API internal yang akan dibangun**, bukan endpoint MLBB. Dashboard mutation memerlukan otorisasi lokal; overlay mendapatkan read-only snapshot yang sudah disanitasi.

| Method | Route internal | Kegunaan |
|---|---|---|
| GET | /api/health | Health backend |
| GET | /api/status | Mode, provider status, last sync |
| POST | /api/provider/connect | Mulai mekanisme koneksi sah |
| POST | /api/provider/disconnect | Cabut akses lokal |
| POST | /api/sync | Trigger sync (rate limited) |
| GET | /api/player | Rank/profile snapshot |
| GET | /api/session/current | Statistik sesi |
| POST | /api/session/start | Baseline dan mulai sesi |
| POST | /api/session/stop | Akhiri sesi |
| POST | /api/session/resume | Resume sesi yang dapat dilanjutkan |
| POST | /api/session/reset | Sesi baru dengan konfirmasi |
| GET | /api/matches | Histori dengan pagination/filter |
| PATCH | /api/matches/:id/correction | Koreksi audited, jika diaktifkan |
| GET | /api/overlay/settings | Config overlay |
| PUT | /api/overlay/settings | Simpan config valid |
| GET | /api/overlay/snapshot | Read-only, sanitized |
| POST | /api/demo/event | Simulasi terisolasi |
| POST | /api/preview/animation | Test animasi |
| GET | /api/export | Export selected session |

Socket.IO namespace/room dipisahkan antara LIVE, DEMO dan preview; jangan memperbolehkan client overlay mengirim perintah hasil pertandingan. Event `state:snapshot` adalah sumber kebenaran UI. Event notifikasi: `player:updated`, `match:victory`, `match:defeat`, `star:increased`, `star:decreased`, `star:protected`, `star:bonus`, `rank:up`, `rank:down`, `streak:updated`, `streak:milestone`, `streak:broken`, `target:achieved`, `session:reset`, `overlay:updated`, `api:disconnected`, `api:reconnected`. Kirim satu event animasi komposit per transaksi, bukan memulai timeline dari seluruh notifikasi.

Contoh envelope internal (DEMO):

```json
{
  "type": "animation:play",
  "eventId": "demo-session-01:match-005:streak-milestone",
  "revision": 42,
  "mode": "DEMO",
  "sessionId": "demo-session-01",
  "matchId": "match-005",
  "occurredAt": "2026-12-28T00:00:00Z",
  "catchUp": false,
  "payload": {
    "effect": "fire_burst",
    "title": "DOMINATING",
    "result": "WIN",
    "previousWinStreak": 4,
    "winStreak": 5,
    "durationMs": 4000,
    "starDelta": 1
  }
}
```

Snapshot berisi revision, mode, player, session counters/WR, current streak, target, last 12 matches, connection status, updatedAt, dan overlay config publik. Jika revision lebih lama, abaikan; jika ada gap/event tanpa snapshot yang sesuai, minta snapshot terbaru tanpa replay. Server authoritative.

## 12. Struktur folder yang wajib

```text
mlbb-rank-tracker/
├── package.json                 # npm workspaces
├── package-lock.json
├── PRD.md
├── README.md
├── .env.example
├── .gitignore
├── install.bat
├── start.bat
├── shared/
│   ├── src/types.ts
│   └── src/schemas.ts
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── server.ts
│   │   ├── config.ts
│   │   ├── providers/
│   │   │   ├── provider.interface.ts
│   │   │   ├── mock.provider.ts
│   │   │   └── authorized.provider.ts # hanya setelah GO
│   │   ├── routes/
│   │   ├── middleware/
│   │   ├── services/
│   │   │   ├── sync.service.ts
│   │   │   ├── match.service.ts
│   │   │   ├── statistics.service.ts
│   │   │   ├── session.service.ts
│   │   │   ├── storage.service.ts
│   │   │   └── animation-event.service.ts
│   │   └── socket/
│   ├── config/
│   │   ├── streak-effects.json
│   │   └── rank-rules.json
│   ├── data/                    # runtime ignored; demo/live separate
│   └── tests/
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   ├── src/
│   │   ├── pages/               # Dashboard, Designer, History, Demo, Overlay
│   │   ├── components/
│   │   │   ├── RankCard.tsx
│   │   │   ├── StarCounter.tsx
│   │   │   ├── WinLoseCounter.tsx
│   │   │   ├── MatchHistory.tsx
│   │   │   └── TargetProgress.tsx
│   │   ├── overlay/             # layout + HUD
│   │   ├── animations/
│   │   │   ├── AnimationOrchestrator.tsx
│   │   │   ├── Victory.tsx
│   │   │   ├── Defeat.tsx
│   │   │   ├── RankChange.tsx
│   │   │   ├── StarEffects.tsx
│   │   │   ├── StreakMilestone.tsx
│   │   │   ├── StreakBroken.tsx
│   │   │   ├── PersistentAura.tsx
│   │   │   └── Particles.tsx
│   │   ├── themes/
│   │   ├── hooks/
│   │   └── services/            # REST, socket, audio
│   └── public/assets/
│       ├── ranks/               # original/authorized
│       ├── lottie/
│       ├── sounds/
│       └── fonts/
├── tests/e2e/
└── docs/
    ├── API_FEASIBILITY.md
    ├── OBS_SETUP.md
    └── ASSET_LICENSES.md
```

Tidak boleh ada folder prisma/, schema.prisma atau dependency database server.

## 13. Instalasi dan OBS integration

Target: `npm install`, `npm run dev`, atau double click `install.bat` sekali dan `start.bat` berikutnya. Sediakan `npm run build`, `npm start`, `npm test`, `npm run typecheck`, `npm run lint`. Launcher menggunakan working directory sesuai lokasi script, memeriksa Node.js dan dependency, tidak menutup error sebelum pengguna bisa membaca.

Development: Vite http://localhost:5173 dan backend http://localhost:3001 (Vite proxy untuk /api dan /socket.io). Production lokal: Express menyajikan frontend dist dan API pada http://127.0.0.1:3001; gunakan satu origin. Port dapat dikonfigurasi.

| Route UI produksi | Fungsi |
|---|---|
| /dashboard | Pusat kontrol |
| /designer | Custom overlay |
| /history | Histori |
| /demo | Simulator |
| /overlay | Full/default |
| /overlay/compact | Compact horizontal |
| /overlay/vertical | Vertical |
| /overlay/demo | Output DEMO dengan watermark |

Langkah OBS:
1. Jalankan aplikasi lokal, pilih mode, start session.
2. Buka Designer, pilih preset dan copy URL overlay yang diberikan aplikasi (mis. http://127.0.0.1:3001/overlay/compact).
3. OBS → Sources → tambah Browser Source → masukkan URL serta Width/Height sesuai preset.
4. Pastikan transparansi, atur transform dan posisi agar tidak menutupi gameplay. Gunakan 30/60 FPS sesuai kemampuan perangkat; tes audio melalui audio mixer jika diaktifkan.
5. Tes Victory, Defeat, milestone 5/10/30, persistent aura dan reconnect memakai DEMO terlebih dahulu. Periksa perubahan data tanpa reload.
6. LIVE hanya setelah provider benar-benar tervalidasi. Harus tetap bekerja saat scene berubah/reconnect tanpa mengulang animasi lama.

Streamlabs dan TikTok Live Studio bersifat kompatibilitas target, bukan jaminan; uji versi yang digunakan streamer dan dukungan browser source. Bila tidak tersedia, laporkan batasan.

## 14. Keamanan, privasi dan kepatuhan

- Default bind ke 127.0.0.1; jangan expose ke internet/LAN tanpa konfigurasi dan autentikasi tambahan. Same-origin, allowlist Origin, CSRF protection untuk mutasi, batas payload, rate limiting dan validasi input.
- Dashboard mengontrol sesi lewat otorisasi lokal; overlay read-only, tidak berisi rahasia, tidak punya akses mutasi. Jika URL publik/token overlay dibutuhkan di masa depan, gunakan read-only scoped token terpisah, dapat direvoke; jangan pakai token akun MLBB.
- Secret provider disimpan di backend (OS credential store bila tersedia; konfigurasi lokal dengan permission terbatas), tidak di localStorage, browser output, source map, query string, JSON publik, log atau Git.
- Jangan meminta password akun MLBB melalui aplikasi ini atau layanan yang tidak resmi; jangan menyimpan kode verifikasi. Otorisasi hanya via flow tepercaya yang disetujui provider/user.
- Redaksi token, email, cookie dan PII pada log; jangan menyimpan raw API payload kecuali sudah disanitasi untuk pengujian. Terapkan disconnect/delete dan retention.
- Validasi nickname sebagai string teks (escape, tanpa innerHTML), URL avatar HTTPS allowlist, local asset path tanpa traversal. Tidak menjalankan script/HTML dari respons API.
- Tidak melakukan bypass, packet interception, memory injection, emulator automation atau scraping tanpa izin.
- Cek terms dan izin provider, serta lisensi ikon/font/audio/Lottie. Catat sumber/lisensi di ASSET_LICENSES.md; fallback aset original CSS/shape jika izin tidak ada.
- Jangan menjanjikan afiliasi resmi Moonton. Pengguna mempunyai kontrol atas info profil yang ditampilkan di stream.

## 15. Non-functional requirements (target, belum diuji)

| Metrik | Kriteria |
|---|---|
| Akurasi pengolahan hasil | 100% terhadap dataset fixtures terverifikasi; tidak ada tebakan |
| Duplicate counting | 0 untuk repeated polling/reconnect/restart dalam pengujian |
| Latensi lokal | p95 <= 500 ms dari commit valid ke snapshot diterima overlay |
| Latensi MLBB | Ukur API publication delay + polling; tidak dijamin oleh aplikasi |
| Polling | Default 30 s jika diizinkan; tidak overlap, mematuhi limit |
| Overlay | Target 60 FPS standard pada PC uji; economy 30 FPS |
| Memory | Target < 1 GB tambahan untuk aplikasi (di luar OBS/game); ukur nyata |
| Durabilitas | Restart/recovery tidak kehilangan committed matches |
| Offline | Last-known-good + stale status, bukan data palsu |
| Compatibility | Windows 10/11 + OBS Browser Source yang diuji |
| Accessibility | Kontras terbaca, reduced motion, warna bukan satu-satunya indikator |
| Internet | Dibutuhkan untuk LIVE API; DEMO lokal dapat berjalan tanpa internet setelah aset terpasang |

Benchmark dengan OBS + gameplay pada perangkat target; catat spesifikasi CPU/RAM, resolusi, preset, fps, frame time dan memory. Jika target gagal, optimasi partikel, batching, preload dan lazy loading sebelum rilis.

## 16. Testing dan acceptance criteria

Gunakan unit, integration, contract tests (dengan fixture anonim), E2E browser dan uji manual OBS. Semua baris harus memiliki bukti (test report/log/screenshot yang sesuai); jangan menandai lulus sebelum diuji.

| ID | Skenario | Expected result |
|---|---|---|
| AC-01 | Provider belum terverifikasi | LIVE disabled/UNAVAILABLE; DEMO jelas |
| AC-02 | Koneksi API sah dan lengkap | Profil/rank/stars cocok dengan akun aktual |
| AC-03 | Start session dengan historical matches | W/L = 0, histori lama tidak dihitung |
| AC-04 | Ranked WIN baru | W +1, winStreak +1, visual tepat sekali |
| AC-05 | Ranked LOSS baru | L +1, winStreak reset, loseStreak +1 |
| AC-06 | LOSS dengan stars tetap & flag protection | Defeat + protection animation; stars tetap |
| AC-07 | LOSS dengan stars tetap tanpa flag | Tidak menyebut protection |
| AC-08 | WIN dengan bonus stars | Stars sesuai API, bonus hanya jika terkonfirmasi |
| AC-09 | Remake/Classic/Brawl/unknown | Tidak mengubah statistik Ranked |
| AC-10 | Match ID sama pada 5 poll + restart | Tercatat satu kali |
| AC-11 | Banyak halaman history/out-of-order | Backfill, urut dan recompute; tidak double |
| AC-12 | History gap tak pulih | PARTIAL; streak ditandai provisional |
| AC-13 | Delayed/missing rank | Stale/null, tidak menebak |
| AC-14 | Rank promotion/demotion | Tampilan mengikuti rank eksplisit |
| AC-15 | Season berubah | Baseline baru diperlukan; tidak dihitung sebagai LOSS |
| AC-16 | Fixture 12 W, 3 L | 15 match, WR 80%, streak mengikuti urutan |
| AC-17 | Tidak ada match | WR “—”, wins/losses 0 |
| AC-18 | Win streak 1,2,3,4,5,6,7,8,10,15,20,25,30 | Semua 13 efek unik dan durasi sesuai konfigurasi |
| AC-19 | Win streak 9,11,14,31 | Victory biasa, aura terakhir, angka aktual |
| AC-20 | LOSS setelah 3/5/8/10/15/20/25/30 wins | Broken effect sesuai previous streak, aura reset |
| AC-21 | Rank up + milestone bersamaan | Timeline terkoordinasi, tidak overlap |
| AC-22 | Reconnect/reload overlay | Snapshot+aura benar, tidak replay alert |
| AC-23 | API 429/500/401/offline | Backoff/auth state/last-known-good; no fabrication |
| AC-24 | Crash saat penyimpanan | State lama/baru konsisten, backup valid |
| AC-25 | DEMO test/replay | Tidak mengubah state LIVE |
| AC-26 | Theme/layout/scale/opacity/visibility | Preview dan OBS mengikuti perubahan |
| AC-27 | Audio mute/volume/reduced motion | Berfungsi, tidak mengganggu gameplay |
| AC-28 | OBS horizontal/vertical/portrait | Transparan, readable, tanpa scrollbars |
| AC-29 | Untrusted nickname dan request mutation | Aman, overlay read-only, rahasia tidak bocor |
| AC-30 | Restart dan session resume | Statistik, baseline dan dedupe tetap benar |
| AC-31 | Target tercapai dan refresh | Efek sekali; progress tetap benar |
| AC-32 | Test build/launcher Windows | Instalasi dan start berhasil dengan instruksi README |
| AC-33 | Benchmark | Catat hasil aktual terhadap target NFR |

Fixture minimal tambahan: win 30 berturut-turut; loss setelah milestone; loss kemudian menang ulang threshold; star protection; bonus; rank/divisi berubah; match final telat; 2+ match satu poll; API malformed; penyimpanan corrupt; audio asset hilang; theme changed saat animasi; snapshot revision lama.

## 17. Roadmap implementasi

| Tahap | Deliverable | Exit gate |
|---|---|---|
| 0 | API feasibility report | GO/NO-GO eksplisit, tanpa menebak endpoint |
| 1 | Monorepo, shared types, Zod, scripts, fixture DEMO | Install/typecheck/test berjalan |
| 2 | JSON repository, match ledger, statistical engine, session baseline | Dedupe/restart/boundary tests lulus |
| 3 | Adapter provider, scheduler, error handling | LIVE hanya jika Phase 0 GO |
| 4 | Express internal API, Socket.IO snapshot/events | Reconnect dan revision tests |
| 5 | HUD, enam tema, layout transparan | Responsive/OBS preview |
| 6 | Animation orchestrator, semua 13 milestone, aura, broken, audio | Demo semua efek dan reduced motion |
| 7 | Dashboard, Designer, history, target, audit dan export | Alur end-to-end tanpa input hasil manual pada LIVE |
| 8 | OBS testing, security, benchmark, bugfix | Acceptance report dengan bukti |
| 9 | Build produksi, Windows launcher, README | User setup ulang berhasil |

## 18. Instruksi eksplisit untuk coding agent

1. Perlakukan dokumen ini sebagai kontrak produk. Baca semua requirement sebelum coding; buat checklist AC-01–33 dan implementasi incremental.
2. Jangan instal Prisma atau membuat schema.prisma; jangan mengganti JSON dengan database lain tanpa persetujuan user. Node + Express + React Vite TypeScript saja sebagai pondasi.
3. Lakukan Phase 0 sebelum mengklaim LIVE. Jika API sah tidak tersedia, implementasikan MockProvider, adapter interface, status UNAVAILABLE dan UI DEMO, dokumentasikan blocker. Jangan membuat respons API palsu pada LIVE atau menyebut fixture sebagai data riil.
4. Tulis unit test untuk statistik, milestone resolver, broken resolver, rank/protection, boundaries, delayed data, dedupe, JSON recovery; baru hubungkan UI.
5. Buat konfigurasi lengkap 13 milestone dan 9 band aura/broken; efek bukan sekadar perubahan warna: gunakan sequence, motion, bentuk dan partikel yang berbeda. Aset asli/berlisensi; fallback jika asset hilang.
6. Jaga dashboard dan overlay terpisah. Overlay bersih, transparan, no interactive controls, tidak menampilkan API token.
7. Buat animasi berbasis event yang idempotent, snapshot-driven aura, cleanup, cap partikel, replay hanya di preview. Pertahankan state aktual walau efek tertinggal.
8. Implementasikan error handling yang jelas; jangan swallow exception. Buat logs yang disanitasi serta test provider failure. Jangan menyertakan secret dalam .env.example.
9. Pastikan scripts npm root dapat menjalankan dev, build, start, lint, typecheck dan test. Build production satu origin; bat launcher dengan error message.
10. Uji dengan fixture dan OBS; laporkan hasil nyata, bukan klaim akurasi/performa yang belum diukur. Dokumentasikan bagian yang belum didukung API, video source atau lisensi aset.
11. Jangan memperluas scope ke OCR, capture, database server atau cloud tanpa persetujuan user.
12. Serahkan source code, dokumentasi API feasibility, OBS setup, lisensi aset, testing report dan instruksi setup. Jangan menyebut rilis final berhasil sampai kriteria yang relevan benar-benar lulus.

## 19. Definition of done dan keputusan final

**Aplikasi DEMO selesai** jika seluruh fitur simulasi, JSON storage, tema, statistik, 13 milestone, aura, broken, safety/mute dan OBS dapat diuji secara lokal.

**Aplikasi LIVE selesai** hanya jika integrasi sah dengan provider benar-benar berjalan, data rank/bintang dan riwayat aktual telah divalidasi, tracking WIN/LOSS otomatis tanpa duplikasi, dan acceptance criteria LIVE lulus. Jika API tidak memenuhi syarat, serahkan demo yang jujur dengan status NO-GO dan jelaskan kebutuhan akses resmi; jangan menyebut sistem otomatis aktual telah berhasil.

Keputusan desain yang diambil: Luxury Gold default, sound default mute, polling awal 30 detik bersyarat, satu instance writer dengan JSON authoritative state, session-based streak, local-first satu origin, rank emblem original/authorized, dan milestone celebration sekali per pencapaian. Semua dapat disesuaikan melalui konfigurasi setelah pengujian.

**Hasil yang diharapkan:** streamer menjalankan aplikasi sekali sebelum streaming, menghubungkan akun yang sah, memilih overlay, menambahkan browser source, kemudian statistik Ranked dan animasi merespons data pertandingan secara otomatis tanpa refresh atau input manual setiap match — sejauh kemampuan API yang telah dibuktikan.
