import { Axe, BarChart3, BedDouble, Bike, Droplets, Footprints, Heart, Paintbrush, Sprout, Store, Wrench } from 'lucide-react';
import type { ReactNode } from 'react';
import { useGameStore } from '../store/useGameStore';
import { ModalShell, WoodButton } from './ModalShell';

const TIPS: Array<{ icon: ReactNode; title: string; text: string; tint: string }> = [
  { icon: <Footprints size={22} />, title: 'Jalan-jalan', text: 'Joystick kiri bawah, ketuk tanah tujuan, atau WASD di komputer.', tint: '#E9F7DF' },
  { icon: <BarChart3 size={22} />, title: 'Riset Pasar', text: 'Cek tren hari ini (harga ×1,5) dan prediksi besok di tombol 📊.', tint: '#FFF1DA' },
  { icon: <Bike size={22} />, title: 'Motor ke Kota', text: 'Naik motor di luar gerbang untuk beli benih & upgrade di Pasar Kota.', tint: '#E3F1FC' },
  { icon: <Sprout size={22} />, title: 'Tanam & Panen', text: 'Geser bolak-balik untuk menanam. Sekali panen dapat 1–4 hasil sesuai jenisnya.', tint: '#F2F9E4' },
  { icon: <Droplets size={22} />, title: 'Siram (tahan)', text: 'Ambil air di Sumur, lalu tahan tombol Siram. Tanaman tersiram tumbuh 3× lebih cepat.', tint: '#E3F6FC' },
  { icon: <BedDouble size={22} />, title: 'Tidur = Hari Baru', text: 'Tidur menutup hari: rekap penghasilan & bonus EXP, lalu lanjut ke pukul 06:00 esok hari.', tint: '#ECEBFB' },
  { icon: <Store size={22} />, title: 'Kios 06–19', text: 'Buka kios setelah panen. Jam berjalan 24 jam; kios tutup otomatis pukul 19:00.', tint: '#FFF1DA' },
  { icon: <Wrench size={22} />, title: 'Level & Upgrade', text: 'Naik level membuka benih baru. Upgrade kecepatan & ember di Bengkel.', tint: '#F6EBDD' },
  { icon: <Axe size={22} />, title: 'Perluas lahan', text: 'Papan dekat gerbang memperluas pagar. Hutan baru dibersihkan manual.', tint: '#F6EBDD' },
  { icon: <Paintbrush size={22} />, title: 'Mode Dekor', text: 'Pasang sprinkler, lentera, jalan setapak, dan ganti warna tenda kios.', tint: '#FDEAF0' },
  { icon: <Heart size={22} />, title: 'Kunjungi', text: 'Mampir ke kebun tetangga, bantu siram, dan beri Like.', tint: '#FDE4E4' },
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
      title="Cara Bermain"
      width="max-w-3xl"
      z={85}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <WoodButton variant="cream" onClick={() => close('howToPlay')}>
            Mengerti
          </WoodButton>
          <WoodButton variant="primary" onClick={() => void replay()}>
            Ulangi Tutorial
          </WoodButton>
        </div>
      }
    >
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
