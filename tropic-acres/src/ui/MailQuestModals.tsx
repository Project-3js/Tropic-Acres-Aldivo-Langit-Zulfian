import {
  Apple,
  Axe,
  BookOpen,
  Check,
  ClipboardList,
  Compass,
  Coins,
  Gift,
  HardHat,
  Heart,
  House,
  Lock,
  Mail,
  MailOpen,
  PartyPopper,
  PawPrint,
  ShoppingBasket,
  Sparkles,
  Sprout,
  Star,
  Store,
  Tent,
  Trophy,
  Users,
} from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { claimableCount, QUEST_BONUS, questDone, questText } from '../data/dailyQuests';
import { ACHIEVEMENTS, achievementsClaimable, type AchievementDef } from '../data/achievements';
import { COOP_UNLOCK_LEVEL, CROPS, DECOR_ITEMS, EGG_PRICE, PRODUCE_ORDER, produceName } from '../data/catalog';
import { useGameStore } from '../store/useGameStore';
import { GUIDES, isGuideId } from '../data/featureGuides';
import { guideMailAction, guideMailButtonText } from '../systems/FeatureGuides';
import { SoundEngine } from '../systems/SoundEngine';
import type { AchievementId, DailyQuest, MailItem, ProduceId } from '../types/game';
import { CoinIcon, CropIcon, DropIcon, PakTaniAvatar } from './CropIcon';
import { ModalShell, WoodButton } from './ModalShell';

