# Tropic Acres 🥥

Game kebun tropis 3D isometrik stylized low-poly untuk browser, Android, dan iOS.
Dibangun dengan Vite + React 18 + TypeScript (strict) + Three.js via `@react-three/fiber` & `@react-three/drei`,
state `zustand`, UI `tailwindcss` + `framer-motion` + `lucide-react`, dan audio 100% sintetis (Web Audio API).

## Menjalankan di browser

```bash
npm install
npm run dev
```

Buka alamat yang tampil di terminal (default `http://localhost:5173`). Karena memakai `--host`,
game juga bisa dibuka dari HP di jaringan Wi-Fi yang sama lewat alamat IP komputer.

Build produksi: `npm run build` (typecheck + build ke folder `dist/`), pratinjau: `npm run preview`.

## Membungkus ke Android & iOS (Capacitor)

`capacitor.config.ts` sudah siap (`appId: com.tropicacres.game`, `appName: Tropic Acres`, `webDir: dist`).

```bash
npm run build
npx cap add android        # sekali saja
npx cap add ios            # sekali saja (butuh macOS + Xcode)
npx cap sync
npx cap open android       # build .apk / .aab dari Android Studio
npx cap open ios           # build .ipa dari Xcode
```

Atau pintasan: `npm run cap:android` / `npm run cap:ios`.

**Kunci mode landscape** (Capacitor tidak mengatur orientasi dari config):

- Android — `android/app/src/main/AndroidManifest.xml`, pada tag `<activity>` utama tambahkan:
  `android:screenOrientation="sensorLandscape"`
- iOS — di Xcode → target App → *General* → *Deployment Info*, centang hanya **Landscape Left** & **Landscape Right**
  (atau di `ios/App/App/Info.plist` isi `UISupportedInterfaceOrientations` dengan
  `UIInterfaceOrientationLandscapeLeft` dan `UIInterfaceOrientationLandscapeRight`).

## Kontrol

| Perangkat | Gerak | Aksi | Kamera |
|---|---|---|---|
| Ponsel/tablet | Joystick kiri bawah, atau ketuk tanah (Tap-to-Move A*) | Tombol aksi besar kanan bawah | Pinch untuk zoom, tombol putar 90° di kanan |
| Komputer | WASD / panah, atau klik tanah | Spasi, F, atau Enter (tahan Spasi untuk menyiram) | Q / E putar 90°, scroll atau +/- untuk zoom |

Esc membuka menu Jeda. Catatan: spesifikasi awal memakai tombol `E` untuk putar kamera sekaligus aksi;
di sini `E` dipakai untuk kamera dan aksi dipindah ke Spasi/F/Enter agar tidak bentrok.
Mode kontrol (Joystick + Ketuk / Joystick saja / Ketuk saja) bisa diganti di Pengaturan.

## Struktur proyek

```
src/
  types/game.ts              Kontrak TypeScript (FarmData sparse JSON, Crop, NPC, Tutorial, Settings)
  data/catalog.ts            9 tanaman, katalog dekor, 4 level pagar, tata letak peta, 3 kebun komunitas
  store/useGameStore.ts      Zustand store terpusat + auto-save debounced
  services/FarmApiService.ts Penyimpanan async (localStorage) + ekspor/impor kode Base64
  systems/
    GridOccupancy.ts         Matriks collision Uint8Array(1600) + pathfinder A*
    SoundEngine.ts           BGM tropis & SFX sintetis
    Wilderness.ts            Hutan liar deterministik (seed + sel yang sudah dibersihkan)
    CropMath.ts              Rumus pertumbuhan berbasis timestamp
    Interactions.ts          Penentu Tombol Aksi Kontekstual (radius 1.8)
    NpcPaths.ts              Lintasan pelanggan berbasis waktu
    GameLoops.ts             Loop interval (interaksi, NPC, sprinkler) + keyboard
    runtime.ts, FarmIndex.ts State transien per-frame & indeks sel
  world/                     Semua komponen 3D (lihat nama file sesuai brief) + Particles, ModelSlot
  ui/                        Main Menu, HUD, Dekor, Visit, Tutorial, Pengaturan, Cara Bermain, Jeda
```

