import type { FarmData, PlayerProgress } from '../types/game';
import { COOP_UNLOCK_LEVEL } from './catalog';
import { PET_UNLOCK_LEVEL } from './pets';
import { DISTRICT_UNLOCK_LEVEL, HARVESTER_UNLOCK_LEVEL } from './workers';

// ============================================================================
// v1.11 — Progressive Feature Discovery: daftar panduan fitur (data murni, tanpa store).
// Level & lokasi DIAUDIT dari kode aktual:
//  • Upgrade Karakter → Bengkel & Pelatihan Tani (Distrik Pasar Kota), upgrade Lv. 2 butuh Level Pemain 2
//  • Upgrade Bangunan → Bengkel (tab "Upgrade Bangunan"), Tier 2 butuh Lv. 4
//  • Adopsi Hewan (Lv. 3), Toko Pupuk (Lv. 3) & Kandang Ayam (Lv. 4) → Balai Tani, Distrik Pertanian (terbuka Lv. 3)
//  • Rekrut Pekerja (Lv. 5) & Rina + Latih Kecepatan (Lv. 7) → Balai Tani
//  • Bersihkan Massal → tombol aksi "Bersihkan Lahan" dekat pohon/batu di dalam pagar
//  • VIP mulai Hari ke-3 · Hari Pasar Raya tiap hari ke-7 · Buku Panen & Pencapaian → modal Tugas 📋
//  • Kunjungi Online → tombol "Kunjungi" (Top Bar kanan) · kode TA-XXXX di modal
// ============================================================================
export const GUIDE_IDS = [
  'guide_char_upgrade',
  'guide_building_upgrade',
  'guide_pet',
  'guide_pet_followup',
  'guide_chicken_coop',
  'guide_chicken_coop_followup',
  'guide_fertilizer_golden',
  'guide_fertilizer_followup',
  'guide_workers_lv5',
  'guide_workers_followup',
  'guide_harvester_and_speed_lv7',
  'highlight_bulk_clear',
  'highlight_vip_customer',
  'highlight_grand_market',
  'highlight_almanac_achievements',
  'highlight_online_visit',
  'highlight_first_golden_crop',
  'highlight_friend_visit_mail',
  'highlight_kiosk_toggle',
  'guide_expand_land',
  'highlight_decor_farm_tools',
  'highlight_kiosk_counter',
] as const;
export type GuideId = (typeof GUIDE_IDS)[number];
export const isGuideId = (v: unknown): v is GuideId => typeof v === 'string' && (GUIDE_IDS as readonly string[]).includes(v);

export type GuideKind = 'tutorial' | 'highlight';

export interface GuideMeta {
  id: GuideId;
  /** nama di Panduan Fitur */
  name: string;
  emoji: string;
  kind: GuideKind;
  /** 1 kalimat fungsi fitur (Panduan Fitur) */
  summary: string;
  /** syarat level (0 = tanpa syarat level) */
  level: number;
  /** keterangan pemicu untuk pemain */
  unlockText: string;
  /** panduan lanjutan (ikut induknya, tidak tampil sendiri di Panduan Fitur) */
  parent?: GuideId;
  /** surat fitur dari Pak Tani (Mail-First Spotlight) */
  mail?: { id: string; title: string; body: string };
}

const sign = '\n\n— Pak Tani';

