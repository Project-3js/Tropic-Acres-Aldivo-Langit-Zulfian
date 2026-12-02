import { Check, Copy, Heart, Shuffle, Users } from 'lucide-react';
import { useState } from 'react';
import { FENCE_LEVELS, canopySecondary } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import { CropIcon } from './CropIcon';
import { ModalShell, WoodButton } from './ModalShell';

export const VisitModal = () => {
  const open = useGameStore((s) => s.modals.visit);
  const close = useGameStore((s) => s.closeModal);
  const community = useGameStore((s) => s.community);
  const likedIds = useGameStore((s) => s.progress.likedFarmIds);
  const startVisit = useGameStore((s) => s.startVisit);
  const visitRandom = useGameStore((s) => s.visitRandom);
  const visitByCode = useGameStore((s) => s.visitByCode);
  const exportCode = useGameStore((s) => s.exportMyFarmCode);
  const [code, setCode] = useState('');
  const [myCode, setMyCode] = useState('');
  const [copied, setCopied] = useState(false);

  const copyMine = async () => {
    const c = exportCode();
    setMyCode(c);
    try {
      await navigator.clipboard.writeText(c);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      useGameStore.getState().pushToast('Salin otomatis tidak tersedia. Pilih teks kode lalu salin manual.', 'info');
    }
  };

  return (
    <ModalShell open={open} onClose={() => close('visit')} title="Kunjungi Kebun" width="max-w-3xl" z={75}>
      {community.length === 0 ? (
        <p className="py-6 text-center font-extrabold text-[#8a5a33]">Memuat kebun komunitas…</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-3">
          {community.map(({ summary, farm }) => {
            const liked = likedIds.includes(summary.farmId);
            return (
              <article key={summary.farmId} className="farm-card">
                <div
                  className="farm-card__awning"
                  style={{ background: `repeating-linear-gradient(90deg, ${summary.canopyColorHex} 0 14px, ${canopySecondary(summary.canopyColorHex)} 14px 28px)` }}
                />
                <div className="farm-card__body">
                  <h3 className="font-display text-lg leading-tight text-wood">{summary.farmName}</h3>
                  <p className="text-xs font-extrabold text-[#8a5a33]">
                    {summary.ownerName} · Lv {summary.level} ({FENCE_LEVELS[summary.level].sizeLabel})
                  </p>
                  <p className="mt-1 text-[13px] font-bold leading-snug text-[#5c3a1c]">{summary.description}</p>
                  <div className="mt-1.5 flex items-center gap-1">
                    {summary.highlights.map((c) => (
                      <CropIcon key={c} crop={c} size={22} />
                    ))}
                    <span className={`ml-auto flex items-center gap-1 text-sm font-black ${liked ? 'text-[#E63946]' : 'text-[#8a5a33]'}`}>
                      <Heart size={15} fill={liked ? 'currentColor' : 'none'} strokeWidth={2.6} /> {summary.likes}
                    </span>
                  </div>
                  <WoodButton variant="green" className="mt-2 w-full" onClick={() => startVisit(farm)}>
                    Kunjungi
                  </WoodButton>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <section className="visit-box">
          <h3 className="visit-box__title">
            <Users size={16} /> Kebun teman
          </h3>
          <textarea
            className="wood-input h-16 resize-none font-mono text-[11px]"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Tempel kode kebun teman (TA1:…) di sini"
            aria-label="Kode kebun teman"
          />
          <div className="mt-2 flex gap-2">
            <WoodButton
              variant="primary"
              className="flex-1"
              disabled={!code.trim()}
              onClick={() => {
                if (visitByCode(code)) setCode('');
              }}
            >
              Muat Kode
            </WoodButton>
            <WoodButton variant="sky" onClick={() => void visitRandom()}>
              <Shuffle size={18} /> Kunjungi Acak
            </WoodButton>
          </div>
        </section>
        <section className="visit-box">
          <h3 className="visit-box__title">Bagikan kebunmu</h3>
          <textarea
            className="wood-input h-16 resize-none font-mono text-[11px]"
            readOnly
            value={myCode}
            placeholder="Tekan Salin Kode untuk membuat kode kebunmu."
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Kode kebunku"
          />
          <WoodButton className="mt-2 w-full" onClick={() => void copyMine()}>
            {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? 'Kode tersalin!' : 'Salin Kode Kebunku'}
          </WoodButton>
        </section>
      </div>
    </ModalShell>
  );
};