### Invariant performa yang dijaga

- Tidak ada `setState` di dalam `useFrame`. Posisi pemain, kamera, partikel, ayunan tanaman, NPC, dan pagar
  bergeser memakai ref `THREE.Object3D` + `useGameStore.getState()`; update React hanya terjadi dari aksi/interval.
- Collision O(1) tanpa physics engine. Dinding rumah dimodelkan sebagai sisi sel yang diblokir sehingga interior bisa dimasuki.
- Satu `useFrame` saja (`systems/FrameBus.ts` → `FrameDriver`); komponen mendaftar lewat `useFrameTask(fn, urutan)`.
- Semua tanaman = 1 `BatchedMesh` (multi-draw). Dekorasi + jalan setapak dipanggang ke 1 mesh. Pagar = 2 `InstancedMesh`.
  Rintangan & hutan luar dipanggang per potongan wilayah (frustum culling per potongan).
- Mesh prosedural digabung per vertex-color; segitiga yang tak pernah terlihat dari kamera isometrik dibuang (`stripHidden`).
- Kualitas grafis: DPR 0,75 / 0,9 / 1,25 (Rendah / Sedang / Tinggi) + DPR adaptif; bayangan real-time hanya di Tinggi.

## Mengganti model dengan file .glb

Lihat `public/models/README.md`. Daftarkan file di `public/models/manifest.json`; jika gagal dimuat,
game otomatis kembali ke mesh prosedural.

## Menyambungkan ke backend (Supabase / Laravel)

Semua pemanggil memakai Promise dari `FarmApiService`. Buat objek yang memenuhi interface `KeyValueBackend`
(`get`, `set`, `remove` — misalnya `fetch` ke endpoint REST Laravel atau tabel Supabase) lalu panggil
`FarmApiService.useBackend(objekBaru)` saat aplikasi dimulai.

## Format data kebun (sparse JSON)

Hanya objek aktif yang disimpan di `gridObjects`. Hutan liar disimpan sebagai `seed` + `clearedCells`
(sel yang sudah dibersihkan), sehingga satu kebun utuh biasanya di bawah 1–3 KB dan kode kebun (`TA1:…`)
mudah dibagikan ke teman.

## Versi 1.1 — Pasar Kota, Siklus Hari & Progresi

- **Siklus hari 06:00–20:00:** jam di HUD (±10 menit in-game per 4,5 detik). Jam berhenti saat menu, jeda, modal toko/riset, atau tutorial.
  Kios BUKA 06:00–19:00; pelanggan hanya datang bila kios dibuka **dan** ada stok panen.
- **Riset Pasar (📊):** 2 komoditas tren hari ini (harga jual ×1,5) + prediksi besok, hanya dari benih yang sudah terbuka.
- **Motor & Distrik Pasar Kota:** motor di samping gerbang membawa petani ke kota tanpa memuat ulang Canvas.
  Ada Toko Benih, Bengkel & Pelatihan Tani, serta toko ikan, mainan, butik, dan kedai roti dengan warga yang berjalan.
- **Tanam = geser bolak-balik, Siram = tekan & tahan.** Keduanya dipercepat lewat upgrade di Bengkel (Lv. 1–5),
  bersama Kecepatan Jalan dan Kapasitas Gembor (6 → 30).
- **Level 1–5 & EXP:** benih terbuka bertahap (Lv. 1 Wortel & Tomat → Lv. 5 Kelapa, termasuk Jeruk & Apel baru),
  Rekap Harian saat tidur dengan bonus EXP, dan modal Naik Level berisi hadiah koin + 2 benih gratis.
- **Tutorial 8 langkah** yang mencakup semua fitur di atas.
- **Save lama tetap aman:** data v1.0 otomatis dimigrasikan (level & EXP diperkirakan dari riwayat penjualan,
  kapasitas ember 10 dipertahankan, jam dikonversi dari `timeOfDay`).

