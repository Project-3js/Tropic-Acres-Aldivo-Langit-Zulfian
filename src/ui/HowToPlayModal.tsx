import {
  Axe,
  BarChart3,
  BedDouble,
  Bike,
  ClipboardList,
  Clock,
  CloudRain,
  Droplets,
  Footprints,
  Gamepad2,
  HardHat,
  Hand,
  Heart,
  LocateFixed,
  Mail,
  Map as MapIcon,
  Maximize,
  MousePointerClick,
  Paintbrush,
  PawPrint,
  Pause,
  PartyPopper,
  Sparkles,
  Star,
  Trophy,
  Plus,
  ShoppingBasket,
  Sprout,
  Store,
  Wrench,
} from 'lucide-react';
import { CoinIcon } from './CropIcon';
import type { ReactNode } from 'react';
import { useGameStore } from '../store/useGameStore';
import { ModalShell, WoodButton } from './ModalShell';

const TIPS: Array<{ icon: ReactNode; title: string; text: string; tint: string }> = [
  { icon: <Footprints size={22} />, title: 'Jalan-jalan', text: 'Joystick kiri bawah, ketuk tanah tujuan, atau WASD di komputer.', tint: '#E9F7DF' },
  { icon: <BarChart3 size={22} />, title: 'Riset Pasar', text: 'Cek tren hari ini (harga ×1,5) dan prediksi besok di tombol 📊.', tint: '#FFF1DA' },
  { icon: <Bike size={22} />, title: 'Naik Motor', text: 'Motor di setiap parkiran membuka pilihan tujuan: Kebun, Pasar Kota, atau Distrik Pak Tani — bisa langsung antar-distrik.', tint: '#E3F1FC' },
  { icon: <Sprout size={22} />, title: 'Tanam & Panen', text: 'Geser bolak-balik untuk menanam. Sekali panen dapat 1–4 hasil sesuai jenisnya.', tint: '#F2F9E4' },
  { icon: <Droplets size={22} />, title: 'Siram (tahan)', text: 'Ambil air di Sumur, lalu tahan tombol Siram. Tanaman tersiram tumbuh 3× lebih cepat.', tint: '#E3F6FC' },
  { icon: <BedDouble size={22} />, title: 'Tidur = Hari Baru', text: 'Tidur menutup hari: rekap penghasilan & bonus EXP, lalu lanjut ke pukul 06:00 esok hari.', tint: '#ECEBFB' },
  {
    icon: <Store size={22} />,
    title: 'Kios 06–19',
    text: 'Ketuk BUKA/TUTUP di jam Top Bar untuk membuka atau menutup kios. Kios tutup otomatis pukul 19:00 — tutup lebih awal lalu tidur untuk menyudahi hari lebih cepat.',
    tint: '#FFF1DA',
  },
  {
    icon: <ShoppingBasket size={22} />,
    title: 'Mode Etalase Kios',
    text: 'Dekati Kios → Jaga Kios: ambil Kantong Plastik, ketuk keranjang yang dipesan, lalu BUNGKUS. Layani cepat → ⚡ Combo (Tip s.d. +25%); item ✨ Super +20%.',
    tint: '#F2F9E4',
  },
  { icon: <Wrench size={22} />, title: 'Level & Upgrade', text: 'Naik level membuka benih baru. Di Bengkel: upgrade karakter & Upgrade Bangunan (Rumah/Kios Tier 2 di Lv. 4, Tier 3 di Lv. 7).', tint: '#F6EBDD' },
  {
    icon: <Axe size={22} />,
    title: 'Perluas lahan',
    text: 'Mode Dekor → tab Kebun & Air → kartu Perluas Lahan untuk melebarkan pagar. Pohon & batu di area baru dibersihkan manual.',
    tint: '#F6EBDD',
  },
  { icon: <Paintbrush size={22} />, title: 'Mode Dekor', text: 'Pasang sprinkler, lentera, jalan setapak, dan ganti warna tenda kios.', tint: '#FDEAF0' },
  { icon: <Heart size={22} />, title: 'Kunjungi', text: 'Mampir ke kebun tetangga, bantu siram, dan beri Like.', tint: '#FDE4E4' },
  { icon: <Sparkles size={22} />, title: 'Panen Emas ✨', text: 'Tanaman matang berpeluang 10% jadi emas (45% dengan Pupuk Emas). Hasil emas laku 2,5× lipat.', tint: '#FFF4CF' },
  { icon: <Star size={22} />, title: 'Pelanggan VIP', text: 'Mulai Hari ke-3: Chef & Turis memesan 2 jenis sekaligus, membayar 1,8× + 10–12 EXP.', tint: '#FFF1DA' },
  { icon: <PartyPopper size={22} />, title: 'Hari Pasar Raya', text: 'Tiap 7 hari: pelanggan lebih ramai, VIP lebih sering & semua penjualan kios +25%.', tint: '#FDEAF0' },
  { icon: <PawPrint size={22} />, title: 'Hewan & Kandang', text: 'Di Balai Tani (Lv. 3+): adopsi kucing/anjing (elus = +10% jalan) & Kandang Ayam (Lv. 4) bertelur tiap pagi.', tint: '#E9F7DF' },
];