// ============================================================================
// Kotak Surat (daftar + panel baca) & Papan Tugas Harian (3 tugas + bonus).
// Keduanya max-h 90dvh, kepala & kaki terpaku, isi bergulir (muat di layar 360–400 px).
// ============================================================================
const MailKindIcon = ({ kind }: { kind: MailItem['kind'] }) => {
  if (kind === 'daily') return <ClipboardList size={18} strokeWidth={2.6} />;
  if (kind === 'invite') return <HardHat size={18} strokeWidth={2.6} />;
  if (kind === 'event') return <PartyPopper size={18} strokeWidth={2.6} />;
  if (kind === 'visit') return <Heart size={18} strokeWidth={2.6} />;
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
  } else if (current && isGuideId(current.guide)) {
    // v1.11 — surat fitur: "Tunjukkan Caranya" (mini-tutorial) / "Siap, Mengerti!" (sorotan singkat)
    const gid = current.guide;
    const tutorialGuide = GUIDES[gid].kind === 'tutorial';
    footer = (
      <WoodButton variant={tutorialGuide ? 'primary' : 'green'} className="w-full" onClick={() => guideMailAction(gid)} guideId="mail-guide-btn" dataTarget="mail-guide-btn">
        {tutorialGuide ? <Compass size={20} /> : <Check size={20} strokeWidth={3} />} {guideMailButtonText(gid)}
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
                  data-guide-id={`mail-${m.id}`}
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

// ----------------------------------------------------------------------------
// v1.9 — Buku Panen (koleksi 9 komoditas + Telur Ayam)
// ----------------------------------------------------------------------------
const HarvestBook = () => {
  const stats = useGameStore((s) => s.progress.stats);
  const level = useGameStore((s) => s.progress.level);
  const coop = useGameStore((s) => s.farm.coopBuilt);
  const unlocked = (id: ProduceId) => (id === 'telur' ? coop || stats.harvested.telur > 0 : CROPS[id].unlockLevel <= level);
  const found = PRODUCE_ORDER.filter((id) => stats.harvested[id] > 0).length;
  const total = PRODUCE_ORDER.reduce((a, id) => a + stats.harvested[id], 0);
  return (
    <>
      <p className="book-summary" data-book-summary>
        <BookOpen size={16} /> Koleksi <b>{found}/{PRODUCE_ORDER.length}</b> · Total dipanen <b>{total.toLocaleString('id-ID')}</b> · Panen Emas{' '}
        <b>{stats.goldenTotal.toLocaleString('id-ID')} ✨</b>
      </p>
      <ul className="book-grid">
        {PRODUCE_ORDER.map((id) => {
          const open = unlocked(id);
          const n = stats.harvested[id];
          const gold = id !== 'telur' && stats.goldenEver.includes(id);
          const price = id === 'telur' ? EGG_PRICE : CROPS[id].sellPrice;
          return (
            <li key={id} className={`book-card ${open ? '' : 'book-card--locked'} ${n > 0 ? 'book-card--found' : ''}`} data-book-item={id}>
              <span className="book-card__icon">
                <CropIcon crop={id} size={40} />
                {!open && (
                  <span className="book-card__lock">
                    <Lock size={14} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="book-card__name">{produceName(id)}</span>
              {open ? (
                <span className="book-card__meta">
                  Dipanen <b>{n.toLocaleString('id-ID')}</b>
                </span>
              ) : (
                <span className="book-card__meta">{id === 'telur' ? `Kandang Ayam (Lv. ${COOP_UNLOCK_LEVEL})` : `Terbuka di Lv. ${CROPS[id].unlockLevel}`}</span>
              )}
              <span className="book-card__price">
                <CoinIcon size={12} /> {price} / buah
              </span>
              {gold && (
                <span className="book-card__gold" title="Pernah Panen Emas">
                  ✨<span className="book-card__gold-text"> Pernah Panen Emas</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
};

// ----------------------------------------------------------------------------
// v1.9 — Pencapaian (10 target jangka panjang + hadiah koin / dekorasi eksklusif)
// ----------------------------------------------------------------------------
const ACH_ICON: Record<AchievementId, ReactNode> = {
  petani_pemula: <Sprout size={20} strokeWidth={2.6} />,
  tangan_emas: <Sparkles size={20} strokeWidth={2.6} />,
  pengusaha_kios: <Store size={20} strokeWidth={2.6} />,
  favorit_vip: <Star size={20} strokeWidth={2.6} />,
  bos_pertanian: <Users size={20} strokeWidth={2.6} />,
  arsitek_kebun: <House size={20} strokeWidth={2.6} />,
  sultan_tropis: <Coins size={20} strokeWidth={2.6} />,
  penakluk_pasar_raya: <Tent size={20} strokeWidth={2.6} />,
  kolektor_buah: <Apple size={20} strokeWidth={2.6} />,
  sahabat_hewan: <PawPrint size={20} strokeWidth={2.6} />,
};

const AchievementRow = ({ a }: { a: AchievementDef }) => {
  const cur = useGameStore((s) => a.progress(s.progress, s.farm).cur);
  const prog = { cur, target: a.progress(useGameStore.getState().progress, useGameStore.getState().farm).target };
  const claimed = useGameStore((s) => s.progress.achClaimed.includes(a.id));
  const claim = useGameStore((s) => s.claimAchievement);
  const done = prog.cur >= prog.target;
  const shown = Math.min(prog.cur, prog.target);
  return (
    <li className={`ach-row ${claimed ? 'ach-row--claimed' : done ? 'ach-row--done' : ''}`} data-ach={a.id}>
      <span className="ach-row__icon">{ACH_ICON[a.id]}</span>
      <div className="ach-row__main">
        <p className="ach-row__name">
          {a.name}
          {claimed && <Trophy size={13} strokeWidth={2.8} className="ach-row__trophy" />}
        </p>
        <p className="ach-row__desc">{a.description}</p>
        <div className="quest-row__bar" aria-label={`Progres ${shown} dari ${prog.target}`}>
          <span className="quest-row__fill" style={{ width: `${(shown / prog.target) * 100}%` }} />
          <span className="quest-row__count">
            {shown.toLocaleString('id-ID')}/{prog.target.toLocaleString('id-ID')}
          </span>
        </div>
        <p className="quest-row__reward">
          <CoinIcon size={14} /> +{a.reward.toLocaleString('id-ID')} Koin
          {a.decor && (
            <>
              {' '}
              · <b className="ach-row__decor">+ {DECOR_ITEMS[a.decor].name}</b>
            </>
          )}
        </p>
      </div>
      {claimed ? (
        <span className="quest-row__ok">
          <Check size={16} strokeWidth={3.4} /> Diklaim
        </span>
      ) : (
        <button type="button" className="quest-claim" disabled={!done} onClick={() => claim(a.id)} data-ach-claim={a.id}>
          <Gift size={15} strokeWidth={2.8} /> Klaim
        </button>
      )}
    </li>
  );
};

const AchievementList = () => {
  const claimedN = useGameStore((s) => s.progress.achClaimed.length);
  return (
    <>
      <p className="book-summary">
        <Trophy size={16} /> Pencapaian diklaim <b>{claimedN}/{ACHIEVEMENTS.length}</b> · Dekorasi eksklusif dipasang gratis di Mode Dekor.
      </p>
      <ul className="quest-list ach-list">
        {ACHIEVEMENTS.map((a) => (
          <AchievementRow key={a.id} a={a} />
        ))}
      </ul>
    </>
  );
};

type QuestTab = 'daily' | 'book' | 'ach';

export const QuestModal = () => {
  const open = useGameStore((s) => s.modals.quests);
  const quests = useGameStore((s) => s.progress.quests);
  const day = useGameStore((s) => s.progress.dayCount);
  const close = useGameStore((s) => s.closeModal);
  const accept = useGameStore((s) => s.acceptDailyQuests);
  const openMailbox = useGameStore((s) => s.openMailbox);
  const readMail = useGameStore((s) => s.readMail);
  const claimBonus = useGameStore((s) => s.claimQuestBonus);
  const achReady = useGameStore((s) => achievementsClaimable(s.progress, s.farm));
  const dailyReady = useGameStore((s) => claimableCount(s.progress.quests));
  const tab = useGameStore((s) => s.uiTabs.quests);
  const setUiTab = useGameStore((s) => s.setUiTab);
  const setTab = (t: QuestTab) => setUiTab('quests', t);
  // dibuka saat hanya pencapaian yang siap diklaim → langsung ke tab Pencapaian
  useEffect(() => {
    if (!open) return;
    const st = useGameStore.getState();
    const a = achievementsClaimable(st.progress, st.farm);
    const d = claimableCount(st.progress.quests);
    st.setUiTab('quests', a > 0 && d === 0 ? 'ach' : 'daily');
  }, [open]);
  const allClaimed = !!quests && quests.list.every((q) => q.claimed);
  const doneCount = quests ? quests.list.filter((q) => q.claimed).length : 0;

  let footer: ReactNode = null;
  if (tab === 'daily' && quests && !quests.accepted) {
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
  } else if (tab === 'daily' && quests && allClaimed && !quests.bonusClaimed) {
    footer = (
      <WoodButton variant="green" className="w-full" onClick={claimBonus} pulse>
        <Gift size={20} /> Klaim Bonus +{QUEST_BONUS.coins} Koin & +{QUEST_BONUS.exp} EXP
      </WoodButton>
    );
  } else if (tab !== 'daily') {
    footer = (
      <WoodButton variant="cream" className="w-full" onClick={() => close('quests')}>
        Tutup
      </WoodButton>
    );
  }

  const tabBtn = (id: QuestTab, icon: ReactNode, label: string, badge: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      className={`modal-tab ${tab === id ? 'modal-tab--on' : ''}`}
      onClick={() => {
        SoundEngine.play('click');
        setTab(id);
      }}
      data-quest-tab={id}
      data-guide-id={`quest-tab-${id}`}
    >
      {icon} <span className="modal-tab__label">{label}</span>
      {badge > 0 && <span className="modal-tab__badge">{badge}</span>}
    </button>
  );

  return (
    <ModalShell
      open={open}
      onClose={() => close('quests')}
      title={tab === 'daily' ? `Papan Tugas · Hari ke-${quests?.day ?? day}` : tab === 'book' ? 'Buku Panen' : 'Pencapaian'}
      width="max-w-xl"
      z={70}
      footer={footer}
      closeTarget="quests-close"
      cardClass={`quest-card quest-card--${tab}`}
      tabs={
        <div className="modal-tabs" role="tablist" aria-label="Menu Papan Tugas">
          {tabBtn('daily', <ClipboardList size={15} />, 'Quest Harian', dailyReady)}
          {tabBtn('book', <BookOpen size={15} />, 'Buku Panen', 0)}
          {tabBtn('ach', <Trophy size={15} />, 'Pencapaian', achReady)}
        </div>
      }
    >
      {tab === 'book' ? (
        <HarvestBook />
      ) : tab === 'ach' ? (
        <AchievementList />
      ) : !quests ? (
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