### Optimasi performa v1.1
- Label dunia (teks mengambang, balon pesanan, label harga) memakai satu proyektor DOM, bukan `<Html>` per label.
- Langganan Zustand granular + `React.memo` pada pagar, bangunan, tanah, rintangan, dan scene kota.
- Pool partikel 128 instance; hanya partikel hidup yang diperbarui.
- Bayangan hanya dari petani, rumah, kios, pohon buah, dan motor; objek statis `matrixAutoUpdate = false`.
- Geometri tanaman dibangun lebih awal saat idle; tahan-siram & geser-tanam berjalan di luar `useFrame` tanpa setState per frame.

## Versi 1.2 — Bedah Performa

Diukur dengan overlay **Tampilkan FPS & Draw Calls** (Pengaturan, default ON) pada kualitas Sedang:

| Tampilan | Draw calls (v1.1 → v1.2) | Triangles (v1.1 → v1.2) |
|---|---|---|
| Kebun awal | 83 → 54 | 232k → 51k |
| Kebun Lv. 2 | 77 → 54 | 230k → 56k |
| Distrik Pasar Kota | 71 → 23 | 22k → 20k |
| Visit "Taman Kelapa Bali" (kebun padat) | 161 → 70 | 244k → 85k |
| Diorama Main Menu (kamera lebar) | 159 → 72 | 238k → 77k |

Perubahan utama:
- Semua material scene memakai `MeshLambertMaterial` (partikel & efek: `MeshBasicMaterial`).
- Shadow map real-time hanya di mode Tinggi (512px). Rendah/Sedang memakai blob shadow: 1 `InstancedMesh` untuk petani, NPC, motor, rumah, dan kios, ditambah cakram bayangan yang menyatu di geometri pohon/batu.
- Hutan luar & rintangan memakai geometri low-poly (±40 segitiga) yang dipanggang per chunk wilayah, sehingga chunk di luar layar tidak digambar.
- Tanaman & dekorasi memakai `InstancedMesh` per jenis × fase, dengan satu `useFrame` terpusat.
- Pagar memakai 1 `InstancedMesh`.
- Bangunan statis, seluruh properti Distrik Pasar Kota, NPC, dan Pak Tani digabung per objek. Papan nama toko memakai 1 atlas tekstur.
- Label dunia memakai `THREE.Sprite` dengan CanvasTexture yang di-cache. Teks mengambang memakai 1 layer HUD 2D.
- Jam, cincin tahan-siram, dan bar geser-tanam diperbarui langsung ke DOM via ref.
- Tap-to-Move hanya me-raycast 1 bidang tanah. Pohon dan NPC yang diketuk dicari mundur sepanjang arah kamera.
- DPR: Rendah 0,8 · Sedang 1 · Tinggi 1,25. Antialias hanya di mode Tinggi; `stencil: false`, `alpha: false`.

## Versi 1.3 — Panen Multi-Hasil, Siram vs Tidur, Panah Tutorial, Jam 24 Jam

- **Hasil panen per jenis** (`harvestYield` di `catalog.ts`). Harga jual kini **per buah**, sehingga total satu panen tetap seimbang:

  | Komoditas | Benih | Hasil/panen | Harga per buah |
  |---|---|---|---|
  | Wortel | 10 | 2–3 | 9 |
  | Tomat | 15 | 2–4 | 12 |
  | Kubis | 20 | 1–2 | 32 |
  | Jeruk | 35 | 3–4 | 22 |
  | Semangka | 30 | 1–2 | 50 |
  | Apel | 45 | 3–4 | 28 |
  | Buah Naga | 55 | 3–4 | 34 |
  | Mangga | 70 | 3–4 | 46 |
  | Kelapa | 90 | 3–4 | 60 |

  Model pohon buah yang matang menampilkan 3–4 buah, sesuai hasil panennya.