/** Glosarium visual: setiap elemen HUD + 1 kalimat fungsi */
const GLOSSARY: Array<{ icon: ReactNode; name: string; text: string }> = [
  { icon: <span className="glossary__lv">Lv.</span>, name: 'Nama Kebun & Level', text: 'Bar ungu = EXP. Ketuk untuk melihat EXP yang dibutuhkan, benih level berikutnya & stat upgrade.' },
  {
    icon: <Clock size={18} />,
    name: 'Jam & Kios',
    text: 'Jam 24 jam. Tombol hijau BUKA / merah TUTUP = status kios (06:00–18:59) — ketuk untuk membuka/menutup. Tidur bisa kapan saja, juga siang hari.',
  },
  { icon: <CloudRain size={18} />, name: 'Cuaca', text: 'Ikon di jam. Hujan menyiram kebun. Kios: sore cerah ramai, mendung borongan, hujan Tip +15%, hujan deras tutup.' },
  { icon: <CoinIcon size={18} />, name: 'Koin', text: 'Untuk benih, upgrade karakter, perluas lahan, bersihkan lahan & rekrut pekerja.' },
  { icon: <Droplets size={18} />, name: 'Air', text: 'Isi ember di Sumur. Tiap siraman memakai 1 air.' },
  { icon: <ShoppingBasket size={18} />, name: 'Keranjang', text: 'Isi/kapasitas panen (naik tiap level & dengan upgrade Rumah). Penuh = jual dulu di kios. Ketuk untuk rinciannya.' },
  { icon: <Mail size={18} />, name: 'Surat', text: 'Surat pagi dari Pak Tani berisi 3 tugas harian; titik merah = surat baru.' },
  { icon: <ClipboardList size={18} />, name: 'Tugas', text: '3 tab: Quest Harian (klaim Koin & EXP), Buku Panen (koleksi hasil panen), Pencapaian (hadiah besar & dekorasi eksklusif). Badge hijau = siap diklaim.' },
  { icon: <HardHat size={18} />, name: 'Pekerja', text: 'Muncul setelah merekrut di Balai Tani (Lv. 5; Rina si Pemanen Lv. 7): status, level kecepatan & Aktif/Istirahat.' },
  { icon: <Sparkles size={18} />, name: 'Pupuk', text: 'Muncul di atas tombol Benih bila punya pupuk (beli di Balai Tani). Ketuk dekat tanaman yang tumbuh; ⇄ ganti jenis.' },
  { icon: <Trophy size={18} />, name: '🎪 Pasar Raya', text: 'Badge di pil jam saat Hari Pasar Raya — ketuk pil jam untuk info bonusnya.' },
  { icon: <BarChart3 size={18} />, name: 'Riset', text: 'Tren hari ini & besok. Komoditas tren dijual ×1,5; titik oranye = tren baru.' },
  { icon: <MapIcon size={18} />, name: 'Main · Dekor · Kunjungi', text: 'Bertani, menghias kebun, atau mampir ke kebun tetangga.' },
  { icon: <Plus size={18} />, name: 'Zoom + / −', text: 'Perbesar atau perkecil tampilan (juga cubit 2 jari / scroll mouse).' },
  { icon: <LocateFixed size={18} />, name: 'Fokus', text: 'Kamera kembali ke karaktermu seketika (tombol C di komputer).' },
  { icon: <Hand size={18} />, name: 'Geser Layar', text: 'Geser 1 jari / klik-tahan-geser untuk melihat seluruh peta. Kamera ikut lagi saat kamu berjalan.' },
  { icon: <Pause size={18} />, name: 'Jeda', text: 'Simpan, Pengaturan, Kelola Pekerja, Ulangi Tutorial, atau kembali ke menu.' },
  { icon: <Maximize size={18} />, name: 'Layar Penuh', text: 'Main tanpa bilah browser.' },
  { icon: <Gamepad2 size={18} />, name: 'Joystick', text: 'Gerakkan karakter. Bisa juga ketuk tanah tujuan atau WASD.' },
  { icon: <Sprout size={18} />, name: 'Benih', text: 'Buka kantong benih dan pilih yang mau ditanam.' },
  { icon: <MousePointerClick size={18} />, name: 'Tombol Aksi', text: 'Berubah sesuai benda terdekat (Tanam/Siram/Panen/Motor/Kios) + petunjuk kecil cara memakainya.' },
  { icon: <Footprints size={18} />, name: 'Dekati Objek', text: 'Tampil saat tidak ada benda di dekatmu — jalan ke petak, sumur, motor, atau kios.' },
];

