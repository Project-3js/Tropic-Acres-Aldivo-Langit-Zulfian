import { Lock, PlayCircle } from 'lucide-react';
import { GUIDES, HANDBOOK_ORDER, type GuideId } from '../data/featureGuides';
import { guideUnlocked, startGuideReplay } from '../systems/FeatureGuides';
import { useGameStore } from '../store/useGameStore';
import { ModalShell, WoodButton } from './ModalShell';

// ============================================================================
// v1.11 — "Panduan Fitur": daftar seluruh fitur + status (Terbuka / Terkunci di Lv. X)
// + tombol "Lihat Petunjuk" untuk memutar ulang highlight / mini-tutorial kapan saja.
// ============================================================================
const lockText = (id: GuideId): string => {
  if (id === 'highlight_vip_customer') return 'Terkunci · mulai Hari ke-3';
  if (id === 'highlight_grand_market') return 'Terkunci · mulai Hari ke-7';
  return `Terkunci di Lv. ${GUIDES[id].level}`;
};

export const FeatureGuideModal = () => {
  const open = useGameStore((s) => s.modals.featureGuides);
  const close = useGameStore((s) => s.closeModal);
  const level = useGameStore((s) => s.progress.level);
  const day = useGameStore((s) => s.progress.dayCount);
  const seen = useGameStore((s) => s.progress.seenFeatureGuides);
  const playing = useGameStore((s) => s.screen === 'PLAYING');
  const opened = HANDBOOK_ORDER.filter((id) => guideUnlocked(id, level, day)).length;

  return (
    <ModalShell
      open={open}
      onClose={() => close('featureGuides')}
      title="Panduan Fitur"
      width="max-w-3xl"
      z={88}
      closeTarget="featureguides-close"
      footer={
        <WoodButton variant="primary" className="w-full" onClick={() => close('featureGuides')}>
          Tutup
        </WoodButton>
      }
    >
      <p className="mb-2 text-sm font-extrabold text-[#8a5a33]">
        {opened}/{HANDBOOK_ORDER.length} fitur terbuka · Ketuk “Lihat Petunjuk” untuk memutar ulang panduan kapan saja.
      </p>
      <ul className="handbook-list" data-guide-id="handbook-list">
        {HANDBOOK_ORDER.map((id) => {
          const g = GUIDES[id];
          const unlocked = guideUnlocked(id, level, day);
          const done = !!seen[id];
          return (
            <li key={id} className={`handbook-item ${unlocked ? '' : 'handbook-item--locked'}`} data-handbook={id}>
              <span className="handbook-item__emoji" aria-hidden="true">
                {unlocked ? g.emoji : <Lock size={18} color="#7a5a37" />}
              </span>
              <div className="handbook-item__main">
                <div className="handbook-item__name">{g.name}</div>
                <span className="handbook-kind">{g.kind === 'tutorial' ? 'Mini-Tutorial' : 'Sorotan Singkat'}</span>
                <p className="handbook-item__sum">{g.summary}</p>
                <div className="handbook-item__row">
                  <span className={`handbook-chip ${unlocked ? (done ? 'handbook-chip--done' : 'handbook-chip--open') : 'handbook-chip--locked'}`} data-handbook-status>
                    {unlocked ? (done ? '✓ Terbuka · sudah dilihat' : 'Terbuka') : lockText(id)}
                  </span>
                  <button type="button" className="handbook-play" disabled={!unlocked || !playing} onClick={() => startGuideReplay(id)} data-handbook-play={id}>
                    <PlayCircle size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> Lihat Petunjuk
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </ModalShell>
  );
};