export const GUIDES: Record<GuideId, GuideMeta> = {
  guide_char_upgrade: {
    id: 'guide_char_upgrade',
    name: 'Upgrade Karakter',
    emoji: '🏃',
    kind: 'tutorial',
    summary: 'Latih Kecepatan Jalan, Kecepatan Tanam, Kecepatan Siram & Kapasitas Gembor di Bengkel Pasar Kota.',
    level: 2,
    unlockText: 'Lv. 2',
    mail: {
      id: 'mail_guide_char_upgrade',
      title: 'Tingkatkan Kemampuan Petanimu!',
      body:
        'Hebat, kamu sudah Level 2! Sekarang kamu bisa berlatih di Bengkel & Pelatihan Tani (Distrik Pasar Kota):\n' +
        '• Kecepatan Jalan — lari keliling kebun lebih cepat\n' +
        '• Kecepatan Tanam — geseran tanam lebih sedikit\n' +
        '• Kecepatan Siram — tahan tombol siram lebih singkat\n' +
        '• Kapasitas Gembor — tangki air lebih besar\n' +
        'Tekan “Tunjukkan Caranya”, aku antar sampai ke Bengkel!' +
        sign,
    },
  },
  guide_building_upgrade: {
    id: 'guide_building_upgrade',
    name: 'Upgrade Rumah & Kios',
    emoji: '🏡',
    kind: 'tutorial',
    summary: 'Renovasi Rumah (keranjang lebih besar & bonus EXP bangun tidur) dan Kios (slot antrean & harga jual permanen) ke Tier 2–3.',
    level: 4,
    unlockText: 'Lv. 4',
    mail: {
      id: 'mail_guide_building_upgrade',
      title: 'Saatnya Renovasi Rumah & Kios!',
      body:
        'Level 4 — kebunmu makin ramai! Di Bengkel Pasar Kota kini ada tab “Upgrade Bangunan”:\n' +
        '• Rumah Tier 2–3: tampilan lebih megah, kapasitas Keranjang lebih besar & bonus EXP tiap bangun tidur\n' +
        '• Kios Tier 2–3: slot antrean pelanggan hingga 5 & bonus harga jual permanen +10% / +25%\n' +
        'Ayo kutunjukkan tempatnya!' +
        sign,
    },
  },
  guide_pet: {
    id: 'guide_pet',
    name: 'Hewan Peliharaan',
    emoji: '🐾',
    kind: 'tutorial',
    summary: 'Adopsi Kucing Oren atau Anjing Shiba Tropis di Balai Tani; elus sekali sehari untuk +EXP & langkah +10%.',
    level: PET_UNLOCK_LEVEL,
    unlockText: `Lv. ${PET_UNLOCK_LEVEL}`,
    mail: {
      id: 'mail_guide_pet',
      title: 'Adopsi Sahabat Kebun!',
      body:
        `Level ${PET_UNLOCK_LEVEL}! Distrik Pertanian kini terbuka untukmu (naik motor → Distrik Pertanian Pak Tani).\n` +
        'Di Balai Tani ada Kucing Oren dan Anjing Shiba Tropis yang menunggu rumah baru. Mereka akan mengikutimu di kebun — ' +
        'elus sekali sehari untuk +5 EXP dan langkah +10% selama 2 menit!\n' +
        'Di Balai juga ada Toko Pupuk. Mau kuantar?' +
        sign,
    },
  },
  guide_pet_followup: {
    id: 'guide_pet_followup',
    name: 'Elus Hewan Peliharaan',
    emoji: '❤️',
    kind: 'highlight',
    summary: 'Dekati hewanmu & tekan Elus sekali sehari.',
    level: PET_UNLOCK_LEVEL,
    unlockText: 'Setelah adopsi',
    parent: 'guide_pet',
  },
  guide_chicken_coop: {
    id: 'guide_chicken_coop',
    name: 'Kandang Ayam & Telur',
    emoji: '🐔',
    kind: 'tutorial',
    summary: 'Bangun Kandang Ayam di Balai Tani; ayam bertelur 2–4 butir tiap pagi, jual Telur Segar di Kios.',
    level: COOP_UNLOCK_LEVEL,
    unlockText: `Lv. ${COOP_UNLOCK_LEVEL}`,
    mail: {
      id: 'mail_guide_chicken_coop',
      title: 'Beternak Ayam di Kebunmu!',
      body:
        `Level ${COOP_UNLOCK_LEVEL}! Kini kamu bisa membeli Kandang Ayam di Balai Tani (tab “Hewan & Kandang”, 500 Koin).\n` +
        'Kandang berdiri otomatis di samping rumah. Tiap pagi 3 ayammu bertelur 2–4 butir — ambil lalu jual Telur Segar di Kios (45 Koin/butir)!' +
        sign,
    },
  },
  guide_chicken_coop_followup: {
    id: 'guide_chicken_coop_followup',
    name: 'Ambil Telur',
    emoji: '🥚',
    kind: 'highlight',
    summary: 'Ambil telur di depan kandang tiap pagi.',
    level: COOP_UNLOCK_LEVEL,
    unlockText: 'Setelah kandang dibangun',
    parent: 'guide_chicken_coop',
  },
  guide_fertilizer_golden: {
    id: 'guide_fertilizer_golden',
    name: 'Pupuk & Panen Emas',
    emoji: '✨',
    kind: 'tutorial',
    summary: 'Pupuk Subur mempercepat tumbuh +45%; Pupuk Emas memberi peluang 45% Panen Emas bernilai 2,5× harga.',
    level: PET_UNLOCK_LEVEL,
    unlockText: `Lv. ${PET_UNLOCK_LEVEL} (Toko Pupuk di Balai Tani)`,
  },
  guide_fertilizer_followup: {
    id: 'guide_fertilizer_followup',
    name: 'Tabur Pupuk',
    emoji: '🌱',
    kind: 'highlight',
    summary: 'Tombol Pupuk muncul di atas tombol Benih saat punya stok.',
    level: PET_UNLOCK_LEVEL,
    unlockText: 'Setelah membeli pupuk',
    parent: 'guide_fertilizer_golden',
  },
  guide_workers_lv5: {
    id: 'guide_workers_lv5',
    name: 'Rekrut Pekerja Permanen',
    emoji: '👷',
    kind: 'tutorial',
    summary: 'Rekrut Budi (Penanam), Siti (Penyiram) & Joko (Penjual) di Balai Tani, lalu atur lewat panel Kelola Pekerja.',
    level: DISTRICT_UNLOCK_LEVEL,
    unlockText: `Lv. ${DISTRICT_UNLOCK_LEVEL}`,
    mail: { id: 'mail_invite_district', title: '', body: '' },
  },
  guide_workers_followup: {
    id: 'guide_workers_followup',
    name: 'Kelola Pekerja',
    emoji: '🧰',
    kind: 'highlight',
    summary: 'Atur prioritas benih & Aktif/Istirahat tiap pekerja.',
    level: DISTRICT_UNLOCK_LEVEL,
    unlockText: 'Setelah merekrut',
    parent: 'guide_workers_lv5',
  },
  guide_harvester_and_speed_lv7: {
    id: 'guide_harvester_and_speed_lv7',
    name: 'Rina & Latih Kecepatan',
    emoji: '🧺',
    kind: 'tutorial',
    summary: 'Rekrut Rina si Pemanen dan latih kecepatan pekerja (Lv. 2 +35%, Lv. 3 +75%) di Balai Tani.',
    level: HARVESTER_UNLOCK_LEVEL,
    unlockText: `Lv. ${HARVESTER_UNLOCK_LEVEL}`,
    mail: { id: 'mail_invite_harvester', title: '', body: '' },
  },
  highlight_bulk_clear: {
    id: 'highlight_bulk_clear',
    name: 'Bersihkan Lahan Massal',
    emoji: '🪓',
    kind: 'highlight',
    summary: 'Bersihkan pohon & batu 3×3, 1–2 baris, atau seluruh lahan sekaligus dengan diskon borongan hingga 35%.',
    level: 0,
    unlockText: 'Hari ke-2 / setelah perluas lahan',
  },
  highlight_vip_customer: {
    id: 'highlight_vip_customer',
    name: 'Pelanggan VIP',
    emoji: '⭐',
    kind: 'highlight',
    summary: 'Chef & Turis berbalon emas memesan 2 jenis sekaligus dan membayar 1,8× + bonus EXP.',
    level: 0,
    unlockText: 'Hari ke-3+',
  },
  highlight_grand_market: {
    id: 'highlight_grand_market',
    name: 'Hari Pasar Raya',
    emoji: '🎪',
    kind: 'highlight',
    summary: 'Tiap 7 hari: pelanggan lebih ramai, VIP lebih sering & semua harga jual +25%.',
    level: 0,
    unlockText: 'Hari ke-7',
    mail: { id: 'mail_market_', title: '', body: '' },
  },
  guide_expand_land: {
    id: 'guide_expand_land',
    name: 'Perluas Lahan (Mode Dekor)',
    emoji: '🌳',
    kind: 'tutorial',
    summary:
      'Buka Mode Dekor → tab Kebun & Air → kartu Perluas Lahan untuk melebarkan pagar kebun (12×12 → 20×20 → 28×26 → 36×31), aman dari salah pencet saat berkebun.',
    level: 0,
    unlockText: 'Hari ke-2 / 300 Koin',
  },
  highlight_decor_farm_tools: {
    id: 'highlight_decor_farm_tools',
    name: 'Petak Tanah & Sprinkler Otomatis',
    emoji: '🚿',
    kind: 'highlight',
    summary: 'Di Mode Dekor → Kebun & Air: tambah Petak Tanah untuk menanam lebih banyak & pasang Sprinkler Otomatis yang menyiram 8 petak di sekitarnya.',
    level: 0,
    unlockText: 'Mode Dekor / Hari ke-2',
  },
  highlight_kiosk_toggle: {
    id: 'highlight_kiosk_toggle',
    name: 'Buka / Tutup Kios',
    emoji: '🏪',
    kind: 'highlight',
    summary:
      'Ketuk lencana BUKA / TUTUP di jam Top Bar untuk membuka atau menutup kios kapan saja (06:00–19:00). Tutup lebih awal, lalu tidur untuk menyudahi hari lebih cepat.',
    level: 0,
    unlockText: 'Sejak awal',
  },
  highlight_kiosk_counter: {
    id: 'highlight_kiosk_counter',
    name: 'Mode Etalase Kios',
    emoji: '🧺',
    kind: 'tutorial',
    summary:
      'Dekati Kios & tekan Jaga Kios untuk berjaga dari balik meja: ambil Kantong Plastik, ketuk keranjang anyaman berisi hasil panen sesuai pesanan pelanggan #1 di seberang meja, lalu BUNGKUS — kantong diikat & diserahkan ke tangannya. Kanopi, papan tanda, keranjang, kantong, slot tiket & bonus harga ikut Tier Kios (Kios Kayu 3 slot · Kios Buah Lebar 4 slot +10% · Pasar Mini Tropis 5 slot +25%), dan Joko yang aktif ikut membungkus di sudut meja (Lv. 1–3: tiap 2,2 / 1,6 / 1,1 detik). Waktu & cuaca terasa langsung: Jam Ramai Sore cerah (15:00–18:59) pelanggan +25%, mendung berangin = borong +1–2 item, hujan ringan = pelanggan −25% tapi Tip Hujan +15%, hujan deras & malam = kios tutup otomatis. Layani sebelum kesabaran pelanggan turun di bawah 50% untuk ⚡ Combo Layanan Kilat (mulai 2x: Tip +5% per tingkat, maks. +25%; putus bila ada pelanggan tidak sabar, pergi kecewa, atau tombol ULANG), dan ambil item emas ✨ Super di keranjang untuk Bonus Panen Super +20% harga item. Stok habis? Banner Panduan Restock mengantarmu naik motor ke Distrik Pasar Kota untuk membeli benih lagi.',
    level: 0,
    unlockText: 'Sejak awal',
  },
  highlight_almanac_achievements: {
    id: 'highlight_almanac_achievements',
    name: 'Buku Panen & Pencapaian',
    emoji: '🏆',
    kind: 'highlight',
    summary: 'Lacak rekor panen di Buku Panen & klaim hadiah koin serta Piala Dekorasi Eksklusif di tab Pencapaian.',
    level: 0,
    unlockText: 'Hari ke-2 / pencapaian pertama',
  },
  highlight_online_visit: {
    id: 'highlight_online_visit',
    name: 'Kunjungi Kebun Online',
    emoji: '🌐',
    kind: 'highlight',
    summary: 'Bagikan kode TA-XXXX, kunjungi kebun teman, Bantu Siram & beri ❤️ Like.',
    level: 2,
    unlockText: 'Lv. 2',
  },
  highlight_first_golden_crop: {
    id: 'highlight_first_golden_crop',
    name: 'Panen Emas Pertama',
    emoji: '🌟',
    kind: 'highlight',
    summary: 'Hasil panen berkilau bernilai 2,5× lipat saat dijual di Kios.',
    level: 0,
    unlockText: 'Saat Tanaman Emas pertama muncul',
  },
  highlight_friend_visit_mail: {
    id: 'highlight_friend_visit_mail',
    name: 'Surat Kunjungan Teman',
    emoji: '💌',
    kind: 'highlight',
    summary: 'Teman yang mampir, memberi Like & membantu menyiram mengirim surat ke Kotak Suratmu.',
    level: 0,
    unlockText: 'Saat teman pertama mampir',
    parent: 'highlight_online_visit',
  },
};

