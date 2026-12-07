import { motion } from 'framer-motion';
import { ClipboardList, HardHat, Mail } from 'lucide-react';
import { useEffect } from 'react';
import { hiredWorkers, questBadgeCount, unreadMailCount, useGameStore } from '../store/useGameStore';
import { SoundEngine } from '../systems/SoundEngine';

// ============================================================================
// Rel tombol vertikal ringkas di KIRI, tepat di bawah papan nama (bar atas tetap 1 baris):
//   ✉ Kotak Surat (badge merah berdenyut bila ada surat belum dibaca)
//   📋 Papan Tugas (badge jumlah hadiah yang siap diklaim)
//   ⛑ Kelola Pekerja (hanya setelah merekrut pekerja)
// ============================================================================
export const SideRail = () => {
  const mode = useGameStore((s) => s.mode);
  const unread = useGameStore((s) => unreadMailCount(s.progress));
  // v1.9: badge = hadiah Tugas Harian + Pencapaian yang siap diklaim
  const claimable = useGameStore((s) => questBadgeCount(s));
  const pendingAccept = useGameStore((s) => s.progress.quests !== null && !s.progress.quests.accepted);
  const anyHired = useGameStore((s) => hiredWorkers(s.progress).length > 0);
  const openMailbox = useGameStore((s) => s.openMailbox);
  const openModal = useGameStore((s) => s.openModal);
  const shown = mode !== 'visit';

  // <html data-side-rail> → balon tutorial & toast bergeser ke kanan rel (tidak menumpuk)
  useEffect(() => {
    const root = document.documentElement;
    if (shown) root.dataset.sideRail = '1';
    else delete root.dataset.sideRail;
    return () => {
      delete root.dataset.sideRail;
    };
  }, [shown]);

  if (!shown) return null;
  return (
    <nav className="side-rail" aria-label="Surat, tugas & pekerja">
      <motion.button
        type="button"
        whileTap={{ scale: 0.86 }}
        className="side-btn"
        data-tutorial-target="mail-btn"
        data-guide-id="mail-btn"
        title={unread > 0 ? `Kotak Surat — ${unread} surat baru` : 'Kotak Surat'}
        aria-label={unread > 0 ? `Kotak Surat, ${unread} surat baru` : 'Kotak Surat'}
        onClick={() => {
          SoundEngine.unlock();
          openMailbox();
        }}
      >
        <Mail size={18} strokeWidth={2.6} />
        <span className="labeled-btn__text">Surat</span>
        {unread > 0 && <span className="side-badge side-badge--pulse">{unread > 9 ? '9+' : unread}</span>}
      </motion.button>
      <motion.button
        type="button"
        whileTap={{ scale: 0.86 }}
        className="side-btn"
        data-tutorial-target="quest-btn"
        data-guide-id="quest-btn"
        title={claimable > 0 ? `Papan Tugas — ${claimable} hadiah siap diklaim` : 'Papan Tugas · Buku Panen · Pencapaian'}
        aria-label={claimable > 0 ? `Papan Tugas, ${claimable} hadiah siap diklaim` : 'Papan Tugas, Buku Panen dan Pencapaian'}
        onClick={() => {
          SoundEngine.unlock();
          openModal('quests');
        }}
      >
        <ClipboardList size={18} strokeWidth={2.6} />
        <span className="labeled-btn__text">Tugas</span>
        {claimable > 0 ? (
          <span className="side-badge side-badge--green">{claimable}</span>
        ) : (
          pendingAccept && <span className="side-badge side-badge--dot" aria-hidden="true" />
        )}
      </motion.button>
      {anyHired && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.86 }}
          className="side-btn"
          title="Kelola Pekerja"
          aria-label="Kelola Pekerja"
          data-tutorial-target="workers-btn"
          data-guide-id="workers-btn"
          onClick={() => {
            SoundEngine.unlock();
            openModal('workers');
          }}
        >
          <HardHat size={18} strokeWidth={2.6} />
          <span className="labeled-btn__text">Pekerja</span>
        </motion.button>
      )}
    </nav>
  );
};
