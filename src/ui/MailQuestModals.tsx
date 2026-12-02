import { Axe, Check, ClipboardList, Gift, HardHat, Mail, MailOpen, ShoppingBasket, Sprout, Store } from 'lucide-react';
import type { ReactNode } from 'react';
import { QUEST_BONUS, questDone, questText } from '../data/dailyQuests';
import { useGameStore } from '../store/useGameStore';
import { SoundEngine } from '../systems/SoundEngine';
import type { DailyQuest, MailItem } from '../types/game';
import { CoinIcon, CropIcon, DropIcon, PakTaniAvatar } from './CropIcon';
import { ModalShell, WoodButton } from './ModalShell';

// ============================================================================
// Kotak Surat (daftar + panel baca) & Papan Tugas Harian (3 tugas + bonus).
// Keduanya max-h 90dvh, kepala & kaki terpaku, isi bergulir (muat di layar 360–400 px).
// ============================================================================
const MailKindIcon = ({ kind }: { kind: MailItem['kind'] }) => {
  if (kind === 'daily') return <ClipboardList size={18} strokeWidth={2.6} />;
  if (kind === 'invite') return <HardHat size={18} strokeWidth={2.6} />;
  return <Mail size={18} strokeWidth={2.6} />;
};

export const MailModal = () => {
  const open = useGameStore((s) => s.modals.mail);
  const mail = useGameStore((s) => s.progress.mail);
  const openId = useGameStore((s) => s.mailOpenId);
  const quests = useGameStore((s) => s.progress.quests);
  const location = useGameStore((s) => s.location);
  const readMail = useGameStore((s) => s.readMail);
  const accept = useGameStore((s) => s.acceptDailyQuests);
  const close = useGameStore((s) => s.closeModal);
  const openModal = useGameStore((s) => s.openModal);
  const current = mail.find((m) => m.id === openId) ?? mail[0] ?? null;
  const isTodayDaily = !!current && current.kind === 'daily' && !!quests && quests.day === current.day;

  let footer: ReactNode = null;
  if (isTodayDaily && quests && !quests.accepted) {
    footer = (
      <WoodButton variant="green" className="w-full" onClick={accept} dataTarget="mail-accept">
        <Check size={20} strokeWidth={3} /> Terima 3 Tugas Hari Ini
      </WoodButton>
    );
  } else if (isTodayDaily) {
    footer = (
      <WoodButton
        variant="primary"
        className="w-full"
        dataTarget="mail-quests"
        onClick={() => {
          close('mail');
          openModal('quests');
        }}
      >
        <ClipboardList size={20} /> Lihat Papan Tugas
      </WoodButton>
    );
  } else if (current?.kind === 'invite') {
    footer = (
      <WoodButton variant="primary" className="w-full" onClick={() => close('mail')}>
        {location === 'farm' ? 'Siap! Naik motor di luar gerbang' : 'Siap, Pak Tani!'}
      </WoodButton>
    );
  }

  return (
    <ModalShell open={open} onClose={() => close('mail')} title="Kotak Surat" width="max-w-2xl" z={70} footer={footer} closeTarget="mail-close">
      {mail.length === 0 ? (
        <div className="empty-note">
          <MailOpen size={34} />
          <p>Belum ada surat. Pak Tani mengirim surat tugas setiap pagi!</p>
        </div>
      ) : (
        <div className="mail-split">
          <ul className="mail-list" aria-label="Daftar surat">
            {mail.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  className={`mail-item ${m.id === current?.id ? 'mail-item--on' : ''} ${m.read ? '' : 'mail-item--unread'}`}
                  onClick={() => {
                    SoundEngine.play('click');
                    readMail(m.id);
                  }}
                >
                  <span className={`mail-item__icon mail-item__icon--${m.kind}`}>
                    <MailKindIcon kind={m.kind} />
                  </span>
                  <span className="mail-item__text">
                    <span className="mail-item__title">{m.title}</span>
                    <span className="mail-item__meta">Hari ke-{m.day}</span>
                  </span>
                  {!m.read && <span className="mail-item__dot" aria-label="Belum dibaca" />}
                </button>
              </li>
            ))}
          </ul>
          {current && (
            <article className="mail-read">
              <header className="mail-read__head">
                <PakTaniAvatar size={40} />
                <div className="min-w-0">
                  <h3 className="mail-read__title">{current.title}</h3>
                  <p className="mail-read__from">Dari: Pak Tani · Hari ke-{current.day}</p>
                </div>
              </header>
              <p className="mail-read__body">{current.body}</p>
              {isTodayDaily && quests && (
                <ul className="mail-quests">
                  {quests.list.map((q) => (
                    <li key={q.id}>
                      <QuestIcon q={q} size={24} />
                      <span className="min-w-0 flex-1">{questText(q)}</span>
                      <span className="mail-quests__reward">
                        <CoinIcon size={13} /> {q.rewardCoins}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          )}
        </div>
      )}
    </ModalShell>
  );
};

/** Ikon tugas yang akurat: ikon komoditas bila tugasnya spesifik, selain itu ikon jenis tugas */
export const QuestIcon = ({ q, size = 36 }: { q: DailyQuest; size?: number }) => {
  const k = Math.round(size * 0.62);
  let main: ReactNode;
  if (q.cropId && (q.kind === 'plant' || q.kind === 'harvest')) main = <CropIcon crop={q.cropId} size={size} />;
  else if (q.kind === 'plant') main = <Sprout size={k} color="#2F7D2B" strokeWidth={2.6} />;
  else if (q.kind === 'water') main = <DropIcon size={k} />;
  else if (q.kind === 'harvest') main = <ShoppingBasket size={k} color="#7C4A21" strokeWidth={2.6} />;
  else if (q.kind === 'serve') main = <Store size={k} color="#C2410C" strokeWidth={2.6} />;
  else if (q.kind === 'earn') main = <CoinIcon size={k} />;
  else main = <Axe size={k} color="#7C4A21" strokeWidth={2.6} />;
  const tag = q.cropId ? (q.kind === 'plant' ? <Sprout size={11} strokeWidth={3} /> : <ShoppingBasket size={11} strokeWidth={3} />) : null;
  return (
    <span className="quest-icon" style={{ width: size + 6, height: size + 6 }}>
      {main}
      {tag && <span className="quest-icon__tag">{tag}</span>}
    </span>
  );
};

const QuestRow = ({ q, accepted }: { q: DailyQuest; accepted: boolean }) => {
  const claim = useGameStore((s) => s.claimQuest);
  const done = questDone(q);
  const shown = Math.min(q.progress, q.target);
  const pct = (shown / q.target) * 100;
  return (
    <li className={`quest-row ${q.claimed ? 'quest-row--claimed' : done ? 'quest-row--done' : ''}`}>
      <QuestIcon q={q} />
      <div className="quest-row__main">
        <p className="quest-row__text">{questText(q)}</p>
        <div className="quest-row__bar" aria-label={`Progres ${shown} dari ${q.target}`}>
          <span className="quest-row__fill" style={{ width: `${pct}%` }} />
          <span className="quest-row__count">
            {shown.toLocaleString('id-ID')}/{q.target.toLocaleString('id-ID')}
          </span>
        </div>
        <p className="quest-row__reward">
          <CoinIcon size={14} /> +{q.rewardCoins} Koin · <b>+{q.rewardExp} EXP</b>
        </p>
      </div>
      {q.claimed ? (
        <span className="quest-row__ok">
          <Check size={16} strokeWidth={3.4} /> Diklaim
        </span>
      ) : (
        <button type="button" className="quest-claim" disabled={!accepted || !done} onClick={() => claim(q.id)}>
          <Gift size={15} strokeWidth={2.8} /> Klaim Hadiah
        </button>
      )}
    </li>
  );
};

export const QuestModal = () => {
  const open = useGameStore((s) => s.modals.quests);
  const quests = useGameStore((s) => s.progress.quests);
  const day = useGameStore((s) => s.progress.dayCount);
  const close = useGameStore((s) => s.closeModal);
  const accept = useGameStore((s) => s.acceptDailyQuests);
  const openMailbox = useGameStore((s) => s.openMailbox);
  const readMail = useGameStore((s) => s.readMail);
  const claimBonus = useGameStore((s) => s.claimQuestBonus);
  const allClaimed = !!quests && quests.list.every((q) => q.claimed);
  const doneCount = quests ? quests.list.filter((q) => q.claimed).length : 0;

  let footer: ReactNode = null;
  if (quests && !quests.accepted) {
    footer = (
      <div className="flex gap-2">
        <WoodButton
          variant="cream"
          className="flex-1"
          onClick={() => {
            close('quests');
            openMailbox();
            readMail(`mail_daily_${quests.day}`);
          }}
        >
          <Mail size={18} /> Buka Surat
        </WoodButton>
        <WoodButton variant="green" className="flex-[1.6]" onClick={accept}>
          <Check size={20} strokeWidth={3} /> Terima 3 Tugas Hari Ini
        </WoodButton>
      </div>
    );
  } else if (quests && allClaimed && !quests.bonusClaimed) {
    footer = (
      <WoodButton variant="green" className="w-full" onClick={claimBonus} pulse>
        <Gift size={20} /> Klaim Bonus +{QUEST_BONUS.coins} Koin & +{QUEST_BONUS.exp} EXP
      </WoodButton>
    );
  }

  return (
    <ModalShell open={open} onClose={() => close('quests')} title={`Papan Tugas · Hari ke-${quests?.day ?? day}`} width="max-w-xl" z={70} footer={footer} closeTarget="quests-close">
      {!quests ? (
        <div className="empty-note">
          <ClipboardList size={34} />
          <p>Belum ada tugas. Surat tugas dari Pak Tani tiba setiap pagi pukul 06:00.</p>
        </div>
      ) : (
        <>
          {!quests.accepted && <p className="quest-note">Baca surat pagi dari Pak Tani atau tekan “Terima 3 Tugas Hari Ini” untuk mulai mencatat progres.</p>}
          <ul className={`quest-list ${quests.accepted ? '' : 'quest-list--pending'}`}>
            {quests.list.map((q) => (
              <QuestRow key={q.id} q={q} accepted={quests.accepted} />
            ))}
          </ul>
          <div className={`quest-bonus ${quests.bonusClaimed ? 'quest-bonus--done' : allClaimed ? 'quest-bonus--ready' : ''}`}>
            <Gift size={22} />
            <div className="min-w-0 flex-1">
              <p className="quest-bonus__title">Bonus Selesaikan Ketiganya</p>
              <p className="quest-bonus__sub">
                {quests.bonusClaimed ? 'Sudah diklaim — sampai jumpa besok pagi!' : `${doneCount}/3 tugas diklaim · +${QUEST_BONUS.coins} Koin & +${QUEST_BONUS.exp} EXP`}
              </p>
            </div>
            {quests.bonusClaimed && <Check size={20} strokeWidth={3.4} />}
          </div>
        </>
      )}
    </ModalShell>
  );
};
