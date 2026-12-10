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

## Versi 1.8 — Gelombang 1: Input Anti-Keyboard, Upgrade Rumah & Kios, Rina si Pemanen & Latih Pekerja

### Kolom ketik aman dari keyboard HP landscape
- `src/ui/useMobileKeyboard.ts` memantau `window.visualViewport` (resize/scroll) + `pointer: coarse` + layar pendek (≤ 520 px) dan mendeteksi keyboard virtual terbuka/tertutup.
- `src/ui/SmartTextInput.tsx`: di HP, kolom di dalam modal menjadi pemicu; begitu disentuh, fokus pindah **sinkron** (masih di dalam gestur sentuh → keyboard pasti muncul) ke **Floating Input Bar** 1 baris di paling atas layar (`position: fixed; top: 6px; left/right: 8px; z-index: 99999`, krem `#FFF8E7`, border cokelat tegas): label kolom, kotak ketik, penghitung karakter, dan tombol hijau **Selesai / OK** (atau **Simpan**). Nilai tersinkron real-time dengan state modal (satu sumber nilai). Enter = konfirmasi + `blur()`. Keyboard disembunyikan (tombol kembali Android) atau ketuk di luar → bar tertutup, nilai tetap. Di iOS posisi bar mengikuti `visualViewport.offsetTop`.
- Dipakai di semua kolom ketik: **Permainan Baru** (nama kebun), **Mode Dekor › Kios & Nama** (ganti nama kebun — OK langsung menyimpan), **Kunjungi Kebun** (kode kebun teman). Desktop/tablet tetap memakai kolom biasa.

### Upgrade Bangunan (Bengkel Pasar Kota → tab "Upgrade Bangunan")
| | Tier 2 | Tier 3 |
|---|---|---|
| **Rumah** | Rumah Asri — 1.200 Koin, Lv. 4: atap toska rapi + cerobong bata, teras kayu lebih luas, jendela berbingkai & daun jendela, pot bunga. **Keranjang +20, +15 EXP tiap bangun tidur** | Vila Tropis — 3.000 Koin, Lv. 7: atap tropis bertingkat (tumpang) + mustaka, beranda berpagar, aksen batu alam, lampu teras menyala malam. **Keranjang +50, +40 EXP tiap bangun tidur, gerak +20% di sekitar rumah** |
| **Kios** | Kios Buah Lebar — 1.500 Koin, Lv. 4: lebih lebar, peti buah lebih penuh, papan nama berbingkai, lampu kios. **4 slot antrean, +10% harga jual** | Pasar Mini Tropis — 3.500 Koin, Lv. 7: tenda ganda berhias (ikut warna tema Mode Dekor), rak bertingkat, untaian lampu hangat malam. **5 slot antrean, +25% harga jual** |
- Semua model memakai geometri gabungan + vertex color (`MeshLambertMaterial`); tier hanya menukar geometri yang dipanggang → **jumlah draw call sama** di setiap tier. Kaca lampu teras/kios digabung ke geometri kaca kebun (1 draw call, menyala malam).
- Efek **cutaway** tetap: struktur mesh rumah identik di semua tier (statis, pintu, cangkang, 4 dinding + atap pudar); atap teras ikut memudar sehingga interior selalu terlihat.
- Tier ikut tersimpan di data kebun (`houseTier`, `kioskTier`) → teman yang membuka kode kebunmu melihat bangunanmu yang sudah di-upgrade. Kebun komunitas memamerkan Tier 2–3.
- **Keranjang Panen** kini berkapasitas: `40 + 10 × Level + bonus Rumah`. Saat penuh, tombol aksi berubah "Keranjang · Penuh, jual dulu" dan pill Keranjang memerah (panen terakhir boleh sedikit melebihi kapasitas agar hasil tidak terbuang).
- Slot antrean ke-4 & ke-5 berjajar lurus di kanan kios (±1,9 unit); balon pesanan bertingkat sesuai kedalaman layar sehingga 5 balon tidak saling menimpa.
- Batas level naik ke **Lv. 8** (EXP 1.400 / 2.000 / 2.800). Save lama yang EXP-nya sudah melewati batas Lv. 5 lama langsung naik level saat dimuat (lengkap dengan hadiah koin & modal Naik Level).

### Rina si Pekerja Pemanen (Lv. 7) & Latih Pekerja
- **Rina** (baju kuning, selempang & kerudung merah, keranjang panen di punggung) menunggu di Balai Pak Tani (label "Terbuka di Lv. 7"). Saat Lv. 7 (atau save lama Lv. 7+), Pak Tani mengirim **surat pemberitahuan**. Rekrut sekali bayar **950 Koin**.
- Di kebun ia memindai tanaman matang terdekat, berjalan & memanen ±1 tanaman tiap **2,2 dtk** (akumulator delta). Hasil multi-yield langsung masuk keranjang, teks melayang "Rina: +3 Tomat" + suara lembut, **+EXP**, dan **dihitung untuk Tugas Harian panen**. Keranjang penuh → "⏸️ Keranjang penuh (jual dulu di kios)". Gerimis/hujan biasa → tetap memanen **berpayung**; hujan deras → berteduh di teras.
- **Latih Pekerja (Upgrade Kecepatan)** — tab baru di Balai Pak Tani untuk pekerja yang sudah direkrut: Lv. 2 = 600 Koin (**+35%**), Lv. 3 = 1.400 Koin (**+75%**) — mempercepat langkah DAN semua jeda/durasi aksi (`workerRuntime[role].speed` dikalikan ke akumulator delta).
- **Kelola Pekerja** menampilkan Rina, badge ⚡ Lv. 1/2/3, toggle Aktif/Istirahat, dan status real-time.

### Migrasi save
Save lama otomatis mendapat `houseTier: 1`, `kioskTier: 1`, `speedLevel: 1` untuk semua pekerja, Rina belum direkrut, dan `harvesterInviteSent: false` (→ surat Rina terkirim bila sudah Lv. 7+). Tidak ada progres yang direset.

### Performa (diukur, SwiftShader, kualitas Sedang)
Main Menu 34–38 · Kebun (tutorial) 32 · Kebun 4 pekerja + gerimis 41–47 · Kebun terberat (4 pekerja, 5 pelanggan, gerimis, Tier 3, malam, kamera paling jauh) **55–56** (sebelumnya 66–67; chunk hutan diperbesar: rintangan 10→14, hutan luar 14→22 unit) · Kota 20–21 · Distrik 23–24 draw call. Rumah/Kios Tier 1–3 tidak menambah draw call. Tanpa `backdrop-blur`, tanpa `<Html>` drei, tanpa `setState` di `useFrame`.

## Versi 1.9 — Gelombang 2: Panen Emas & Pupuk, VIP & Hari Pasar Raya, Buku Panen & Pencapaian, Hewan & Kandang Ayam

Top HUD **tidak bertambah tombol** (tetap 1 baris). Buku Panen & Pencapaian menjadi tab di modal Tugas 📋; Toko Pupuk, adopsi hewan, dan Kandang Ayam ada di Balai Pak Tani (Distrik Pertanian). Distrik Pertanian kini bisa dikunjungi mulai **Lv. 3** (rekrut pekerja tetap Lv. 5; mini-tutorial rekrut hanya muncul saat sudah Lv. 5).

### Panen Emas & Pupuk
- Saat tanaman matang: peluang **10%** menjadi **Tanaman Emas** (**45%** bila diberi Pupuk Emas). Angka acak `goldRoll` disimpan saat tanam (save lama: diturunkan stabil dari waktu tanam) → tidak bisa "di-reroll".
- Visual: tint keemasan per instance di BatchedMesh tanaman (warna instance > 1 → bercahaya, bukan menggelap) + cincin cahaya emas berdenyut (1 InstancedMesh, tersembunyi bila tidak ada) + kilau partikel emas ringan dari pool partikel bersama. Semua via ref di frame task.
- Hasil emas dicatat terpisah di `goldenHarvest[cropId]` (bagian dari stok biasa), badge **✨** di Keranjang, teks "+X Wortel Emas ✨", dan **otomatis dipakai lebih dulu** saat melayani dengan harga **2,5×**.
- **Toko Pupuk** (Balai Tani): Pupuk Subur 35 Koin (tumbuh **+45%**), Pupuk Emas 80 Koin (tumbuh **+25%** & peluang emas 45%). Tombol kecil **Pupuk** muncul di atas tombol Benih hanya bila punya stok — 1 ketuk menabur ke tanaman tumbuh yang ditunjuk/terdekat (partikel hijau/emas); chip ⇄ untuk ganti jenis. Efek pupuk ikut dilipat saat ganti hari.

### Pelanggan VIP & Hari Pasar Raya
- Mulai **Hari ke-3** (kios buka, bukan hujan deras) peluang **20%** pelanggan VIP (maks. 1 sekaligus): **Chef Restoran** (topi koki putih, celemek, syal merah) atau **Turis Tropis** (kacamata hitam, topi pantai, kemeja bunga) — tetap berpayung saat hujan.
- Pesanan borongan **2 jenis** berbeda (termasuk Telur Segar). Balon CanvasTexture khusus: bingkai emas tebal `#F59E0B`, badge **⭐ VIP**, dua ikon + jumlah, centang hijau bila stok cukup. Bayar **1,8× harga dasar total** + **25 EXP** bonus + fanfare & partikel emas. **Joko** juga bisa melayani VIP.
- **Hari Pasar Raya** (setiap hari kelipatan 7): surat "🎪 Hari Pasar Raya Tiba!", toast meriah, badge kecil **🎪 Pasar Raya** di pil jam/cuaca (ketuk → info), untaian bendera di kios & gerbang (1 mesh gabungan, berkibar lewat shader + uniform waktu). Pelanggan datang **40% lebih sering**, peluang VIP **35%**, dan **semua penjualan kios +25%** (menumpuk dengan tren ×1,5 & bonus Kios Tier 2/3).

### Buku Panen & Pencapaian (tab di modal Tugas 📋)
- Tab **Quest Harian · Buku Panen · Pencapaian**. Buku Panen: 9 komoditas + Telur Ayam, status terkunci/terbuka, total dipanen seumur permainan, badge **✨ Pernah Panen Emas**, harga dasar.
- 10 Pencapaian: Petani Pemula (25× panen, +150) · Tangan Emas (Panen Emas pertama, +250 + **Piala Panen Emas**) · Pengusaha Kios (30 pelanggan, +300) · Favorit VIP (5 VIP, +500 + **Patung Nanas Emas**) · Bos Pertanian (4 pekerja, +600) · Arsitek Kebun (Rumah & Kios Tier 3, +1.000 + **Air Mancur Mini Tropis**) · Sultan Tropis (total 10.000 Koin, +800) · Penakluk Pasar Raya (+300) · Kolektor Buah (9 jenis, +1.000) · Sahabat Hewan (hewan + kandang, +300).
- Pencapaian baru selesai → toast ajakan klaim (menunggu toast lain selesai) + badge hijau di tombol 📋. Dekorasi eksklusif dipasang **gratis** di Mode Dekor (1 buah masing-masing), low-poly gabungan (ikut 1 mesh dekorasi).

### Hewan Peliharaan & Kandang Ayam
- **Adopsi** (Lv. 3): Kucing Oren 350 Koin atau Anjing Shiba Tropis 450 Koin, nama lewat SmartTextInput (bisa diganti). Model low-poly: mengikuti pemain 2–3 petak, ekor bergoyang, duduk saat pemain diam, menunggu di teras saat pemain di dalam rumah, berteduh di teras saat hujan deras. Tombol aksi **"Elus [Nama]"**: hati melayang, suara ceria, **+10 EXP (1× sehari)** & langkah **+10% selama 2 menit**.
- **Kandang Ayam** (Lv. 4, 500 Koin): otomatis berdiri di samping kanan rumah (sel 19–20 × 22–25, antara rumah & sumur; tidak mengganggu petak tanam). Dipanggang ke mesh properti kebun (0 draw call tambahan). 3 ayam low-poly (1 InstancedMesh) berjalan & mematuk, berteduh di kolong saat malam/hujan deras. Tiap pagi **2–4 telur** (menumpuk maks. 12), ikon telur melayang di atas kandang; aksi **"Ambil Telur"** memasukkan ke keranjang & Buku Panen. Pelanggan/VIP bisa memesan **Telur Segar** (45 Koin/butir); ikon telur SVG + Canvas memakai sumber path yang sama.

### Migrasi save
Save lama mendapat `goldenHarvest` nol, `eggs: 0`, pupuk `{0, 0}`, tanpa hewan/kandang (`coopBuilt: false`), statistik baru (`coinsEarned` = koin saat ini), pencapaian & dekorasi eksklusif kosong. Save Lv. 3+ otomatis menerima surat Balai Tani. Tidak ada progres yang direset.

### Performa (diukur, SwiftShader 800×360, kualitas Sedang)
Main Menu 36 · Kebun + Kandang Ayam + hewan + Hari Pasar Raya 35–36 · Kebun terberat (4 pekerja, gerimis, Pasar Raya, Tier 3, kandang + 3 ayam + ikon telur, hewan, 12 Tanaman Emas, VIP, dekorasi eksklusif, kamera paling jauh) **53–58** · Kota 14–15 · Distrik 13 draw call. Tambahan Gelombang 2 paling banyak +6 draw call (ayam 1, ikon telur 1, hewan 2, bendera 1, cincin emas 1) dan hanya saat fiturnya aktif; kandang dipanggang ke properti kebun, dekorasi eksklusif ke mesh dekorasi. Tetap tanpa `backdrop-blur`, tanpa `<Html>` drei, tanpa `setState` di `useFrame`.