/** urutan prioritas antrean (save lama berlevel tinggi: tampil satu per satu sesuai urutan ini) */
export const GUIDE_ORDER: GuideId[] = [
  // v1.14 — fitur dasar: diperkenalkan di Tutorial Utama, di sini hanya untuk "Lihat Petunjuk" (tidak pernah muncul otomatis)
  'highlight_kiosk_toggle',
  // v1.18 — Mode Etalase Kios: tampil saat etalase pertama kali dibuka setelah tutorial
  'highlight_kiosk_counter',
  'guide_char_upgrade',
  'highlight_online_visit',
  'highlight_almanac_achievements',
  'guide_pet',
  'guide_pet_followup',
  'guide_fertilizer_golden',
  'guide_fertilizer_followup',
  'guide_chicken_coop',
  'guide_chicken_coop_followup',
  'guide_building_upgrade',
  'guide_workers_lv5',
  'guide_workers_followup',
  'guide_harvester_and_speed_lv7',
  'highlight_grand_market',
  'highlight_bulk_clear',
  'highlight_vip_customer',
  'highlight_first_golden_crop',
  'highlight_friend_visit_mail',
  // v1.15 — Mode Dekor: Perluas Lahan & Petak Tanah + Sprinkler (normal, di belakang panduan yang sudah ada)
  'guide_expand_land',
  'highlight_decor_farm_tools',
];