- **Siram = tumbuh 3× lebih cepat.** Kartu status muncul saat berada di dekat petak. Di tutorial, tanaman yang disiram matang ±5 detik.
- **Tidur = ganti hari.** Waktu dipercepat ke 06:00 esok hari, lalu Rekap Penghasilan & bonus EXP tampil dan tren pasar berganti. Malam yang dilewati dihitung wajar untuk pertumbuhan, dan tanah kembali kering di pagi hari.
- **Jam 24 jam kontinu**, di kebun maupun di kota. Jam hanya berhenti di Main Menu, menu Jeda, dan Panel Rekap (sejak v1.4 jam juga berjalan selama tutorial).
  - Kios beroperasi 06:00–18:59.
  - Begadang melewati 06:00 juga memicu hari baru beserta rekap.
- **Tutorial 10 langkah dengan 3 lapis penunjuk:**
  - `TutorialArrow3D`: panah memantul + cincin di tanah.
  - `TutorialCompassArrow`: panah yang mengorbit di kaki petani dan menunjuk arah target.
  - `TutorialPointer`: panah UI 2D + label pada tombol ber-`data-tutorial-target`.

## Versi 1.4 — Perbaikan Jam Macet & Bedah FPS

### Jam tidak lagi macet di 06:00

- **Penyebab:** `src/store/useGameStore.ts` (fungsi `clockTick`, baris kondisi `running`) memuat `!s.tutorial.active`
  (dan `!s.modals.settings`). Setiap game baru dimulai dengan tutorial aktif, jadi jam membeku di 06:00 sampai tutorial selesai.
  Selain itu `ClockPill` di `src/ui/GameHUD.tsx` hanya diperbarui per 10 menit game, sehingga jam juga *terlihat* diam.
- **Perbaikan:** satu penggerak waktu (`GameLoops.ts` → `clockTick`). Jam berhenti hanya di Main Menu, menu Jeda, dan Panel Rekap.
- **Kecepatan:** 1 menit game = 0,375 detik nyata (`CLOCK_MS_PER_10MIN = 3750`), jadi 1 jam game ±22,5 detik.
- **HUD:** teks `HH:MM` ditulis lewat DOM ref tiap 250 ms, tanpa render ulang React/Canvas.
- **Pukul 19:00** kios otomatis TUTUP. Jam lanjut 19:00 → 23:59 → 00:00 → 06:00, lalu hari baru alami beserta Rekap.
  Setiap pagi kios dimulai TUTUP.
- **Tutorial malam:** di langkah "Panen & Jual", bila malam tiba saat stok masih ada, tutorial menunjuk ke rumah/kasur
  ("Sudah malam, kios tutup sampai pukul 06:00. Tidur dulu…"). Tidur di langkah ini tidak melompati tutorial.

### Performa (target ≤ 45 draw call, ≤ 20.000 segitiga)

- **Efek CSS mahal dihapus:**
  - `backdrop-filter: blur` pada joystick (satu-satunya di proyek).
  - Animasi `box-shadow` tak berujung pada tutorial; diganti cincin `transform`/`opacity` di GPU compositor.
  - CSS mati (`.order-balloon*`, `@keyframes ready`).
- **Satu loop frame:** 21 callback `useFrame` di 14 file → 1 `useFrame` (`FrameDriver`) dengan urutan tetap.
- **Penggabungan draw call:**
  - Semua tanaman (9 jenis × 3 fase) → 1 `BatchedMesh`, dengan cadangan `InstancedMesh` bila `WEBGL_multi_draw` tidak tersedia.
  - Dekorasi + jalan setapak → 1 mesh panggang (+ kaca, air, kepala sprinkler).
  - Gerbang, papan, lentera, sumur, dan kios → 1 mesh `properti-kebun`; teks papan → 1 atlas tekstur.
  - Rumah luar → 1 cangkang opak.
  - Petani: 8 → 3–5 draw call. Motor: 3 → 1.
  - Mesh instans kosong & partikel mati disembunyikan.
  - Jalan tetap dilukis ke tekstur tanah.