export const HowToPlayModal = () => {
  const open = useGameStore((s) => s.modals.howToPlay);
  const close = useGameStore((s) => s.closeModal);
  const screen = useGameStore((s) => s.screen);
  const hasSave = useGameStore((s) => s.hasSave);

  const replay = async () => {
    const st = useGameStore.getState();
    st.closeModal('howToPlay');
    if (screen === 'PLAYING') {
      st.restartTutorial();
    } else if (hasSave) {
      await st.continueGame();
      useGameStore.getState().restartTutorial();
    } else {
      st.openModal('newGame');
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={() => close('howToPlay')}
      title="Cara Bermain & Tombol"
      width="max-w-3xl"
      z={85}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {screen === 'PLAYING' && (
            <WoodButton variant="sky" onClick={() => useGameStore.getState().openModal('featureGuides')} guideId="howto-feature-guides">
              Panduan Fitur
            </WoodButton>
          )}
          <WoodButton variant="cream" onClick={() => close('howToPlay')}>
            Mengerti
          </WoodButton>
          <WoodButton variant="primary" onClick={() => void replay()}>
            Ulangi Tutorial
          </WoodButton>
        </div>
      }
    >
      <h3 className="glossary__title">Tombol di Layar</h3>
      <ul className="glossary">
        {GLOSSARY.map((g) => (
          <li key={g.name}>
            <span className="glossary__icon">{g.icon}</span>
            <span className="min-w-0">
              <b>{g.name}</b> — {g.text}
            </span>
          </li>
        ))}
      </ul>
      <h3 className="glossary__title">Cara Bermain</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-4">
        {TIPS.map((t) => (
          <article key={t.title} className="tip-card" style={{ background: t.tint }}>
            <div className="tip-card__icon">{t.icon}</div>
            <h3 className="font-display text-lg leading-tight text-wood">{t.title}</h3>
            <p className="text-[13px] font-bold leading-snug text-[#5c3a1c]">{t.text}</p>
          </article>
        ))}
      </div>
    </ModalShell>
  );
};