/** fitur yang tampil di "Panduan Fitur" (tanpa panduan lanjutan) */
export const HANDBOOK_ORDER: GuideId[] = GUIDE_ORDER.filter((id) => !GUIDES[id].parent);

/**
 * Migrasi save lama (v1.10 ke bawah): fitur yang JELAS sudah dipakai pemain ditandai selesai
 * agar tidak diulang; sisanya tetap masuk antrean & tampil satu per satu.
 */
export const deriveSeenGuides = (p: PlayerProgress, f: FarmData): Partial<Record<GuideId, boolean>> => {
  const seen: Partial<Record<GuideId, boolean>> = {};
  const mark = (ok: boolean, ...ids: GuideId[]) => ok && ids.forEach((id) => (seen[id] = true));
  const upgraded = Object.values(p.upgrades).some((lv) => lv > 1);
  const hired = Object.values(p.workers).some((w) => w.hired);
  mark(upgraded, 'guide_char_upgrade');
  mark(f.houseTier > 1 || f.kioskTier > 1, 'guide_building_upgrade');
  mark(p.pet !== null, 'guide_pet', 'guide_pet_followup');
  mark(f.coopBuilt, 'guide_chicken_coop');
  mark(f.coopBuilt && p.stats.harvested.telur > 0, 'guide_chicken_coop_followup');
  mark(p.fertilizer.subur + p.fertilizer.emas > 0 || p.stats.goldenTotal > 0, 'guide_fertilizer_golden');
  mark(hired, 'guide_workers_lv5', 'guide_workers_followup');
  mark(p.workers.harvester.hired || Object.values(p.workers).some((w) => w.speedLevel > 1), 'guide_harvester_and_speed_lv7');
  mark(p.stats.marketDaySales > 0, 'highlight_grand_market');
  mark(p.achClaimed.length > 0, 'highlight_almanac_achievements');
  mark(p.stats.vipServed > 0, 'highlight_vip_customer');
  mark(p.stats.goldenTotal > 0, 'highlight_first_golden_crop');
  mark(p.online.codeConfirmed, 'highlight_online_visit');
  mark(p.mail.some((m) => m.kind === 'visit' && m.read), 'highlight_friend_visit_mail');
  mark(f.fenceLevel > 1, 'guide_expand_land');
  mark(f.gridObjects.some((o) => o.type === 'sprinkler'), 'highlight_decor_farm_tools');
  return seen;
};