- **Pemangkasan segitiga:**
  - Segmen bola dibatasi ≤ 8×6, silinder/kerucut ≤ 6.
  - Rintangan, batu, dan daun memakai oktahedron/ikosahedron.
  - Belang semangka memakai warna per muka, bukan bola tambahan.
  - Bedengan tanpa sisi tersembunyi; rel pagar 6 segitiga.
  - `stripHidden` membuang segitiga yang menghadap ke bawah atau terkubur.
- **Canvas & raycast:**
  - Rendah/Sedang: `antialias:false`, `stencil:false`, `alpha:false`, `powerPreference:'high-performance'`, tanpa bayangan real-time.
  - DPR 0,75 / 0,9 / 1,25, dengan DPR adaptif (turun bila FPS < 48 selama 2 dtk, naik lagi bila stabil ≥ 57).
  - `precision:'mediump'` hanya di Rendah; Sedang tetap `highp` agar vertex tidak bergetar di GPU ponsel.
  - Objek non-interaktif memakai `raycast={() => null}`. `onPointerMove` tanah hanya aktif di Mode Dekor.
- **Overlay performa** aktif bawaan: `FPS: XX | Calls: XX | Tris: XXk | Clock: HH:MM`, diperbarui tiap 500 ms lewat DOM ref.
  Bila browser memakai renderer GPU perangkat lunak (SwiftShader/llvmpipe), overlay menampilkan `⚠ GPU software`.

| Tampilan (1100×620, Sedang) | Sebelum (draw / segitiga) | Sesudah (draw / segitiga) |
|---|---|---|
| Kebun awal (tutorial) | 56 / 48.500 | 40 / ±16.800 |
| Kebun Lv2 | 56 / 53.700 | 41 / ±18.200 |
| Distrik Pasar Kota | 25 / 20.800 | 17 / ±12.300 |
| Main Menu (latar) | 77 / 75.000 | 41 / ±26.800 |
| Kunjungan kebun komunitas padat | 82 / 81.000 | 38 / ±24.300 |

FPS 30 yang tetap muncul di perangkat kuat biasanya berasal dari luar game:
- Mode Hemat Energi Chrome atau mode baterai laptop yang membatasi frame rate.
- Akselerasi perangkat keras browser yang mati (overlay akan menampilkan `⚠ GPU software`).


## Versi 1.5 — UI HP Landscape, Pelanggan Kios Bertahan, Arah Motor, Tombol Aksi

Hasil uji langsung di HP Android landscape (tinggi layar ±360–430px):

### Tata letak HP landscape (`@media (max-height: 520px)`)
- **Bar atas 1 baris** (`flex-nowrap`, tinggi ≤ 44px):
  - Kiri: papan Nama Kebun · Lv · Hari ke-N, lalu Jam + status Kios, Koin, Air, Keranjang.
  - Kanan: Riset Pasar, Main/Dekor/Kunjungi, Jeda, Layar Penuh.
  - Di layar ≤ 700px ikon jam disembunyikan supaya nama & hari tetap terbaca.
- **Kotak Tutorial Pak Tani:**
  - Ringkas (≤ 300px) dan duduk tepat di bawah bar atas.
  - Disembunyikan sementara saat modal besar terbuka (Toko Benih, Bengkel, Riset, Naik Level, Rekap, Pengaturan, Kunjungi, Jeda).
- **Panah penunjuk tutorial:**
  - Arahnya otomatis: ke kiri untuk tombol tutup modal, ke bawah bila target dekat tepi atas atau ada di dalam kartu modal.
  - Labelnya digeser agar tidak keluar layar.
  - Panel geser-tanam cukup diberi cincin sorot.
- **Semua modal** memakai kerangka yang sama: maks. ±90dvh, kepala & kaki terpaku, hanya isi yang bergulir. Tombol utama (Lanjut/Klaim/Mengerti) selalu utuh.
  - Naik Level & Rekap Harian memakai tata letak 2 kolom di layar pendek.
  - Jam juga berhenti saat modal Naik Level terbuka.