### Uji otomatis
`e2e_v19` 102/102 (Panen Emas & Pupuk, VIP & Pasar Raya, Buku Panen & Pencapaian, Hewan & Kandang, migrasi, layout HP 800×360, draw call, guardrail kode) + regresi v1.8 65/65 · v1.7 71/71 · v1.6 70/70 · v1.5 84/84 · v1.0 46/46.

## Versi 1.10 — Kunjungan Online (Supabase) dengan fallback offline

"Kunjungi Kebun" kini bisa memuat **kebun pemain sungguhan** dari Supabase, tanpa login. Bila `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` kosong atau perangkat offline, game berjalan persis seperti sebelumnya (3 Kebun Contoh NPC + kode offline `TA1:…`), tanpa request jaringan dan tanpa error.

### Menyalakan mode online (± 5 menit)
1. Buat proyek di [supabase.com](https://supabase.com) (paket gratis cukup).
2. Supabase → **SQL Editor** → New query → tempel seluruh isi `supabase/schema.sql` → **Run** (aman dijalankan ulang).
3. Supabase → **Project Settings → API**: salin *Project URL* dan *anon public key*.
4. Salin `.env.example` menjadi `.env` di folder proyek, isi kedua nilai, lalu jalankan ulang `npm run dev`.
5. **Vercel / Capacitor:** variabel `VITE_*` dibaca saat *build*. Isi juga di Vercel → Project → Settings → Environment Variables, lalu deploy ulang (`npx vercel --prod`); untuk APK/IPA, build ulang setelah `.env` terisi.

### Cara kerja
- **Identitas tanpa login:** tiap kebun punya kode pendek publik `TA-XXXX` (tanpa O/0/I/1) dan `ownerToken` (UUID acak) di save `localStorage`. Save lama otomatis dibuatkan keduanya. Token tidak pernah ikut snapshot publik.
- **Sinkronisasi otomatis (throttle ≥ 20 detik, dilewati bila snapshot tidak berubah):** sesudah tidur/ganti hari, sesudah keluar Mode Dekor, saat membuka game (save lama), dan tombol manual **"Sinkronkan Online"**. Kode bentrok dengan pemain lain → kode baru dibuat otomatis.
- **Snapshot** (jsonb): petak + tanaman, Tier Rumah/Kios, warna tenda, batas pagar, dekorasi (termasuk piala/patung/air mancur eksklusif), Kandang Ayam, hewan peliharaan, 3 buah unggulan, level & hari.
- **Modal Kunjungi Kebun:** tab **🌐 Kebun Pemain Online** (kartu *Kode Kebunmu* + Salin Kode + status "Terakhir disinkronkan: …", kolom cari nama/kode lewat SmartTextInput, Refresh, daftar nama · kode · level · ❤️ · ikon buah · waktu aktif) dan **🏡 Kebun Contoh (NPC)** (3 kebun NPC + kode `TA1:…`). Mengetik `TA-XXXX` di kolom mana pun langsung berkunjung.
- **Saat berkunjung:** layout 3D memuat versi **terbaru** teman (termasuk hewannya duduk di teras). **Beri Like ❤️** (1× per hari per kebun) menambah `likes_count` di server; **Bantu Siram 💧** (1× per hari per kebun) mencatat interaksi dan memberi **+20 Koin & +10 EXP**.
- **Pemilik kebun:** saat membuka game & tiap pagi, kunjungan yang belum diklaim diambil (ditandai `claimed`), Like lokal diperbarui, 3 tanaman kering disiram per bantuan (maks. 9), dan surat **"💌 Kunjungan Teman!"** masuk ke Kotak Surat.

### Keamanan database (`supabase/schema.sql`)
- RLS aktif di `farms` & `farm_interactions`; klien **tidak** punya akses langsung ke kedua tabel.
- Baca kebun lewat view `farms_public` (tanpa `owner_token`, hanya SELECT).
- Tulis hanya lewat RPC: `upsert_farm` (wajib `owner_token` cocok, validasi kode/nama/ukuran snapshot ≤ 200 KB, rem 5 dtk), `send_farm_interaction` (anti-dobel 20 jam per pengunjung, tidak bisa ke kebun sendiri, maks. 300 antrean), `claim_farm_interactions` (wajib token pemilik, bersihkan arsip > 30 hari).
- `increment_farm_likes` hanya dipanggil dari dalam `send_farm_interaction` (eksekusi langsung oleh anon dicabut) agar Like tidak bisa di-spam.
- Skema diuji di PostgreSQL 16 dengan role `anon` ala Supabase: 23/23 skenario (hak akses, RLS, anti-dobel, klaim, tabrakan kode) lulus.

### Performa
Semua request asinkron di luar render loop 3D (tidak ada polling; klaim hanya saat buka game & pagi hari). `@supabase/supabase-js` dimuat lazy (chunk terpisah) hanya bila env terisi; timeout request 10 detik.

## Versi 1.11 — Progressive Feature Discovery, Spotlight Highlight & Mini-Tutorial Kontekstual

Pemain tidak lagi melewatkan fitur. Setiap fitur yang terbuka diperkenalkan **tepat saat relevan**, satu per satu, lewat sorotan (spotlight) dan mini-tutorial singkat yang mengikuti lokasi & level **aktual** di kode.

### Arsitektur
- **State terpusat (store):** `progress.seenFeatureGuides` (tersimpan di save), `activeFeatureGuide` (id, langkah, cuplikan progres, surat pemicu), `featureGuideQueue`, dan `uiTabs` (tab modal Balai/Bengkel/Tugas/Kunjungi yang kini bisa dibaca panduan).
- **`systems/FeatureGuides.ts` (sutradara):** `setInterval` 0,5 dtk + `store.subscribe` — **tidak** di dalam `useFrame`. Panduan hanya tampil bila tutorial utama selesai, layar PLAYING, tidak naik motor/tidur/rekap/naik level, mini-tutorial Distrik tidak berjalan, dan tidak ada modal lain (kecuali langkah itu memang di dalam modal tsb.). Antrean urut prioritas, satu aktif, jeda ≥ 2,5 dtk antar panduan, ≥ 4 dtk setelah memuat game, dan menunggu toast yang sedang tampil selesai.
- **Langkah pintar:** tiap langkah punya syarat selesai, mundur otomatis bila modalnya ditutup / pemain pindah peta, dan terlewati otomatis bila pemain sudah berada di tujuan. Mini-tutorial selesai sendiri begitu pemain mencoba fiturnya (upgrade, rekrut, adopsi, beli kandang/pupuk, latih).
- **Mail-First Spotlight:** surat fitur Pak Tani (dan surat kunjungan teman pertama) menyalakan cincin + panah memantul di tombol ✉️ dengan label *"📩 Surat Fitur Baru dari Pak Tani! Ketuk untuk baca"*. Kotak surat langsung membuka surat itu, dan di bawahnya ada tombol **"Tunjukkan Caranya"** (mini-tutorial) atau **"Siap, Mengerti!"** (sorotan singkat). Surat lama tetap bisa memutar ulang panduannya.
- **`ui/SpotlightOverlay.tsx`:** cincin berdenyut (border + box-shadow, tanpa `backdrop-blur`) pada elemen `data-guide-id`, label panah kontras tinggi yang otomatis membalik atas/bawah & bergeser agar tak terpotong, kartu info ringkas ≤ 280 px yang memilih sisi layar paling kosong (tidak menutupi target/label/tombol aksi), toast menyingkir ke sisi lain kartu. Posisi dari `getBoundingClientRect` lewat rAF (tulis DOM hanya bila berubah). Lapisan `pointer-events: none` — target tetap bisa diketuk; selalu ada **Mengerti** atau **Lewati**.
- **Panah 3D** (Motor, Bengkel, Pak Tani, kandang, hewan yang bergerak, VIP, Tanaman Emas, pohon/batu terdekat) memakai panah tutorial & kompas yang sama lewat `guideRuntime` (dibaca per frame tanpa React).
- **Panduan Fitur** (Jeda → *Panduan Fitur*, atau Cara Bermain → *Panduan Fitur*): 13 fitur dengan status *Terbuka* / *Terkunci di Lv. X*, ringkasan 1 kalimat, dan **Lihat Petunjuk** untuk memutar ulang kapan saja (fitur yang sudah dipakai memutar panduan lanjutannya, mis. Elus hewan).

### Audit lokasi & level (tanpa jalan buntu)
Upgrade Karakter → Bengkel & Pelatihan Tani, Distrik Pasar Kota (upgrade Lv. 2 butuh Level 2) · Upgrade Bangunan → tab Bengkel, Tier 2 Lv. 4 · Hewan & Toko Pupuk → Balai Tani, Distrik Pertanian (terbuka **Lv. 3**, sama dengan level adopsi & pupuk) · Kandang Ayam Lv. 4 · Rekrut pekerja Lv. 5 · Rina & Latih Lv. 7. Surat Balai v1.9 (Lv. 3) digantikan surat panduan *"Adopsi Sahabat Kebun!"* agar tidak dobel.

### Migrasi save
Save lama mendapat `guideVersion: 1`; fitur yang **jelas sudah dipakai** (upgrade > Lv. 1, Tier 2, hewan, kandang, pekerja, Rina/latih, penjualan Pasar Raya, pencapaian diklaim, VIP dilayani, Panen Emas, kode online terkonfirmasi) ditandai selesai, sisanya masuk antrean dan tampil satu per satu. Surat undangan/Pasar Raya/kunjungan lama otomatis diberi `guide`.

| guideId | Pemicu (level / kondisi) | Tipe |
|---|---|---|
| `guide_char_upgrade` | Lv. 2 (syarat upgrade Lv. 2) → surat → Motor → Pasar Kota → Bengkel | Mini-Tutorial |
| `guide_building_upgrade` | Lv. 4 → surat → Bengkel → tab Upgrade Bangunan | Mini-Tutorial |
| `guide_pet` | Lv. 3 → surat → Distrik Pertanian → Balai → Hewan & Kandang | Mini-Tutorial |
| `guide_pet_followup` | Sudah adopsi & di kebun, belum dielus hari ini | Mini-Tutorial (lanjutan) |
| `guide_chicken_coop` | Lv. 4 → surat → Balai → kartu Kandang Ayam | Mini-Tutorial |
| `guide_chicken_coop_followup` | Kandang terpasang & di kebun | Mini-Tutorial (lanjutan) |
| `guide_fertilizer_golden` | Lv. 3: pertama membuka Balai, atau setelah panduan hewan | Mini-Tutorial |
| `guide_fertilizer_followup` | Punya stok pupuk & di kebun | Mini-Tutorial (lanjutan) |
| `guide_workers_lv5` | Lv. 5 → surat undangan → Balai → kartu rekrut | Mini-Tutorial |
| `guide_workers_followup` | Sudah merekrut & di kebun → panel Kelola Pekerja | Mini-Tutorial (lanjutan) |
| `guide_harvester_and_speed_lv7` | Lv. 7 → surat Rina → kartu Rina → tab Latih | Mini-Tutorial |
| `highlight_bulk_clear` | Pertama memperluas pagar, atau dekat pohon/batu setelah Hari ke-2 | Quick Highlight |
| `highlight_vip_customer` | VIP pertama menunggu di antrean (Hari ke-3+) | Quick Highlight |
| `highlight_grand_market` | Hari Pasar Raya pertama (hari ke-7) → surat → lencana 🎪 | Quick Highlight |
| `highlight_almanac_achievements` | Hari ke-2 atau pencapaian pertama siap diklaim | Quick Highlight |
| `highlight_online_visit` | Lv. 2 atau pertama membuka Kunjungi | Quick Highlight |
| `highlight_first_golden_crop` | Tanaman Emas pertama matang / dipanen | Quick Highlight |
| `highlight_friend_visit_mail` | Surat kunjungan teman online pertama | Quick Highlight |

### Performa
Tidak ada mesh/draw call baru (panah 3D memakai ulang panah tutorial). Overlay murni DOM: rAF hanya membaca `getBoundingClientRect` target & menulis `transform` saat posisinya berubah; sutradara berjalan di interval 0,5 dtk + `subscribe`. Tetap tanpa `backdrop-blur`, tanpa `<Html>` drei, tanpa `setState` di `useFrame`.

### Uji otomatis
`e2e_v111` 130/130 (guardrail kode, audit level/lokasi, Mail-First Spotlight, alur penuh Upgrade Karakter → Bengkel, Rumah & Kios, Hewan → Toko Pupuk → Elus & Tabur Pupuk, Kandang → Ambil Telur, Rekrut → Kelola Pekerja, Rina → Latih, 6 Quick Highlight, antrean tanpa tumpuk + jeda, Lewati tersimpan, migrasi save v1.10, Panduan Fitur + putar ulang, tata letak 740×360 / 800×360 / 915×412 / 932×430 / 1280×720) + regresi v1.10 50/50 · v1.9 102/102 · v1.8 65/65 · v1.7 71/71 · v1.6 70/70 · v1.5 84/84 · v1.0 46/46.

## Versi 1.11.1 — Perbaikan UX: Tombol Air & Motor ke Semua Tujuan

- **Tombol Sumur saat ember penuh:** tombol aksi menjadi **nonaktif** (`disabled`) bertuliskan **Air Penuh · Siap siram** dengan gaya "selesai" (biru redup). Menekannya — lewat sentuhan maupun keyboard — tidak menjalankan aksi, toast, atau suara. Begitu air terpakai (`water < waterMax`), tombol **Ambil Air · Isi ember** aktif kembali otomatis.
- **Tutorial siram:** panah UI tidak pernah lagi menempel di tombol yang nonaktif. Saat ember penuh, panah UI lepas dari Sumur dan panah 3D langsung pindah ke petak tanaman kering; di dekat tanaman, panah menunjuk tombol **Siram** ("Tahan tombol ini!").
- **Naik Motor di semua lokasi:** motor di Kebun, Distrik Pasar Kota, dan Distrik Pertanian Pak Tani selalu membuka menu **Naik Motor — Mau ke mana?** berisi tiga tujuan: Kebun (nama kebunmu), Distrik Pasar Kota, dan Distrik Pertanian Pak Tani (tetap terkunci sampai Lv. 3). Lokasi sekarang ditandai **📍 Lokasi Saat Ini** tanpa tombol berangkat, jadi dua tujuan lainnya bisa dipilih dengan 1 ketukan. Tombol aksi di dekat motor: **Naik Motor · Pilih Tujuan**.
- **Rute langsung kota ↔ distrik:** semua 6 rute (kebun ↔ kota, kebun ↔ distrik, kota ↔ distrik) memakai animasi motor santai yang sama, teks perjalanan sesuai tujuan, posisi turun yang benar, dan `<Canvas>` tetap ter-mount.
- **Tutorial & Panduan Fitur:** saat tutorial meminta pulang dari kota, panah di menu motor menunjuk **Kebun** ("Pilih Kebun!"). Panduan fitur kini mengarahkan rute langsung (mis. dari kota langsung ke Distrik Pak Tani) dan menyorot pilihan yang tepat di menu motor.

## Versi 1.11.2 — Atap Sumur

- Atap sumur kini berbentuk pelana normal **/\\** seperti atap rumah: papan belakang diputar −0,6 rad dan papan depan +0,6 rad sehingga keduanya naik dan bertemu rapat di puncak (sebelumnya tandanya terbalik sehingga membentuk **\\/**).
- Balok bubungan duduk tepat di puncak pertemuan kedua papan; tinggi dua tiang penopang dihitung dari sisi bawah atap di garis bubungan sehingga tersambung pas — tidak melayang dan tidak tembus ke atas.
- Tetap low-poly dan digabung ke geometri sumur yang sama (draw call tidak bertambah).

## Versi 1.12 — Rebalancing Level & EXP + Highlight Instan

### Kurva level baru (koin tidak berubah, hanya EXP yang ditekan)
| Naik level | EXP dibutuhkan | EXP kumulatif |
|---|---|---|
| Lv. 1 → 2 | 120 | 120 |
| Lv. 2 → 3 | 220 | 340 |
| Lv. 3 → 4 | 360 | 700 |
| Lv. 4 → 5 | 540 | 1.240 |
| Lv. 5 → 6 | 760 | 2.000 |
| Lv. 6 → 7 | 1.020 | 3.020 |
| Lv. 7 → 8 | 1.350 | 4.370 |
| Lv. 8+ (bila batas level dinaikkan) | +380 … +500 per level | — |

EXP: tanam 1–2 (benih Lv. 3+ = 2), siram 1, panen 2–4 sesuai tier benih (+3 Panen Emas; berlaku juga untuk Rina), layani 3 (tren 5), VIP 10–12, bersihkan 2 per rintangan (juga borongan), elus hewan 5, bantu siram online 5, tugas harian 8–20 (tipis naik per level) + bonus 3/3 +15, pencapaian 0 EXP (koin & piala), rekap harian 5 + koin/80 (maks. 30), bangun tidur Rumah T2 +8 / T3 +18, tutorial 25.

**Migrasi save:** level tidak pernah diturunkan. EXP lama dipetakan proporsional ke kurva baru (persentase bar EXP sama) sehingga selalu berada di rentang valid level tsb.; naik level lama yang tertunda tetap diberikan lengkap dengan hadiahnya; hadiah EXP tugas yang belum diklaim disesuaikan.

### Highlight instan
- **Bus peristiwa** (`systems/guideEvents.ts`): store memancarkan momen langsung di titik kejadian — Panen Emas (`harvestCell` & Rina), VIP tiba di antrean, pagar diperluas, adopsi hewan, kandang terpasang, beli pupuk.
- **Antrean prioritas:** `urgent` (Panen Emas, VIP, Pasar Raya, Bersihkan Lahan, lanjutan Hewan/Kandang/Pupuk) selalu di depan dan boleh **menyela** panduan normal yang sedang berjalan; panduan normal itu disimpan lalu **dilanjutkan di langkah yang sama**. `normal` = surat fitur Pak Tani, Kunjungi Online, Buku Panen & Pencapaian.
- **Cepat & responsif:** interval 200 ms + pemicu langsung saat penghalang selesai (±300–350 ms setelah motor tiba / tidur / naik level / tutorial selesai; seketika saat modal ditutup). Toast surat fitur ditunda bila ada toast lain — tidak lagi menahan panduan.
- **Banner non-blokir** Panen Emas & VIP tetap tampil saat pemain berjalan/menanam.
- **Stale guard:** Panen Emas hanya tampil selama ada Tanaman Emas matang atau hasil emas di keranjang; VIP hanya selama VIP masih menunggu — tidak ada panah basi.
- **Kartu di dalam modal** kini memilih posisi yang paling sedikit menutupi tombol/tab modal (termasuk sudut bawah), sehingga modal tetap bisa dipakai tanpa menutup kartu.
- *Uji otomatis (mode dev saja):* `window.__TA_GUIDES_OFF = true` menjeda tampilan Panduan Fitur (antrean tetap berjalan) agar skrip uji fitur lain tidak terhalang kartu.

**Akar masalah delay (v1.11):** pemicu Panen Emas sudah masuk antrean saat itu juga, tetapi (1) sutradara hanya mengizinkan SATU panduan aktif dan tidak bisa menyelanya — mini-tutorial level seperti *Upgrade Karakter* (surat → motor → kota → Bengkel) tetap aktif berjam-jam permainan sampai diselesaikan/dilewati, biasanya keesokan harinya; (2) antrean diurutkan kaku menurut `GUIDE_ORDER`, di mana sorotan momen (Emas, VIP) berada paling belakang di bawah semua panduan level; (3) aktivasi menunggu layar "tenang" tanpa toast selama 1,2 dtk + jeda 2,5 dtk + 4 dtk setelah memuat — saat bertani aktif toast terus muncul (termasuk toast "✨ Panen Emas!" itu sendiri), dan VIP keburu pulang sehingga terbuang dari antrean.

## Versi 1.13 — Kepadatan UI HP Landscape (≤ 520px)

Semua perubahan tata letak hanya berlaku di `@media (max-height: 520px)` (HP landscape, mis. 800×360 / 844×390); desktop (tinggi > 540px) tetap seperti semula. Tombol sentuh tetap **≥ 32px**. Tanpa backdrop-blur, tanpa `<Html>` drei, tanpa setState di `useFrame`.

- **Modal bertab dipaku:** `ModalShell` kini punya slot `tabs` — di Papan Tugas, Balai Tani, Kunjungi Kebun, dan Bengkel Upgrade, judul, bar tab, dan kaki (tombol Tutup/aksi) `flex-shrink: 0`; hanya isi tengah yang bergulir (`flex: 1; min-height: 0; overflow-y: auto`). Berlaku juga di desktop, jadi tab tidak pernah ikut tergulung.
- **Jeda:** judul 1 baris **Jeda · Nama Kebun · Hari ke-X**; 7 tombol menu (12,5px) + **Lanjutkan** tampil utuh tanpa gulir.
- **Panel Mode Dekor ≈ 33% tinggi layar** (sebelumnya ±48%): tab + 0°/Hapus/Selesai dalam satu baris setinggi 32px, kartu barang horizontal (ikon 28px, teks 11px) dalam satu baris yang bisa digeser, dan petunjuk menjadi 1 baris kecil dengan tooltip.
- **Papan Tugas:** 3 quest + kartu bonus muat tanpa gulir (baris ringkas: teks 12px, bar progres + hadiah dalam satu baris). **Buku Panen** dalam grid 5×2 (9 komoditas + Telur; ikon 28px, lencana ✨ mungil). **Pencapaian** dalam grid 2 kolom dengan bar progres tipis dan tombol Klaim di kanan.
- **Balai Tani:** sapaan Pak Tani 1 baris 11px (versi ringkas di HP, versi lengkap di desktop). **Toko Pupuk** (kartu, Beli 1/5, dan catatan 10px) muat tanpa gulir. **Hewan & Kandang** dalam 2 kolom: kiri pilihan Kucing/Shiba + nama + Adopsi, kanan Kandang Ayam. **Rekrut** dan **Latih** dalam grid 2 kolom ringkas; saat tutorial pekerja berjalan, grid Rekrut tetap 4 kolom agar panah menunjuk kartu yang benar. Ikon koin di harga kartu Balai tidak lagi membesar menjadi 40px (bug lama).
- **Toko Benih** dalam grid 3 kolom ringkas: 2 baris utuh terlihat, dan baris ke-3 mengintip sehingga mudah digulir. **Bengkel & Riset Pasar** lebih ramping; 4 kartu Upgrade Karakter muat tanpa gulir.
- **Toast:** teks tampil penuh hingga 2 baris (tanpa `nowrap`/elipsis), rata tengah, lebar maks. 520px (72vw di layar < 640px), 11,5px. Tidak menutupi tombol samping HUD.
- **Kartu Spotlight:** ada zona aman — kanan ≥ 72px (kolom kamera +/−/Fokus), kiri ≥ 64px (rel Surat/Tugas), atas ≥ 52px (bar HUD). Batas dibaca dari elemen nyata. Kartu bebas (tanpa target HUD) ditaruh di atas-kanan atau atas-tengah. Kartu ringkas: lebar 260px, teks 11px, tombol 32px. Tombol kamera, rel, joystick, dan tombol aksi menjadi penghalang berbobot tinggi.
- **Main Menu & HUD:** papan judul dan tombol lebih rapat sehingga **Pengaturan** dan **Disimpan otomatis…** punya jarak dari tepi bawah. Peringatan GPU tidak lagi terpotong. Nama kebun di HUD kini 11px dengan ruang lebih lebar, dan di 844px tampil utuh ("Kebun Indah Permai").

## Versi 1.14 — Tombol BUKA/TUTUP Kios & Tutorial Bercabang (Tutup Sekarang / Bebas sampai 19:00)

### Tombol BUKA / TUTUP di pill jam
- Lencana di pill jam Top Bar kini berupa tombol yang jelas: ikon toko + teks, border tegas 2px, bayangan tekan (`scale(0.95)` saat ditekan), kursor pointer di desktop. Hijau = **BUKA**, merah hangat = **TUTUP**. Di HP landscape sempit (≤ 700px) tampil sebagai ikon toko berwarna, bukan titik 11px. Area sentuhnya diperluas lewat `::before` tanpa menambah ukuran tampilan.
- Atribut `data-guide-id="hud-kiosk-toggle"` (Spotlight Panduan Fitur) dan `data-tutorial-target="hud-kiosk-toggle"` (Tutorial Utama) terpasang tepat di lencananya, bukan di seluruh pill jam. Mengetuk lencana tidak membuka popover cuaca.
- **Aturan ketuk:**
  - 06:00–18:59, selain saat hujan deras: lencana men-toggle Buka ↔ Tutup Manual.
  - Ditutup → *"Kios ditutup — pelanggan baru tidak datang. Ketuk lagi untuk buka."* Pelanggan baru berhenti datang; yang sedang antre atau berjalan pulang perlahan.
  - Dibuka lagi di hari yang sama → *"Kios dibuka kembali! Pelanggan mulai berdatangan."*
  - Malam (≥ 19:00 atau ≤ 05:59) → *"Sudah malam, kios tutup otomatis sampai jam 06:00."*
  - Hujan deras → toast alasan.
  - Di kota/distrik → *"Kios ada di kebunmu…"*
  - Status tutup manual ter-reset tiap pagi 06:00: kios siap dibuka lagi, dan Joko boleh membukanya.
- **Tidur kapan saja:** pintu Rumah dan kasur **Tidur** selalu aktif, juga di siang hari. Menutup kios lalu tidur menyudahi hari lebih awal.

### Langkah tutorial baru: `KIOSK_CHOICE` (Langkah 17/19, setelah penjualan pertama)
- Cincin sorot + panah memantul menunjuk tepat ke lencana BUKA/TUTUP.
- Kartu pilihan kompak menampilkan: *"Kamu bisa menekan tombol BUKA / TUTUP ini kapan saja untuk membuka atau menutup kios. Mau lanjut berkebun dulu sampai jam 19:00, atau tutup kios sekarang?"*
  - Posisi kartu dipilih dari kanan-atas → kanan di bawah label panah → bawah-tengah, yang pertama tidak menumpuk lencana, label panah, +/−/Fokus, rel Surat/Tugas, joystick, maupun tombol aksi.
  - Zona aman kanan ≥ 72px, atas ≥ 52px di HP. Lencana tetap bisa diketuk langsung (lapisan panah `pointer-events: none`).
- **Aksi 1 — Tutup Kios Sekarang:** ketuk lencana BUKA yang disorot, atau tombol kartu **Tutup Kios Sekarang**. Kios langsung TUTUP dan tutorial pindah ke langkah **Tidur**: balon *"Kios sudah tutup…"*, panah 3D ke pintu Rumah, lalu panah UI ke tombol **Masuk** dan **Tidur**. Bisa langsung tidur siang itu juga, tanpa menunggu 19:00.
- **Aksi 2 — Lanjut Berkebun (sampai 19:00):** status tutorial `freeFarm`. Seluruh balon, kartu, panah UI & 3D, denyut tombol, dan sorotan disembunyikan selama jam kios. Pemain bebas menanam, menyiram, panen, dan berjualan; lencana BUKA/TUTUP tetap aktif.
  - **Kembali pukul 19:00:** tutorial muncul lagi di langkah **Tidur** (±0,3 dtk setelah jam melewati 19:00) dengan toast *"Pak Tani kembali: saatnya istirahat & tidur di rumah!"*.
  - **Berubah pikiran:** bila pemain menekan TUTUP di tengah fase bebas (mis. 15:00), muncul kartu singkat **Tidur Sekarang** / **Tetap Bebas (sampai 19:00)**.
  - Fase bebas tidak pernah terbawa ke hari baru dan ikut tersimpan di save.
- **Panduan Fitur & Cara Bermain:** entri baru **Buka / Tutup Kios** (paling atas, terbuka sejak awal) dengan tombol **Lihat Petunjuk** yang menyorot `hud-kiosk-toggle`, sehingga pemain save lama juga bisa melihatnya. Entri ini tidak pernah muncul otomatis dan ditandai "sudah dilihat" begitu langkah tutorialnya selesai. Glosarium Cara Bermain ikut diperbarui.

## Versi 1.15 — Modal Lebih Ringkas, Jalan Langsung Masuk Rumah, Perluas Lahan di Mode Dekor

### Modal ±15–20% lebih ringkas di HP landscape (`@media (max-height: 520px)`)
- **Semua modal:** padding ±8–9px, judul 15px, tombol X 30px, tab 30px (11,5px), isi mulai `pt-1`, tombol kaki `min-h 32px` 12px. Judul, tab bar, dan kaki tetap `shrink-0` (≤ 90dvh); hanya isi tengah yang bergulir. Desktop tidak berubah.
- **Kunjungi Kebun:** kartu NPC ramping — judul ±12,5px, deskripsi 2 baris 10,5px, tombol Kunjungi 30px. Kotak *Kode offline teman* dan *Bagikan kebunmu* kini 1 baris (kolom kode + tombol berdampingan). Di 800×360 dan 844×390 seluruh kartu dan kotak tampil utuh tanpa gulir.
- **Kotak Surat:** daftar dan isi surat lebih rapat (11px), tombol **Lihat Papan Tugas** ramping. Isi surat dan blok pratinjau hadiah tampil utuh setelah digulir.
- **Riset Pasar:** dua kolom dan kartu buah lebih ringkas. Bingkai bawah kedua kartu dan tipsnya utuh di atas **Siap, Mengerti!** tanpa gulir.
- Jeda, Papan Tugas, Toko Benih, Bengkel, dan Balai Tani mengikuti skala yang sama.

### Tanpa tombol "Masuk Rumah"
- Tombol aksi **Masuk Rumah** dan **Keluar Rumah** dihapus. Karakter cukup berjalan (joystick, WASD, atau ketuk tanah) lewat pintu.
- Saat melintasi pintu terdengar bunyi pintu, dan efek *cutaway* atap/dinding bekerja di Rumah Tier 1–3.
- Tombol **Tidur** tetap muncul di dekat kasur.
- Teks langkah Tidur di tutorial: *"Berjalanlah masuk ke dalam rumah menuju kasur, lalu tekan Tidur!"*

### Perluas Lahan pindah ke Mode Dekor → tab Kebun & Air
- Tombol aksi dan zona pemicu **Perluas Lahan** di pinggir kebun/pagar dihapus, sehingga tidak pernah lagi kepencet saat menanam atau menyiram.
- Papan di dekat gerbang kini hanya penunjuk: *"Perluas Lahan — di Mode Dekor"*.
- **Kartu baru `Perluas Lahan`** (hijau, paling depan, `data-guide-id="decor-expand-land"`):
  - Menampilkan ukuran sekarang → berikutnya beserta biaya, misalnya `12×12 → 20×20 · 300`.
  - Saat koin kurang, muncul toast *"Butuh X Koin…"*.
  - Bila sudah maksimal tampil lencana **✓ Lahan Maksimal** (nonaktif).
  - Mengetuk kartu membuka dialog konfirmasi ringkas di atas panel. Tombol **Perluas** langsung melebarkan pagar (efek, suara, dan batas grid baru) tanpa keluar dari Mode Dekor.
  - Perluasan tidak punya syarat level di kode, hanya koin.
- Keterangan fungsi 1 baris (9,5–10px) di kartu tab Kebun & Air: Petak Tanah *"Lahan tanam baru"*, Sprinkler Otomatis *"Siram area 3×3"*, Saluran Air *"Hiasan parit air"*, Perluas Lahan *"Perlebar pagar"*.
  - Kartu dekor dilebarkan agar nama, keterangan, dan harga muat dalam satu deret. Panel tetap ±32% tinggi layar.
- Atribut Spotlight baru: `hud-decor-btn` (tombol Dekor di HUD), `decor-tab-farm`, `decor-item-plot`, `decor-item-sprinkler`, `decor-expand-land`.

### Panduan baru (antrean anti-tumpuk, boleh tampil di Mode Dekor)
- **`guide_expand_land` — Perluas Lahan (Mode Dekor):**
  - Pemicu: setelah tutorial utama, di kebun, pagar masih 12×12, dan koin ≥ 300 atau sudah Hari ke-2.
  - Langkah 1 menyorot tombol Mode Dekor. Langkah 2 menyorot kartu Perluas Lahan (dengan *"Buka tab Kebun & Air"* bila tab lain aktif).
  - Selesai otomatis saat kartu ditekan, atau lewat **Mengerti** / **Lewati**.
- **`highlight_decor_farm_tools` — Petak Tanah & Sprinkler Otomatis:**
  - Pemicu: pertama kali membuka Mode Dekor, atau Hari ke-2.
  - Di luar Mode Dekor menyorot tombol Mode Dekor; di tab Kebun & Air menyorot Petak Tanah dan Sprinkler sekaligus.
  - Tombol **Mengerti** + **Lewati**.
- Sutradara panduan kini mendukung langkah `decor` (keluar dari Mode Dekor → kembali ke langkah tombol Mode Dekor). Kartu menghindari panel dekor dan dialog konfirmasi, serta mematuhi zona aman (atas ≥ 52, kanan ≥ 68, kiri ≥ 64).
- Keduanya terdaftar di **Panduan Fitur** dengan tombol **Lihat Petunjuk** (16 fitur).
- **Save lama:** yang sudah pernah memperluas pagar atau punya sprinkler ditandai selesai; yang belum tetap mendapat panduannya.
- Teks Cara Bermain, hadiah akhir tutorial, dan toast "di luar pagar" diperbarui (tidak lagi menyebut papan dekat gerbang).

## Versi 1.16 — Saluran Air Dihapus (Aman untuk Save Lama)

### Dihapus dari katalog & kode
- Item dekor **Saluran Air** (id `pipe`) dihapus seluruhnya:
  - Entri `DECOR_ITEMS` dan tipe `DecorItemId`.
  - Urutan tab **Kebun & Air**, keterangan kartunya di `DecorPanel`, dan ikonnya di `CropIcon`.
  - Geometri 3D-nya di `AssetRegistry`.
- Tab **Kebun & Air** di Mode Dekor kini berisi **Perluas Lahan**, **Petak Tanah**, dan **Sprinkler Otomatis**.
- Geometri air bersama (`extraKind: 'water'`) tetap ada karena dipakai Kolam Mini dan Air Mancur.
- Kebun NPC **Taman Kelapa Bali** di Kunjungi Kebun: tiga ruas Saluran Air diganti **Jalan Batu** dengan posisi dan arah yang sama.

### Migrasi save & snapshot (anti-crash)
- **Save lokal (localStorage):**
  - Saat dimuat, objek Saluran Air dibuang oleh `sanitizeFarm` (dekor yang tidak dikenal katalog tidak pernah sampai ke renderer). Objek lain (petak, sprinkler, tanaman, dekor) tetap utuh.
  - **Pengembalian koin:** setiap Saluran Air yang dibuang dikembalikan **25 Koin** (harga belinya), misalnya 3 buah = +75 Koin.
  - Muncul toast *"Saluran Air sudah dihapus dari game — 3 buah di kebunmu dikembalikan jadi +75 Koin."*
  - Save langsung disimpan ulang, jadi koin tidak dikembalikan dua kali saat dimuat lagi.
  - Tabel `REMOVED_DECOR_REFUND` di `catalog.ts` siap dipakai bila ada dekor lain yang dihapus kelak.
- **Kunjungi Kebun:**
  - Kode offline lama (`TA1…`) dan snapshot kebun online yang masih berisi Saluran Air dimuat aman lewat `sanitizeFarm` yang sama, tanpa error.
  - Kebun yang dikunjungi tidak memberi koin.
- **Pengaman tambahan:** renderer dekor, peta okupansi grid, serta harga jual dan pengembalian dekor kini memakai pencarian yang aman (`?.` / lewati id yang tidak dikenal). `getDecorGeometry` mengembalikan geometri kosong alih-alih crash.

## Versi 1.17 — Tutorial 2 Tahap: "Langsung Praktik" & "Lewati Semua" + Banner Pengingat 8 Detik

### Tutorial awal dibagi 2 tahap tegas
- **Tahap 1 — Kenalan Tombol (7 langkah):** Info kebun/level/jam, Koin·Air·Keranjang, Surat & Tugas, Riset Pasar, Mode Main·Dekor·Kunjungi, Kamera·Jeda·Layar Penuh, Gerak·Benih·Aksi.
  - Kartu di tengah layar berlabel *"Tahap 1 · Kenalan Tombol · 1/7"* dengan 7 titik progres.
  - Tombol skip kini bertuliskan **Langsung Praktik »** (hijau, sekunder) menggantikan *"Lewati Tutorial"*. Tombol **Lanjut** tetap ada.
- **Tahap 2 — Praktik (11 langkah):** gerak → buka surat & terima tugas → Riset Pasar → naik motor ke Pasar Kota → beli benih → pulang → tanam → ambil air & siram → panen & jual → tombol Buka/Tutup kios → tidur.
  - Balon Pak Tani berlabel *"Tahap 2 · Praktik · 1/11"* dengan 11 titik progres.
  - Tombol sekunder kecil **Lewati Semua** (abu-cokelat transparan, tidak mencolok) ada di balon, kartu pilihan kios, dan kartu tawaran tidur.

### "Langsung Praktik" (Tahap 1)
- Sisa pengenalan tombol dilewati dan tutorial **langsung lanjut ke langkah praktik pertama** (Gerak), bukan menghilang. Jarak tempuh dihitung dari nol.
- Tahap 1 tidak memberi item, modal, atau kontrol khusus (joystick sudah aktif sejak awal), sehingga tidak ada state yang terlewat atau soft-lock.
- Muncul banner pengingat 8 detik: *"Pengenalan tombol dilewati. Kamu bisa membaca panduan lengkap kapan saja di **Menu Jeda (⏸)**."*

### "Lewati Semua" (Tahap 2)
- Tutorial ditandai selesai seperti sebelumnya, lalu muncul banner 8 detik: *"Tutorial dilewati. Panduan lengkap & cara bermain bisa dibuka kapan saja di **Menu Jeda (⏸)**."*
- **Antrean Panduan Fitur** menunggu selama banner tampil (tidak menumpuk), lalu otomatis lanjut setelah banner hilang atau ditutup.

### Banner pengingat 8 detik
- **Terpisah dari toast biasa** (`reminder` di store), jadi tidak pernah tertimpa. Toast baru otomatis digeser tepat di bawah banner.
- `pushToast` kini menerima `durationMs` opsional (default 3 detik).
- **Tidak memblokir gameplay** (`pointer-events: none`): pemain tetap bisa berjalan dan praktik sambil membaca.
  - Tombol **×** mungil (24–26px) menutup banner lebih cepat.
  - Membuka Menu Jeda juga menutupnya.
  - Bilah waktu tipis di dasar banner menunjukkan sisa durasi.
- Ikon info biru dan chip ⏸ mini yang mirip tombol Jeda asli. Teks maks. 2 baris tanpa elipsis.
- Posisi di bawah Top Bar, di kanan balon Tahap 2 (atas ≥ 52, kanan ≥ 68), mengikuti aturan penghindar toast (menyingkir dari kartu Panduan).
  - Bila celahnya terlalu sempit untuk 2 baris (HP < ±800px atau font perangkat lebar; diukur sekali, bukan per frame), banner pindah ke **tengah-bawah** di antara joystick dan tombol Benih/Aksi.
  - Disembunyikan sementara saat modal, perjalanan motor, tidur, atau popover Level/Cuaca terbuka.
- **Tombol Jeda (⏸) berdenyut lembut ±3,5 detik:** cincin emas (transform/opacity) dan border keemasan, tanpa setState per frame.

### Zona aman balon tutorial (HP landscape)
- Balon Pak Tani (Tahap 2 dan mini-tutorial Distrik) pindah ke **atas 52px · kiri 64px** dengan lebar ≤ 288px, sehingga tidak menempel ke tombol Surat/Tugas.

## Versi 1.18 — Mode Etalase Kios (Gaya Warung, Versi Perkebunan)

### Akses masuk & keluar
- Dekat Kios, tombol aksi kini **Jaga Kios**. Bila Joko sudah direkrut & aktif, tombolnya **Bantu Jaga**.
  - Sub-teks menunjukkan status, misalnya *"2 pelanggan menunggu"*, *"Menunggu pelanggan"*, *"Kios tutup"*, atau *"Tutup · buka 06:00"*.
  - Tombol ini menggantikan tombol *Layani Pelanggan* / *Buka Kios* lama.
- Ketuk tombol itu untuk membuka **Mode Etalase Kios**: overlay layar penuh di atas `<Canvas>`. Dunia 3D tidak di-unmount, jadi jam, pelanggan, dan pekerja tetap berjalan.
- Keluar lewat **Kembali ke Kebun** (kanan atas) atau tombol `Esc`. Isi meja kemasan yang belum diserahkan kembali ke rak.

### 3 zona (muat 1 layar HP landscape 360–410px, tanpa scroll)
1. **Atas**
   - **Mini-HUD:** Koin, Jam + tombol **BUKA / TUTUP** kios, badge `Tier N • Nama Kios` (+ bonus harga), dan **Kembali ke Kebun**.
   - **Baris tiket pesanan** `#1…#N`: badge 👑 VIP, ikon × jumlah, dan **bar kesabaran** hijau → kuning → merah (animasi CSS, tanpa setState per frame).
     - #1 (paling lama menunggu) dipilih otomatis. Ketuk tiket lain untuk mendahulukan pelanggan lain; isi meja disesuaikan otomatis dan yang tidak dipesan kembali ke rak.
     - Pelanggan yang masih berjalan tampil *"🚶 Sedang datang…"*.
     - Antrean kosong menampilkan status ramah: *"Menunggu pelanggan mampir..."*, *"Kios sedang tutup — tekan BUKA…"*, *"Kios tutup malam…"*, *"Hujan deras…"*, atau *"Belum ada hasil panen…"*.
2. **Tengah**
   - **Rak etalase (±68%):** grid 5×2 berisi semua komoditas yang sudah terbuka atau ada stoknya, ditambah **Telur** bila punya kandang atau stok telur.
     - Tiap wadah menampilkan ikon, nama, **badge stok** (stok keranjang − isi meja kemasan; redup bila 0), **harga satuan** (tren ×1,5 + bonus Tier Kios + Hari Pasar Raya), dan **🔥 Ramai** untuk komoditas tren.
     - Ketuk wadah = +1 ke meja kemasan, dengan efek pop dan suara. Item yang tidak dipesan atau melebihi jumlah pesanan ditolak dengan petunjuk ramah.
   - **Pelanggan (±32%):** avatar SVG berwarna sama dengan NPC 3D. Pelanggan VIP berpakaian Chef/Turis dengan cahaya emas.
     - Nama, mis. *Bu Sari* atau *Chef Arif*, dan indikator antrean di belakangnya (`+2 antre`).
     - **Balon dialog natural**, mis. *"Bungkusin 3 Jeruk dan 2 Tomat segar ya!"*, dengan checklist `🍊 2/3 · 🍅 0/2`.
3. **Bawah**
   - **Meja kemasan:** chip item, ketuk untuk mengembalikan 1 ke rak.
   - **ULANG** mengosongkan meja kemasan.
   - **BUNGKUS / SERAHKAN** redup dengan teks *"Pilih Sesuai Pesanan (2/5)"* selama isi belum cocok. Begitu cocok 100%, tombol menyala hijau: **`SERAHKAN • +145 Koin`** *untuk [nama]*.
     - Saat ditekan, transaksi memakai penjualan resmi `serveCustomer`: Koin, EXP, Tugas Harian, statistik/Pencapaian, dan bonus VIP.
     - Koin terbang ke pill Koin, lalu etalase otomatis pindah ke pelanggan berikutnya.
- Rumus harga kini satu sumber (`saleQuote` di `systems/KioskCounter.ts`), dipakai penjualan pemain, Joko, dan tombol SERAHKAN, sehingga angkanya selalu sama.

### Visual & slot mengikuti Tier Kios
| Tier | Visual | Tiket |
|---|---|---|
| **1 · Kios Kayu** | Kanopi kain garis (warna kanopi kebunmu) bertepi lengkung, papan kayu hangat `#8B5A2B`/`#D9B38C`, wadah anyaman bambu, alas **kantong kertas** cokelat | 3 |
| **2 · Kios Buah Lebar** | Kanopi lebih lebar + **deretan lampu gantung**, **rak kayu bertingkat dua**, **peti kayu** berlabel **papan tulis kapur**, **timbangan kuningan**, **keranjang belanja**, badge +10% | 4 |
| **3 · Pasar Mini Tropis** | **Etalase kaca** berbingkai mahoni & **lis emas**, latar mahoni dengan **lampu sorot**, **papan nama kebunmu** + badge **+25% Harga Jual**, aksen daun tropis, **kotak premium berpita** (pita emas untuk VIP) | 5 |

### Joko (Pekerja Penjual) — Co-Op Membantu Mengisi Kemasan
- Saat etalase **tertutup**, Joko tetap berjualan otomatis seperti biasa.
- Saat etalase **terbuka**, Joko **tidak** menyelesaikan pesanan diam-diam di latar, jadi pelanggan #1 tidak tiba-tiba hilang. Status Joko: *"🧺 Membantu bungkus di etalase"*.
  - Joko memasukkan **1 item yang dibutuhkan** pelanggan aktif ke meja kemasan setiap **2,2 dtk (Lv. 1)**, **1,6 dtk (Lv. 2)**, atau **1,1 dtk (Lv. 3)**, selama stoknya ada.
  - Wadah dan chip berkilau saat Joko menaruh item. Badge **`👨‍🌾 Joko Lv. X Membantu Bungkus`** punya bar progres.
  - Pemain tetap bebas mengetuk sendiri dan menekan SERAHKAN.
- Joko diistirahatkan di Kelola Pekerja → badge *"Joko diistirahatkan · bungkus manual"* (tanpa auto-isi). Belum direkrut → tanpa badge.
- **Kembali ke Kebun** → Joko langsung melanjutkan jualan otomatisnya.

### Tutorial & Panduan Fitur
- **Langkah jual tutorial:**
  - Teks: *"…tekan Jaga Kios, lalu BUKA kios di etalase."* Panah menunjuk **Jaga Kios**.
  - Di dalam etalase panah berurutan ke **BUKA**, wadah yang dipesan (*"Ketuk Wortel!"*), lalu **Serahkan!**.
  - Setelah diserahkan, tutorial lanjut ke langkah Buka/Tutup Kios dan etalase **menutup sendiri** (tanpa soft-lock).
- **Panduan Fitur baru `highlight_kiosk_counter` — "Mode Etalase Kios"** (17 fitur):
  - Muncul saat etalase pertama kali dibuka setelah tutorial.
  - 3 langkah: Tiket Pesanan → Bungkus & Serahkan → Etalase ikut Tier Kios (+ bantuan Joko).
  - **Lihat Petunjuk** dari luar etalase mengarahkan ke Kios.
- Kartu baru **Mode Etalase Kios** di Cara Bermain.

## Versi 1.19 — Rombak Visual Mode Etalase Kios (Konter Warung + Kantong Plastik)

### Atas: kanopi kios dinamis + tiket pesanan menggantung
- **Mini-HUD** ringkas: Koin, Jam + **BUKA / TUTUP**, badge `Tier N • Nama Kios` (Tier 3 + papan nama kebun + `+25% Harga Jual`), dan **Kembali ke Kebun**.
- **Fasad atap & latar mengikuti `kioskTier`:**
  | Tier | Atap & rangka | Latar area antrean | Tiket |
  |---|---|---|---|
  | **1 · Kios Kayu** | Kain kanopi bergelombang (warna kanopi kebunmu), balok & tiang kayu `#8B5A2B` | Jalan tanah, pagar kayu, pepohonan hijau | 3 |
  | **2 · Kios Buah Lebar** | Kanopi lebih lebar + **deretan lampu gantung hangat**, rangka kayu berlapis | Jalan desa ramai: rumah warna-warni & bendera umbul-umbul | 4 |
  | **3 · Pasar Mini Tropis** | Atap mahoni dengan **lis emas**, **lentera gantung** berayun, tiang mahoni berlis emas | Distrik pasar kota: gedung berjendela, umbul-umbul, lentera merah | 5 |
- **Tiket krem menggantung** dengan tali di bawah balok kanopi (sedikit miring). Isinya nomor `#1…#N`, `👑 VIP`, ikon×jumlah, dan **✓ hijau otomatis** begitu item itu sudah lengkap di kantong pelanggan aktif. **Bar kesabaran** ada di tepi bawah tiket.

### Tengah-kiri: lemari etalase kayu & kaca 2 tingkat
- Grid 5×2 di dua papan rak, berbingkai khas tier: kayu pedesaan (T1), kayu pasar berlampu di atas etalase (T2), mahoni + lis emas + sorot lampu (T3). **Kaca** memantulkan cahaya tanpa menghalangi ketukan.
- **Keranjang bundar berisi tumpukan ilustrasi** buah, sayur & telur (keranjang anyaman bambu T1, rotan T2, keramik putih berbingkai emas T3).
  - Jumlah tumpukan ikut stok: 1 → 1 buah, 2 → 2, 3–4 → 3, ≥5 → 5.
  - Stok 0 = keranjang kosong dan meredup.
- **Papan label putih** di depan tiap keranjang berisi nama dan harga satuan (tren ×1,5 + bonus Tier + Hari Pasar Raya), plus badge **sisa stok** dan **🔥 Ramai**.

### Tengah-kanan: antrean pelanggan beranimasi (= NPC 3D)
- **`KioskCustomerSprite.tsx`** dibangun dari bagian yang **sama dengan model NPC 3D** (`getNpcGeometry`), memakai warna baju, celana, kulit, rambut, dan topi persis dari data NPC:
  - Kepala besar dengan rambut, mata oval berkilau, pipi merah muda, dan senyum. Torso berpita celana, lengan baju dengan tangan, kaki celana, dan sepatu `#3E2723`.
  - Topi lidah (warna topi), **caping** kerucut `#E8C25A`, **kerudung**, **topi koki** putih menggembung, **topi pantai** dengan pita merah muda dan bunga kuning, atau **cepol rambut** bila tanpa topi.
  - **Celemek + syal merah + kancing** (Chef VIP), **kemeja bunga + kamera + kacamata hitam** (Turis VIP), **saku putih** (warga biasa). Pelanggan VIP diberi cahaya emas.
- **#1** berdiri di depan konter dengan **animasi napas**, ditemani **balon dialog putih** bergaya warung, mis. *"Bungkusin 2 Wortel sama 1 Tomat segar, Bang!"*, dengan checklist live `🍊 0/3 · 🍅 0/2`.
- **#2, #3, …** berjejer di belakang, makin kecil (efek perspektif), dengan **bulatan nomor** di atas kepala.
- **Animasi real-time (transisi CSS `transform`, tanpa setState per frame):**
  - Setelah dibungkus, #1 **tersenyum memegang kantong terikat** lalu **berjalan keluar ke kanan** dengan langkah kaki, ayunan lengan, dan badan naik-turun.
  - #2 **berjalan maju** ke depan konter.
  - Pelanggan baru **berjalan masuk dari kanan** ke ujung barisan.
  - Mengetuk tiket lain membuat pelanggan itu berjalan ke depan konter.
  - Pelanggan yang kesabarannya habis pergi **tanpa kantong dengan wajah sedih**.

### Bawah: Meja Bungkus & mekanik Kantong Plastik
- Meja kosong bertuliskan **"Ambil Kantong Plastik dulu"**. Tombol **Kantong Plastik** (tumpukan kantong) **berkedip lembut** selama pelanggan #1 menunggu.
- Mengetuk buah sebelum mengambil plastik membuat tombol **Kantong Plastik memantul** dan muncul *"Ambil Kantong Plastik di kanan dulu!"*.
- Setelah diambil, **kantong terbuka** muncul di tengah meja: **plastik pasar bening** (T1), **plastik berlabel "SEGAR"** (T2), atau **kantong belanja premium berpita** (T3, pita emas untuk VIP).
  - Tiap item **melayang jatuh masuk** dan menumpuk di dalam kantong; tidak bisa melebihi jumlah pesanan.
  - Chip `Jeruk ×2/3` di samping kantong bisa diketuk untuk mengembalikan 1 item.
- **ULANG** mengosongkan kantong dan mengembalikan semua isinya ke etalase.
- **BUNGKUS** menampilkan `BUNGKUS • [Nama] • [Total] Koin` dan menyala hijau begitu isi **100% sesuai pesanan**.
  - Saat ditekan, kantong **diikat** dan terbang ke pelanggan, koin terbang ke pill Koin, dan muncul pil `+Koin · +EXP` (VIP: *"⭐ VIP puas!"*, menggantikan toast yang dulu menutupi balon). Koin, EXP, Tugas Harian, dan Pencapaian dicatat lewat penjualan resmi.
  - Antrean langsung maju, dan pelanggan berikutnya butuh kantong baru.

### Joko (Co-Op) · Tutorial · Panduan
- **Joko aktif:** penjualan instan di latar tetap dijeda selama etalase terbuka.
  - Joko **mengambilkan Kantong Plastik** bila meja belum ada plastiknya, lalu memasukkan 1 item pesanan tiap **2,2 / 1,6 / 1,1 dtk** (Lv. 1–3).
  - Status di sudut meja: *"Joko Lv. X Mengambil Plastik / Membantu Bungkus"*. Tombol **Kembali ke Kebun** mengembalikan Joko ke jualan otomatis.
- **Tutorial jual pertama** memandu berurutan: **Jaga Kios → BUKA → Ambil Kantong Plastik! → Ketuk Wortel! → Bungkus!**, lalu etalase menutup sendiri dan tutorial lanjut tanpa soft-lock.
- Panduan Fitur **Mode Etalase Kios** dan kartu Cara Bermain diperbarui (langkah 2: *Kantong Plastik & Bungkus*).
- Tes otomatis baru `e2e_v119` (120 cek) menggantikan `e2e_v118`, karena mekanik kantong mengubah alurnya.

## Versi 1.20 — Mode Etalase Kios Sudut Pandang Penjual (First-Person POV)

Mode Etalase Kios kini dilihat **dari balik meja pedagang**: satu ruang pandang yang menyatu, tanpa kotak dashboard terpisah. Susunannya 4 lapisan dari atas ke bawah (`KioskCounterModal.tsx`, grid satu kolom, semua muat 1 layar di 800×360 & 844×390).

### 1 · Atas: kanopi, tiang, papan tanda & tiket menggantung
- **Mini-HUD**: Koin, Jam + **BUKA / TUTUP**, badge `Tier N • Nama Kios` + pil **bonus harga jual permanen** (`+0%` redup di Tier 1, `+10%`, `+25%`), dan **Kembali ke Kebun**.
- **Tiang kayu kiri & kanan** membingkai pandangan, **kanopi bergelombang** di atas, dan **papan tanda gantung** di tiang kanan yang naik kelas mengikuti Tier.
- **Tiket krem** `#1…#3/4/5` menggantung di bawah kanopi: `👑 VIP`, ikon×jumlah dengan **✓ hijau** begitu item sudah lengkap di kantong, dan bar kesabaran.

### 2 · Seberang meja: pelanggan setengah badan
- `KioskCustomerSprite` punya mode **`bust`** (pinggang ke atas, tanpa kaki): warna baju, sabuk celana, kulit, rambut, topi & aksesori tetap **persis NPC 3D**. Potongan pinggang selalu tersembunyi di balik papan meja peti.
- **#1** berdiri di tengah depan dengan animasi napas dan **tangan menunjuk/memilih**, dengan **balon dialog putih** di samping kepala (ucapan + checklist live).
- **#2, #3, …** berdiri di belakang/samping, lebih kecil, dengan bulatan nomor di atas kepala.
- Animasi transisi CSS: #1 yang dilayani tersenyum memegang **kantong terikat** lalu berjalan keluar ke kanan, #2 maju ke depan, pelanggan baru berjalan masuk dari samping.
- Ukuran & posisi sprite dihitung dari jarak tepi bawah tiket ke bibir meja (ResizeObserver), sehingga **tidak ada ruang kosong raksasa**: kepala #1 tepat di bawah tiket, pinggang di balik peti.

### 3 · Tengah: deretan peti kayu di atas meja
- Tiap komoditas berupa **peti kayu** berisi tumpukan buah/sayur/telur (stok 1 → 1, 2 → 2, 3–4 → 3, ≥5 → 5; Tier 2 sampai 7 bila stok ≥ 7). Stok 0 = peti kosong redup.
- **Label nama + harga** tertempel di papan depan peti, **stiker stok** di sudut kiri atas, dan stiker **🔥 Ramai** di sudut kanan atas. Semuanya menempel pada peti, tidak melayang.

### 4 · Depan bawah: Meja Bungkus
- Meja kosong menampilkan placeholder putus-putus **"Ambil Kantong Plastik dulu"**.
- Mengetuk peti sebelum mengambil plastik membuat tumpukan **Kantong Plastik** memantul dan muncul *"Ambil Kantong Plastik dulu!"*.
- Setelah diambil, kantong terbuka berdiri di tengah meja dan item melayang masuk, tidak pernah melebihi jumlah pesanan.
- Kontrol kanan:
  - **Kantong Plastik** berkedip saat meja kosong dan #1 menunggu.
  - **ULANG** mengosongkan kantong.
  - **`BUNGKUS • [Nama] • [Total] Koin`** hanya aktif bila isi 100% pas. Saat ditekan, kantong diikat dan diserahkan, lalu Koin/EXP/Tugas/Pencapaian dicatat lewat penjualan resmi dan antrean maju.

### Sinkron Tier Kios (visual · slot · bonus)
| Tier | Visual | Slot | Bonus |
|---|---|---|---|
| **1 · Kios Kayu** | Kanopi terpal bergaris (warna kanopi pemain), papan tanda kayu rustik *"Buah & Sayur Segar!"*, meja papan rustik, peti standar, plastik bening, latar jalan tanah & pepohonan | 3 | +0% |
| **2 · Kios Buah Lebar** | Deretan peti lebih lebar & penuh, papan tanda berbingkai, **untaian lampu hangat** di bawah kanopi, **timbangan kuningan** di sudut meja, plastik berlabel SEGAR, latar jalan desa ramai | 4 | +10% |
| **3 · Pasar Mini Tropis** | Mahoni berlis emas, **lampu sorot hangat** di atas tiap peti, papan nama berbingkai emas berisi **nama kebun + "+25% Harga Jual"**, **tanaman tropis mini**, kantong premium berpita (emas untuk VIP), latar pasar kota | 5 | +25% |

### Joko · Tutorial · Panduan
- **Joko:**
  - Jualan otomatis di latar dijeda selama etalase terbuka.
  - Di sudut Meja Bungkus tampil *"👨‍🌾 Joko Lv. X · Membantu Bungkus"*.
  - Joko mengambil kantong bila belum ada, lalu memasukkan 1 item pesanan tiap 2,2 / 1,6 / 1,1 dtk (Lv. 1–3).
  - Kembali ke Kebun → Joko melanjutkan jualan otomatis.
- **Tutorial** tetap berurutan **Kantong Plastik → peti yang dipesan → BUNGKUS** tanpa soft-lock. Label panah untuk peti diletakkan di bawah peti, sehingga pelanggan & balon tetap terlihat.
- **Panduan Fitur "Mode Etalase Kios"** dan kartu Cara Bermain diperbarui (balik meja, peti kayu, slot & bonus per Tier).
- Tes otomatis baru `e2e_v120` (138 cek) menggantikan `e2e_v119`. Cek barunya meliputi: adegan menyatu tanpa kotak lama, sprite setengah badan tanpa kaki dengan pinggang tersembunyi, label/stiker menempel di peti, jarak kepala–tiket, balon di samping kepala, papan tanda/bonus/slot per Tier, dan Joko di sudut meja.

## Versi 1.21 — Pelanggan Dewasa, Antrean Natural, Keranjang Melimpah & Kantong Plastik Realistis

### 1 · Pelanggan #1 langsung memesan saat tiba
- **Penyebab bug:** di dunia 3D, pelanggan baru berjalan ±10 dtk dari ujung jalan ke kios (`NPC_SPEED` 2,1). Di etalase 2D ia sudah tampak berdiri di depan meja, tetapi fasenya masih `WALKING_TO_SLOT`, sehingga balon pesanannya tidak muncul dan terasa menunggu pelanggan #2.
- **Perbaikan:** selama Mode Etalase terbuka, `tickNpcs` membuat pelanggan tiba (`WAITING`) tepat setelah animasi jalan masuk 2D (`COUNTER_ARRIVE_MS` = 1,7 dtk). `counterSync` langsung memilihnya sebagai #1 dan balon pesanan muncul begitu ia sampai di depan meja, tanpa menunggu pelanggan lain.
- *"Menunggu pelanggan mampir..."* hanya tampil bila antrean benar-benar kosong atau kios tutup.

### 2 · Satu skala kanonik
- Tinggi sprite #1 kini dihitung dari **baris grid etalase** (tetap per ukuran layar), tidak lagi dari isi tiket. Pelanggan pertama dan berikutnya selalu sama besar.
- Semua antrean di belakang memakai skala tetap **0,86×**. Saat #2 maju ke depan, ukurannya bertambah halus selama berjalan, tidak melompat.

### 3 · Jalan santai dari kiri atau kanan
- Masuk, maju antrean, dan keluar memakai transisi **1,6 dtk `cubic-bezier(0.22, 1, 0.36, 1)`**, ditambah ayunan langkah `ks-walkbob` (±3 siklus per perjalanan), ayunan lengan, dan badan sedikit condong ke arah jalan.
- Setiap pelanggan menyimpan **`entrySide`** (sisi jalan tempat ia muncul di dunia 3D). Ia masuk dari luar layar kiri (-110%) atau kanan (+110%), lalu pergi ke sisi tujuannya (`exitX`).
- Saat BUNGKUS, #1 **berdiri menerima kantong dulu** (±1 dtk), baru berbalik pergi. #2 mulai maju saat #1 berbalik. Jadwal jalan dihitung sinkron di render, jadi jedanya ikut di frame yang sama.

### 4 · Proporsi manusia dewasa
- `KioskCustomerSprite` digambar ulang (viewBox 100×130):
  - Kepala oval dewasa dengan rahang, alis, hidung, dan telinga; leher; bahu ±1,65× lebar kepala; torso penuh sampai garis meja.
  - Lengan baju pendek, lengan bawah, dan tangan.
- Pelanggan #1 **menunjuk ringan ke keranjang yang dipesan**. Sisi lengan dan sudutnya dihitung dari posisi keranjang di layar.

### 5 · Profil NPC terpusat (3D = 2D)
- `src/data/npcProfiles.ts` menyimpan id, nama, `gender`, `hasHijab`, warna kulit/baju/celana, jenis topi, `hairStyle`, dan VIP.
- **Validasi ketat nama ↔ gender:**
  - Laki-laki: Pak/Mas/Bang/Tuan dan Chef Arif.
  - Perempuan: Bu/Mbak/Kak/Nyonya, termasuk Nyonya Clara (Turis VIP).
  - Nama disimpan saat pelanggan muncul, tidak kembar dalam satu antrean, dan **tidak ada lagi "Bu Sari" laki-laki**.
- **Variasi penampilan:**
  - Perempuan: **berkerudung** (pastel/hangat, menutup kepala dan leher, menjuntai rapi di dada), rambut **kuncir kuda / sebahu / cepol**, atau topi kebun.
  - Laki-laki: rambut pendek rapi, **peci** hitam, topi cap, caping, atau topi koki (VIP).
- Model 3D (`AssetRegistry.getNpcGeometry`) dan ilustrasi 2D memakai `resolveLook` yang sama:
  - Juntaian kerudung di dada (tanpa saku), kuncir kuda di sisi kanan-belakang dengan ikat rambut, dan rambut sebahu.
  - Data lama tanpa gender disimpulkan secara deterministik dari tampilannya.
- Pekerja (Budi/Siti/Joko/Rina) dan warga kota diberi gender eksplisit.

### 6 · Keranjang anyaman melimpah sesuai stok
- Deretan peti diganti **keranjang anyaman** (bambu T1 · rotan T2 · mahoni berlis emas T3) dengan bukaan oval yang memperlihatkan isinya. Kepadatan mengikuti stok aktual:
  | Stok | Tampilan |
  |---|---|
  | 0 | keranjang kosong (anyaman dalam terlihat) & redup |
  | 1–3 | lapisan dasar di dalam keranjang (1–3 buah) |
  | 4–8 | penuh rata bibir keranjang (7 buah) |
  | ≥ 9 | **melimpah menggunung** di atas bibir keranjang (13 buah) |
- Badge stok dan 🔥 Ramai menempel di **bibir depan** keranjang. Label nama + harga ada di badan depannya.

### 7 · Kantong Plastik belanja realistis
- Kantong semi-transparan berlipat dengan **dua gagang kiri-kanan**, lipatan alami, dan kilau tipis. Isi tampil di antara lapisan plastik belakang dan depan.
- Gaya per Tier:
  - T1: plastik pasar bening.
  - T2: plastik hijau berlabel SEGAR.
  - T3: kantong premium krem berpita (pita emas untuk VIP).
- **Tahapan animasi:**
  1. **Diambil:** plastik terbentang dari lipatan pipih lalu mengembang di tengah meja (`kc-unfold`).
  2. **Diisi:** tiap item **melesat dari keranjangnya** ke mulut plastik dan tersusun dengan **ukuran normal** (±22 px, bukan ikon mini). Plastik bergoyang ringan setiap kali item masuk.
  3. **BUNGKUS:**
     - Kedua gagang ditarik dan **diikat simpul** di atas kantong (pita meletup di T3), lalu kantong terangkat sedikit.
     - Kantong diserahkan dan simpulnya mendarat **tepat di tangan pelanggan #1**. Ia tersenyum memegangnya, lalu berjalan pergi.
- Perk Tier Kios (3/4/5 slot, +0/10/25%), bantuan Joko, dan tutorial (Kantong Plastik → keranjang → BUNGKUS) tetap utuh. Etalase tutorial kini menutup sendiri setelah serah terima selesai.
- Tes otomatis baru `e2e_v121` menggantikan `e2e_v120`.

## Versi 1.22 — Latar Kebun Seragam, Waktu Pagi–Malam & Cuaca Dinamis di Etalase Kios

### Latar kebun di semua Tier
- Latar di seberang meja kini **sama di Tier 1–3**: tepi kebun tempat kios berdiri di peta. Isinya jalan tanah di depan kios, pagar kayu kebun, perbukitan hijau, semak, pepohonan rindang, dan dua pohon kelapa.
- **Gedung kota di Tier 3 dan deretan rumah di Tier 2 dihapus.** Yang berubah saat upgrade hanya **bangunan & perlengkapan kios**:
  - **T1 · Kios Kayu:** kanopi terpal bergaris, tiang/balok kayu, papan rustik "Buah & Sayur Segar!", bohlam gantung sederhana; 3 slot, +0%.
  - **T2 · Kios Buah Lebar:** kanopi lebar dengan deretan bohlam hangat, tiang berlapis, papan berbingkai, timbangan kuningan; 4 slot, +10%.
  - **T3 · Pasar Mini Tropis:** mahoni berlis emas, lentera gantung, papan nama emas berisi nama kebun + "+25% Harga Jual", tanaman tropis mini, kantong premium berpita; 5 slot, +25%.
- Lentera dan bohlam kini menggantung di tali di sisi tiang (di bawah tiket), sehingga nyalanya terlihat.

### Waktu Pagi–Malam real-time (`src/systems/KioskEnv.ts`)
| Waktu | Langit & suasana | Lampu kios |
|---|---|---|
| **Pagi** 06:00–10:59 | biru muda hangat, matahari pagi di kiri | mati |
| **Siang** 11:00–14:59 | biru cerah terang, matahari tinggi | mati |
| **Sore** 15:00–18:59 | amber → coral → biru senja, matahari jingga turun ke kanan | **temaram mulai 17:30** |
| **Malam** 19:00–05:59 | indigo gelap berbintang + **bulan sabit**; pohon & jalan meredup | **terang hangat** + cahaya hangat di meja & keranjang |
- Semua berubah langsung saat jam berjalan, termasuk ketika pemain sedang di dalam etalase. Pukul 19:00 langit menjadi malam, lampu menyala, kios tutup sendiri, dan pelanggan pulang.
- Lapisan langit berganti dengan transisi CSS 2,4 dtk. Posisi matahari diperbarui tiap 30 menit in-game. Tidak ada `setState` per frame.

### Cuaca dinamis: visual + efek gameplay nyata
- **Pill Status Waktu & Cuaca** di Mini-HUD, misalnya `☀️ Cerah • Pagi`, `☀️ Cerah • Sore Ramai`, `⛅ Mendung • Siang`, `🌧️ Hujan Ringan • +15% Tip`, `⛈️ Hujan Deras • Kios Tutup`, `🌙 Cerah • Malam`.
- Efek yang sedang berlaku juga diumumkan lewat notifikasi saat etalase dibuka atau saat cuaca/waktu berubah. Selama etalase terbuka, notifikasi tampil di atas baris tiket, tidak menutupi wajah pelanggan.

| Cuaca | Visual | Efek gameplay |
|---|---|---|
| **Cerah** | langit bersih, awan putih bergerak perlahan | normal; **Jam Ramai Sore 15:00–18:59 → pelanggan datang 25% lebih cepat** |
| **Mendung (berangin)** | langit kelabu, awan gelap lebih cepat, **dedaunan, papan tanda & lentera bergoyang angin** | pelanggan cenderung **memborong +1–2 item** (75% peluang, tidak melebihi stok) |
| **Gerimis / Hujan ringan** | langit gelap, **rintik hujan miring** di latar (di belakang kanopi: meja & buah tetap kering), jalan tanah basah berkilau & genangan, **pelanggan berpayung** (warna sama dengan payung 3D) | pelanggan **25% lebih jarang**, tapi setiap pesanan memberi **Bonus Tip Hujan +15% Koin**, terlihat di chip `☔ +15% Tip Hujan` pada tombol BUNGKUS dan di notifikasi koin |
| **Hujan Deras** | hujan lebat + **kilatan petir** | **kios otomatis TUTUP**, tanpa pelanggan baru, papan **TUTUP** + *"Hujan deras — kios tutup sementara sampai reda ⛈️"* |
| **Malam** | langit berbintang & bulan sabit | **kios TUTUP**, papan + *"Kios tutup malam — buka lagi pukul 06:00 🌙"* |

- Tip dihitung di `saleQuote` (rumus tunggal), jadi berlaku sama untuk BUNGKUS di etalase, layanan langsung di kebun, dan jualan otomatis Joko.
- Laju kedatangan memakai `customerSpawnGap` di `tickNpcs`.
- Saat hujan deras, pilihan BUKA pemain tetap tersimpan. Begitu hujan reda di jam operasional, kios **otomatis kembali siap melayani**.
- Tes otomatis baru `e2e_v122` (238 cek) menggantikan `e2e_v121` dan tetap memuat seluruh cek v1.21.

## Versi 1.23 — 12 Petak, Tutorial Belanja di Pasar Kota, Animasi Pelanggan, Combo & Kualitas Super

### Lahan awal & tutorial praktik baru
- **New Game langsung punya 12 petak tanah** rapi 4×3 (x15–18 · z28–30) di kiri jalan setapak utama. Tanah bisa dilalui, jadi semua petak terjangkau dari jalan depan rumah, jalan utama, dan lorong di bawahnya.
- **Modal awal 200 Koin tanpa benih awal**: cukup untuk 6 benih Wortel (60) + 6 benih Tomat (90) + cadangan 50, jadi pemain tidak terkunci. Bila sisa Koin kurang untuk melengkapi 6 + 6 benih, Pak Tani otomatis menambah modal.
- Tahap 1 (Kenalan Tombol, tombol **Langsung Praktik** + banner pengingat 8 dtk) tetap sama. **Tahap 2 · Praktik** (tombol kecil **Lewati Semua**) kini 10 langkah:
  1. Gerak → naik motor ke **Distrik Pasar Kota**.
  2. Beli **6 benih Wortel + 6 benih Tomat** di Toko Benih. Panah menuntun tombol +5 lalu +1. Progres `Benih Wortel: X/6` · `Benih Tomat: Y/6` tampil di balon Pak Tani dan di toko.
  3. Pulang naik motor.
  4. Tanam 12 petak (`Tertanam: X/12`).
  5. Ambil air di Sumur (1 ember = 6 siraman) dan siram ke-12 petak (`Disiram: X/12`, `🪣 Ember n/6`).
  6. **Panen** sampai semua masuk keranjang (`Dipanen: X/12`). Tunggu sebentar (tanaman yang disiram tumbuh kilat) atau tekan **Percepat**.
  7. Buka kios → **Jaga Kios** → layani pelanggan pertama.
  8. Buka/Tutup Kios.
  9. Tidur.
- Langkah Surat & Riset Pasar tidak lagi dipraktikkan (tetap dikenalkan di Tahap 1 & Panduan Fitur).
- Save lama yang tersimpan di langkah tersebut otomatis dilanjutkan ke "naik motor ke Pasar Kota".
- **Ulangi Tutorial** melengkapi petak menjadi 12 dan Koin untuk benih yang kurang.
- **Pesanan tutorial/hari pertama bervariasi acak**: Wortel saja, Tomat saja, atau Wortel + Tomat (1–2 buah). Pesanan kombinasi pelanggan biasa memakai balon 3D dua komoditas.
- **Panduan Restock**: saat kios buka/dijaga tetapi stok komoditas yang dipesan 0, banner bergaya pengingat muncul di kebun dan sebagai kartu di etalase: *"Stok panen habis! Naik motor ke **Distrik Pasar Kota** untuk membeli benih **Wortel** atau **Tomat** lagi, lalu tanam ulang di kebun."* Banner punya tombol cepat **Naik Motor ke Pasar Kota** dan tombol ×.

### Animasi pelanggan etalase
- **Jalan masuk 1,9 dtk dari luar layar**: −120% di kiri atau +120% di kanan, sesuai `entrySide`. Gerakannya `cubic-bezier(0.22, 1, 0.36, 1)` dengan ayunan langkah vertikal. #1 langsung menampilkan balon pesanan begitu tiba.
- **Status `leaving` setelah BUNGKUS**: pelanggan tidak langsung dihapus. Ia tersenyum menerima kantong terikat, **berbalik badan** (sprite tampak belakang baru: rambut/kerudung/topi dari belakang, menenteng kantong di sisi badan), lalu berjalan santai keluar layar selama 1,9 dtk. Elemen baru dihapus dari DOM setelahnya.
- #2 maju menggantikan dengan ukuran dewasa seragam serta gender & kerudung yang sesuai profil.
- Pelanggan yang pergi kecewa juga berbalik dan pergi tanpa kantong.

### Panduan Kios interaktif 3 langkah
- Tampil sekali di dalam etalase untuk pemain baru maupun lama. Statusnya disimpan di flag `hasSeenKioskCounterTutorial`.
- Ada tombol kecil **Lewati Panduan**. Panduan selesai pada penjualan pertama.
- Cincin sorot mengikuti target:
  1. **Kantong Plastik** — "Ketuk **Kantong Plastik** dulu untuk menyiapkan bungkus di meja."
  2. **Keranjang yang dipesan** — "Ketuk keranjang **Wortel / Tomat** sesuai pesanan pelanggan."
  3. **BUNGKUS** — "Pesanan lengkap! Tekan **BUNGKUS** untuk mengikat plastik & serahkan ke pelanggan."
- Kartu panduan berada di langit kanan panggung: tidak menutupi balon pesanan, keranjang, atau tombol.

### Fitur baru kios
- **⚡ Combo Layanan Kilat** (`kioskComboStreak`):
  - BUNGKUS saat kesabaran pelanggan ≥ 50% → combo +1.
  - Mulai 2x tampil lencana `⚡ Combo 3x • +10% Tip` di Meja Bungkus.
  - Bonus +5% per tingkat dari harga dasar (2x +5% … **maks. +25% di 6x+**). Chip `⚡ +X%` di tombol BUNGKUS menunjukkan bonus berikutnya.
  - Combo putus bila ada pelanggan yang kesabarannya turun di bawah 50% sebelum dilayani, pelanggan pergi kecewa, atau tombol **ULANG** ditekan.
- **✨ Kualitas Super**:
  - Pada keranjang yang dipesan (stok ≥ 1), ±28% muncul 1 item emas `✨ Super` (deterministik per pelanggan).
  - Mengetuknya memasukkan item emas berkilau ke kantong (dengan bunyi lonceng), memberi **+20% harga item itu**, dan menampilkan chip `✨ +Bonus Panen Super` di BUNGKUS.
- Combo & Super dihitung di `saleQuote` (rumus tunggal); rincian bonus tampil di notifikasi koin.
- **SFX kios** `src/audio/kioskSfx.ts` (100% sintetis Web Audio, lewat jalur SFX SoundEngine → ikut Volume SFX & Bisukan):
  - kresek plastik
  - "pop" bernada naik per item
  - lonceng halus untuk item Super
  - ikat + denting koin (+ akor naik saat Combo aktif)
  - bel konter kecil saat pelanggan VIP tiba
- Semua fitur lama tetap: POV balik meja, latar kebun, visual & bonus Tier 1–3, waktu & cuaca, Joko.
- Tes otomatis baru `e2e_v123` (361 cek di 800×360 & 844×390) menggantikan `e2e_v122` dan tetap memuat seluruh cek v1.22; regresi 16 suite (1.432 cek) hijau.

## Versi 1.24 — Perbaikan Soft-Lock Tutorial: Siram (6/10) & Panen (7/10)

**Masalahnya:** tanaman tetap tumbuh tanpa air (air hanya mempercepat). Petak yang belum disiram bisa keburu matang sendiri, atau pemain memanen tanaman yang sudah matang sebelum semua petak selesai disiram. Akibatnya balon Pak Tani sudah menampilkan `Disiram: 12/12 ✓`, tetapi langkah baru diperiksa saat ada siraman berikutnya — yang tidak pernah terjadi lagi. Tutorial pun macet.

**Perbaikan (`src/systems/TutorialGoals.ts`, `useGameStore.ts`, `GameLoops.ts`, `Interactions.ts`):**
- **Syarat langkah Siram = angka di UI.**
  - Hitungan kumulatif baru `tutorial.watered` bertambah tiap siraman, termasuk siraman hujan, selama langkah Siram.
  - `Disiram` = maks(hitungan kumulatif, 12 − petak yang masih kering).
  - Langkah lanjut bila `Disiram ≥ 12`, **atau** tidak ada lagi petak kering (tanaman yang tersisa sudah basah, sudah matang, atau sudah dipanen).
- **Langkah Panen anti-macet.**
  - `Dipanen` = maks(panen yang tercatat selama praktik, 12 − tanaman yang masih di lahan).
  - Bila lahan sudah kosong (hasilnya sudah di keranjang, mis. 31/50), langkah Panen langsung dianggap selesai dan tutorial lanjut ke Kios.
  - Panen yang terlanjur dilakukan saat langkah Tanam/Siram tetap dihitung.
- **Pengecekan otomatis:**
  - Target langkah hitungan (benih 6+6 · tanam/siram/panen 12) kini diperiksa ulang **tiap 0,5 dtk** tanpa menunggu aksi pemain.
  - Juga diperiksa setelah setiap panen.
  - Juga diperiksa **saat save dimuat**, jadi save yang sedang tertahan di `Disiram: 12/12 ✓` langsung lanjut begitu halaman dimuat ulang.
- **Prioritas Siram:** selama langkah Siram belum 12/12, tombol aksi di dekat tanaman kering selalu menjadi **Tahan Siram**, bukan Panen. Tanaman yang keburu matang di sebelahnya jadi tidak terpanen tanpa sengaja.
- Save lama tanpa hitungan siram aman: nilainya 0, dan progres dihitung ulang dari kondisi petak.
- Tes baru `e2e_v124` (36 cek, 844×390 & 800×360) menguji tiga jenis save macet yang dimuat ulang, permainan baru dengan tanaman matang duluan & panen tak sengaja, prioritas Siram, dan langkah Panen saat lahan kosong.

## Versi 1.25 — Pelanggan Berjalan Pelan, Tutorial Surat & Tugas Harian, Lalu Lintas per Zona, Warga Melintas

**1. Pelanggan berjalan pelan menuju kios**
- **Dunia 3D:**
  - Pelanggan muncul di ujung jalan desa (x 0,5 atau 39,5) dan berjalan santai ±2,1 u/dtk ke titik antrean, tanpa teleport atau lari.
  - Pelanggan baru masuk antrean aktif dan menampilkan pesanan **setelah benar-benar tiba**.
  - Selama masih berjalan, Etalase hanya menampilkan tiket `🚶 Sedang datang…`.
- **Mode Etalase:**
  - Pelanggan yang tiba dipasang dulu di luar layar (−120% / +120%) pada frame pertama (pemasangan dua tahap via `requestAnimationFrame`).
  - Ia lalu berjalan masuk **2,2 dtk** dengan ayunan langkah, berhenti di slotnya, baru membuka balon pesanan.
  - Setelah `BUNGKUS`, pelanggan berbalik membawa kantong terikat dan berjalan keluar layar selama **2,2 dtk**.

**2. Tutorial: Buka Surat & Cek Tugas Harian (kembali wajib)**
- Setelah penjualan kios pertama, dan sebelum Tidur, ada dua langkah baru:
  - **Buka Surat:** tombol `Surat` disorot. Langkah lanjut saat kotak Surat terbuka.
  - **Cek Tugas Harian:** tombol `Tugas` disorot. Langkah lanjut saat jendela Tugas terbuka.
- Tutorial kini 12 langkah. Titik progres `1/12 … 12/12` akurat, dan `Lewati Semua` tetap tersedia.
- Save lama di langkah mana pun tetap aman.

**3. Jalan & lalu lintas per zona (`src/world/RoadTraffic.tsx`)**

| Zona | Jalan | Lalu lintas |
|---|---|---|
| Kebun Kita | Jalan desa dua lajur, jejak ban, marka putus-putus | Pejalan kaki di tepi, motor dua arah di tengah, **tanpa mobil** |
| Area Pak Tani | Jalan dilebarkan selebar distrik, bahu jalan | Pejalan kaki & motor saja, **tanpa mobil** |
| Kota Pasar | Dua lajur lebar: kerb, garis tepi putih, marka tengah kuning, zebra cross | Sedan & pikap pasar, motor, pejalan kaki di trotoar, dua arah |

- **Kendaraan:**
  - Motor skuter low-poly: roda berputar, pengendara berhelm.
  - Mobil sedan dan pikap: lampu depan menyala sore, malam, atau saat langit gelap.
- **Jarak aman:** kendaraan di lajur yang sama menjaga jarak aman, melambat di belakang kendaraan lain, dan berhenti bila pemain berada di lajurnya.
- **Performa:**
  - Maks **5 entitas aktif per zona**, dari pool tetap (mesh gabungan + InstancedMesh untuk roda & lampu).
  - Gerak hanya lewat `ref.position/rotation` di `useFrame`, **tanpa setState**.
  - Hanya zona yang sedang dikunjungi yang diperbarui.

**4. Warga sekadar melintas**
- **Dunia 3D:** peran `passerby` (pria, wanita berambut, wanita berhijab) berjalan dari ujung ke ujung di ketiga zona tanpa mampir ke kios. Saat hujan deras mereka tidak muncul, dan saat hujan ringan mereka berpayung.
- **Mode Etalase:**
  - Tiap **6–11 dtk** muncul pejalan kaki setengah badan, atau pengendara motor di kejauhan, melintas di jalan belakang antrean (kiri↔kanan) tanpa berhenti.
  - Hanya animasi CSS `transform`. Maks 3 sekaligus, tidak muncul malam hari atau hujan deras.
- Tes baru `e2e_v125` (70 cek, 844×390 & 800×360) menguji jalan kaki 3D, masuk/pergi di etalase, tutorial Surat & Tugas, lalu lintas tiap zona, dan warga melintas. Regresi penuh: 18 suite, 1.540 cek lulus.

## Versi 1.26 — Kemudi Motor, Jalan Tanah Desa, Tutorial Surat & Riset di Awal, Langkah Berjalan Nyata, Pelanggan Datang Pelan

**1. Kemudi motor konsisten (`src/systems/Travel.ts`, `src/world/Motorbike.tsx`)**
- **Satu konvensi arah:** `heading = atan2(dx, dz)` dan maju = `(sin h, cos h)`. Sama dengan jalan kaki, dan sama dengan arah lampu depan mesh motor (+Z lokal).
- **Tikungan halus:** rute motor terdiri dari beberapa leg yang tikungannya dibulatkan (Bezier) lalu disampel rapat. Arah hadap selalu = garis singgung lintasan, tanpa lompatan 45°/90°.
- **Berangkat:** motor dimundurkan pelan keluar parkiran sambil berbelok (0,9 dtk, laju trapesium), berhenti, lalu melaju maju. Tidak lagi berputar 180° seketika.
  - Kebun: lajur ke barat. Kota: lajur kiri jalan. Pak Tani: lajur kiri.
  - Total waktu perjalanan tidak berubah.
- **Tiba:** belok halus masuk parkiran dan berhenti tepat dengan arah parkir.
- **Detail visual:**
  - Kedua roda berputar sesuai jarak tempuh (mundur = berputar balik).
  - Setang + garpu + roda depan berbelok mengikuti kelengkungan jalan.
  - Badan motor dan pengendara miring di tikungan.
  - Pengendara selalu menghadap setang.
- **Catatan:** saat naik motor, perjalanan berjalan otomatis (tidak dikemudikan dengan joystick).

**2. Jalan tanah alami di Kebun Kita & Area Pak Tani**
- **Marka dihapus:** semua garis putih putus-putus/marka dihapus dari kedua area.
- **Tekstur jalan tanah pedesaan:**
  - Gradasi tanah tanpa batas lajur yang tegas.
  - Bercak tanah aus di bagian yang sering dilalui.
  - Alur ban samar bergelombang.
  - Kerikil, dan rumpun rumput di tepi jalan.
  - Parkir motor Pak Tani berbingkai batu.
- **Marka jalan hanya di Distrik Pasar Kota:** garis tepi putih, marka tengah kuning, zebra cross.
- **Lalu lintas Kebun & Pak Tani:** hanya motor, lewat sesekali (jeda 7–14 dtk), santai (2,6–3,4 u/dtk), di lajur kiri/kanan jalan tanah. Pejalan kaki tetap ada.
- **Lalu lintas Kota:** lajur kiri ala Indonesia (arah timur di sisi utara, arah barat di sisi selatan).

**3. Tutorial Tahap 2 — 11 langkah baru**

| # | Langkah |
|---|---|
| 1 | Gerak |
| 2 | **Cek Surat dari Pak Tani** — sorot `Surat`, lanjut saat surat dibuka |
| 3 | **Tekan `Riset`** (baru) — sorot tombol kanan atas, lanjut saat Riset dibuka |
| 4 | Ke Distrik Pasar Kota |
| 5 | Beli 6 Wortel + 6 Tomat lalu pulang |
| 6 | Tanam 12 |
| 7 | Siram |
| 8 | Panen |
| 9 | Jaga Kios |
| 10 | Tugas Harian |
| 11 | Istirahat (Buka/Tutup Kios → Tidur) |

- Titik progres `1/11 … 11/11` akurat, dan `Lewati Semua` tetap tersedia.
- Langkah Surat di akhir tutorial dihapus.
- Save v1.25 yang berhenti di "Buka Surat" setelah penjualan pertama otomatis dilanjutkan ke Tugas Harian.

**4. Langkah berjalan nyata di Mode Etalase**

| Animasi | Gerakan |
|---|---|
| `kioskWalkStride` | Bahu & badan naik-turun tiap telapak menapak, condong ke arah jalan, bahu berayun kiri/kanan |
| `kioskArmSwing` / `kioskArmSwingAlt` | Lengan kiri & kanan berayun bergantian ±17° dari pangkal bahu |
| `kioskHeadBob` | Kepala, rambut, topi & kerudung ikut memantul |

- Dipakai pelanggan yang berjalan masuk dan keluar (tampak belakang menenteng kantong) serta warga yang melintas di latar.

**5. Pelanggan datang pelan (tanpa kedatangan "kilat")**
- **Dunia 3D:**
  - Calon pembeli berjalan **1,55 u/dtk** dari ujung jalan tanah, dengan irama langkah kaki ikut melambat.
  - Ia baru masuk antrean dan memesan setelah jaraknya ke titik antrean **< 0,35**.
- **Pulang dari kota/kunjungan:** pelanggan yang sedang berjalan **melanjutkan langkahnya** (tidak lagi "teleport" ke depan kios).
- **Mode Etalase:**
  - Pelanggan mulai dari luar layar **±125%**, berjalan masuk **2,8 dtk** dengan kecepatan tetap (`linear`) disertai langkah & ayunan tangan.
  - Balon pesanan baru muncul setelah ia sampai. BUNGKUS baru bisa diserahkan setelah ia berdiri di depan meja.
  - Saat etalase dibuka, panggung jalan kebun tampil tenang dulu (0,6 dtk), lalu pelanggan yang sudah mengantre berjalan masuk satu per satu (selang 0,7 dtk). Tidak ada lagi yang langsung berdiri di depan meja.
  - Setelah BUNGKUS, pelanggan berbalik dan berjalan santai keluar layar **2,5 dtk** sebelum dihapus.
- Tes baru `e2e_v126` (86 cek, 844×390 & 800×360) menguji kemudi motor di 4 rute, jalan tanah tanpa marka, urutan 11 langkah tutorial, animasi langkah di etalase, dan kedatangan pelanggan yang pelan. Regresi penuh: 19 suite, 1.626 cek lulus. Suite lama yang menguji fitur lain memakai `window.__TA_FAST_COUNTER` untuk melewati jalan-masuk saat etalase dibuka.

## Versi 1.27 — Warga Melintas Berjalan Alami di Balik Pagar (Mode Etalase)

**1. Menghadap arah jalan (tampak samping / serong)**
- Warga yang sekadar lewat di latar Mode Etalase tidak lagi menghadap lurus ke kamera sambil bergeser menyamping.
- `KioskCustomerSprite` punya tampak baru `facing="side"`: profil menghadap kanan dengan dahi, hidung, bibir, dagu, satu mata, dan alis yang menghadap ke depan.
- Saat berjalan ke kiri, sprite otomatis dibalik horizontal.
- Detailnya ikut menghadap arah langkah:
  - Lidah topi cap menjorok ke depan, dan caping, peci, maupun topi kebun mengikuti profil kepala.
  - Kerudung membingkai wajah dari samping dan menjuntai di dada serta punggung.
  - Kuncir kuda, rambut sebahu, dan cepol berada di belakang kepala.

**2. Siklus jalan penuh (`walking` / `isWalking`)**
- **Ayunan lengan:** lengan dekat dan lengan jauh (sedikit lebih gelap) berayun depan–belakang berlawanan arah dari poros bahu, ±30° (`kioskSideArm` / `kioskSideArmAlt`).
- **Pantulan langkah:** badan naik-turun di tiap tumpuan kaki, condong ±3° ke arah jalan (`kioskWalkStride`).
- **Kepala & aksesori:** kepala beserta topi/kerudung memantul lembut (`kioskHeadBob`); kuncir kuda dan juntai kerudung bergoyang mengikuti langkah (`kioskTailSway`).
- **Irama langkah:** mengikuti kecepatan menyeberang (satu siklus ±0,85–1,2 dtk), jadi kaki tidak tampak "meluncur".
- **Saat gerimis:** lengan dekat memegang payung, sementara lengan jauh dan badan tetap melangkah.

**3. Kedalaman & tempo**
- Lanskap etalase kini terdiri dari dua lapis: bukit, pohon, dan **jalan tanah desa di balik pagar** → warga melintas → semak, tepi rumput, pagar kayu, dan jalan depan kios.
- Pinggang ke bawah warga tertutup pagar, sedangkan badan atas dan kepala terlihat di atas pagar.
- Skala perspektif **0,70×** ukuran pelanggan di depan meja. Warga menyeberang dari luar tepi layar ke luar tepi seberang dalam **6,5–9 dtk**; motor 4,6–5,6 dtk.
- Rona sore/malam dan cuaca berlaku sama untuk warga dan lanskap.
- **Tetap seperti sebelumnya:** jadwal kemunculan (tiap 6–11 dtk), maksimal 3 warga sekaligus, tidak muncul saat malam atau hujan deras, dan bukan pembeli.

**Tidak berubah:** logika antrean pelanggan, Kantong Plastik, Combo Kilat, Panen Super, cuaca/waktu, pekerja Joko, dan Tier Kios 1–3. Semua gerak berupa animasi CSS `transform` (0 setState per frame, 0 `<Html>`, 0 blur latar). Etalase tetap muat satu layar di 800×360 dan 844×390.
- Tes baru `e2e_v127` (62 cek, 844×390 & 800×360) menguji arah hadap tiap jenis warga, siklus lengan/badan/kepala/aksesori, irama langkah, kedalaman di balik pagar, skala, tempo, payung, dan muat satu layar. Regresi penuh: 20 suite, 1.688 cek lulus.