- **Panel "Geser untuk Menanam"** maks. 320px di bawah-tengah. Petunjuk keyboard disembunyikan di layar sentuh.
- **Kartu Status Tanaman** pindah ke bawah-tengah, di antara joystick dan tombol Benih/Aksi.
- **Tombol kamera** berupa grid 2×2 (32px) di bawah tombol Jeda/Layar Penuh.
- **Toast** tampil sebagai satu pill tipis yang langsung mengganti pesan lama:
  - Normalnya di bawah bar atas, di kanan kotak Tutorial.
  - Saat modal terbuka, pindah ke tepi atas.
- **Monitor FPS** ada di bawah-tengah paling tepi dan tidak menyentuh tombol.

### Gameplay
- **Pelanggan kios** tidak lagi dihapus saat naik motor ke kota atau berkunjung:
  - Antrean disimpan di store.
  - Saat pulang, pelanggan yang masih berjalan dianggap sudah antre, dan kesabarannya dihitung ulang.
  - Status kios BUKA tetap; kios hanya tutup wajar pukul 19:00.
- **Motor:** Distrik Pasar Kota ada di sebelah KIRI kebun.
  - Berangkat melaju ke kiri. Pulang, motor masuk dari ujung kiri jalan menghadap kanan lalu berhenti di parkiran.
  - Di kota, motor pulang kembali ke sisi kiri, arah asalnya.
  - Teks layar transisi mengikuti tujuan ("Menuju Distrik Pasar Kota…" / "Pulang ke Kebun…").
- **Tombol Aksi kontekstual:**
  - `resolveNearbyAction` memeriksa peta aktif dulu. Di kota hanya toko & motor pulang; di kebun hanya objek kebun.
  - Aksi dihitung ulang dari nol tiap 100 ms dan setiap isi kebun berubah. Tanpa target, tombol kembali netral.
  - `resetInteractionState()` dipanggil saat naik/turun motor, buka/tutup modal besar, ganti mode, tidur, dan rekap.
  - Saat ditekan, kunci aksi divalidasi ulang. Label basi tidak pernah dieksekusi.
  - Tahan-siram batal seketika bila jari lepas/keluar, pointer hilang, layar terganggu (blur/latar belakang), atau pemain menjauh dari petak.

## Versi 1.6 — Ikon & Balon Pesanan, Surat + Tugas Harian, Bersihkan Lahan, Cuaca, Distrik Pak Tani & Pekerja

### Ikon komoditas & balon pelanggan
- **Satu sumber ikon**: `src/data/cropIcons.tsx` (SVG) + `src/world/cropIconCanvas.ts` (Canvas 2D, path yang sama persis) untuk 9 komoditas. Semua panel (Toko Benih, Pilih Benih, Riset Pasar, Keranjang, Naik Level, Rekap, Tugas Harian, Kelola Pekerja) memakai `<CropIcon>`; tidak ada lagi lingkaran warna polos.
- **Balon 3D** 512×192 (`CanvasTexture`, `LinearFilter`, tanpa mipmap), di-cache per `cropId:qty:canFulfill:isTrend`: latar `#FFFDF5`, bingkai cokelat / hijau `#16A34A` bila stok cukup, ikon 96×96, nama tebal + “×3” besar, lencana api bila tren.
- Slot antrean lebih lebar (21,6 · 23,5 · 25,4). Stagger tinggi balon dihitung **per sudut kamera** (antrean tampil diagonal di kamera isometrik) dan tinggi minimal ±36 px di layar → tak pernah bertumpuk.

### Surat & 3 tugas harian
- Tombol vertikal kiri di bawah papan nama: ✉ Kotak Surat (badge merah berdenyut) · 📋 Papan Tugas (badge jumlah hadiah) · ⛑ Kelola Pekerja (setelah merekrut). Bar atas tetap 1 baris.
- Tiap pagi (permainan baru, bangun tidur, pergantian 06:00) tiba surat “Tugas Kebun Hari ke-N” berisi 3 tugas sesuai level & komoditas terbuka (Tanam, Siram, Panen, Layani, Kumpulkan Koin, Bersihkan rintangan). Membaca surat / “Terima 3 Tugas Hari Ini” = menerima tugas. Bonus ketiganya: +100 Koin & +30 EXP.

### Bersihkan Lahan massal
- Ketuk rintangan di dalam pagar atau tombol “Bersihkan Lahan” → panel 5 paket real-time: 1 objek (harga normal), area 3×3 (−15%), 1 baris (−25%), 2 baris (−30%), semua di dalam pagar (−35%). Eksekusi dalam **1 batch** `set` (koin, wilderness, GridOccupancy, InstancedMesh, tugas) + SFX, partikel, EXP.

### Cuaca dinamis
- `cerah 42% · mendung 22% · gerimis 16% · hujan 12% · hujan deras 8%`; hujan deras tak pernah di Hari ke-1, tak pernah berturut-turut. Maksimal 1 perubahan alami di tengah hari.
- Hujan menyiram otomatis **seluruh** tanaman (termasuk yang baru ditanam). Gerimis/hujan: warga, pelanggan & pekerja berpayung (1 `InstancedMesh` bersama). Hujan deras: antrean pulang, yang masih berjalan berbalik, tak ada pelanggan baru; toast “⛈️ Hujan deras! …”.
- Langit/kabut/matahari diredupkan lewat ref, kilat lembut + guntur sintetis; `WeatherEffects3D` = 1 `InstancedMesh` (80/180/320 tetes) yang hanya menulis translasi; suara hujan sintetis mengikuti volume & bisu.

### Distrik Pertanian Pak Tani & pekerja permanen
- Terbuka di Lv. 5 (surat undangan + toast; save lama Lv. 5+ otomatis menerimanya saat dimuat). “Naik Motor” di kebun → pilih **Distrik Pasar Kota** atau **Distrik Pertanian Pak Tani**. Canvas tidak pernah di-unmount; distrik = grup baru di ruang dunia yang sama (lantai 1 tekstur + 1 mesh panggang + 1 atlas papan + kincir via ref).
- Mini-tutorial kunjungan pertama: sambutan → panah 3D di atas Pak Tani + panah kompas + panah UI di tombol “Bicara dengan Pak Tani” → panah UI menjelaskan Penanam/Penyiram/Penjual → menunjuk Rekrut (atau Tutup bila koin kurang).
- Pekerja (sekali bayar): **Budi** (Penanam, 600) · **Siti** (Penyiram, 550) · **Joko** (Penjual, 700). Otak pekerja berjalan di interval 250 ms (`WorkerBrain.ts`), gerak visual lewat ref (`FarmWorkers.tsx`) — tanpa setState di `useFrame`. Joko tetap menjaga kios saat pemain pergi.

### Performa (diukur, SwiftShader 1100×620, kualitas Sedang)
| Peta | Draw call | Segitiga |
|---|---|---|
| Main Menu | 41 | 26,9k |
| Kebun Lv5 + 3 pelanggan | 47 | 20,9k |
| Kebun + 3 pekerja + hujan + payung + balon | 55–56 | 27,3k |
| Kebun hujan deras | 54 | 27,7k |
| Pasar Kota (hujan) | 20 | 15,1k |
| Distrik Pak Tani (gerimis) | 22 | 12,0k |
Semua ≤ 65 draw call.

## Versi 1.7 — Motor Santai, Kamera Terkunci + Geser Layar, Tutorial Lengkap, UI Jelas, Perbaikan Pekerja

### Motor "slow and steady"
- Kurva laju baru di `Travel.ts`: **berangkat ease-in** (mulai pelan lalu melaju stabil ±1,7 dtk sebelum layar transisi) dan **tiba ease-out** (meluncur lalu melambat halus sampai berhenti di parkiran, baru turun). Laju maksimum ±10 unit/dtk (sebelumnya ±30). Jalur dipendekkan ke bagian jalan yang terlihat; arah tetap (berangkat ke kiri, pulang masuk dari kiri) dan teks loading sesuai tujuan.

### Kamera isometrik terkunci + drag-to-pan
- Sudut kamera terkunci 45° saat bermain (diorama Main Menu tetap berputar pelan). Tombol putar ↺ ↻ dan pintasan Q/E dihapus.
- Geser 1 jari / klik-tahan-geser di semua mode (Main, Dekor, Kunjungi, Kota, Distrik): > 8 px = pan kamera 1:1 (proyeksi vektor right/forward, dibatasi tepi peta), < 8 px = ketuk biasa. Sentuhan di joystick/HUD tidak menggeser kamera. Cubit 2 jari & scroll = zoom.
- Free-look: kamera diam di area yang dilihat sampai karakter bergerak lagi (joystick/WASD/ketuk-jalan), lalu meluncur kembali. Tombol kanan atas kini **+ / − / 🎯 Fokus** (tombol C di komputer).

### Tutorial lengkap (18 langkah)
- **Tur tombol HUD** (7 langkah, tombol "Lanjut"): info kebun/level/jam/cuaca → sumber daya → Surat & Tugas → Riset → Main/Dekor/Kunjungi → kamera, Jeda & layar penuh → joystick, Benih & tombol Aksi. Semua tombol terkait disorot cincin cahaya + label panah; kartu penjelasan di tengah layar sehingga tak pernah menutupi tombol yang disorot.
- **Praktik**: MOVE → OPEN_MAIL_QUEST → MARKET_RESEARCH → GO_TO_MOTORBIKE → BUY_SEED_IN_TOWN → RETURN_HOME_MOTORBIKE → INTERACTIVE_PLANT → INTERACTIVE_WATER → HARVEST_AND_SELL → SLEEP_NEXT_DAY → FINISH_GUIDE (Bersihkan Lahan Massal, Perluas Lahan, Upgrade, Rekrut Pekerja Lv. 5 + hadiah). Nomor "Langkah X/18", "Lewati Tutorial" selalu ada, "Ulangi Tutorial" di menu Jeda & Cara Bermain.

### UI & UX
- Label mikro 9 px: Surat, Tugas, Pekerja, Riset, Fokus. Badge: merah (surat baru), hijau (hadiah tugas), oranye (tren Riset baru).
- Tombol Aksi: netral "Dekati Objek"; dekat objek = label + petunjuk mikro (Tanam·Geser, Siram·Tahan, Motor·Pergi, Kios·Buka / Layani, …).
- Pill bisa diketuk: Keranjang (panen & benih + ikon), Lv/EXP (progres, yang terbuka di level berikutnya, stat upgrade), Jam/Cuaca (tooltip 1 baris efek cuaca).
- "Cara Bermain & Tombol" berisi glosarium ikon + 1 kalimat untuk semua elemen HUD; tombol "Panduan Tombol" di menu Jeda.

### Perbaikan pekerja (gerimis / ganti hari / pindah peta)
- Berhenti & berteduh **hanya saat `hujan_deras`**. Gerimis/hujan: Budi tetap menanam (berpayung), Joko tetap menjaga kios (di bawah tenda) & membuka kios tiap pagi 06:00 bila ada stok, Siti berpatroli santai di dekat sumur lalu otomatis menyiram lagi saat cerah/mendung.
- Semua jeda pekerja kini akumulator detik berbasis delta frame (`workerRuntime.tick(dt)`), bukan timestamp jam dinding. Target sementara di-reset saat hari berganti, cuaca berubah, atau pemain pulang ke kebun. Status real-time berikon di Kelola Pekerja (🌱 / 💧 / 🛒 / ☔ / ⛈️ / 🌙 / ⏸️).

### Performa (diukur, kualitas Sedang)
Main Menu ±40–43 · Kebun 40–55 · Kota 20–22 · Distrik 21–22 draw call (target ≤ 65). Tanpa `backdrop-blur`, tanpa `<Html>` drei, tanpa `setState` di `useFrame`.
