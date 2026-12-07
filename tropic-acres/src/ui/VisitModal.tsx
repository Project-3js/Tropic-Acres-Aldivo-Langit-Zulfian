import { Check, CloudUpload, Copy, Globe2, Heart, Home, Loader2, RefreshCw, Search, Shuffle, Users, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FENCE_LEVELS, canopySecondary } from '../data/catalog';
import { cleanQuery, onlineConfigured, timeAgo, type OnlineFarmRow } from '../services/onlineFarmService';
import { normalizeFarmCode } from '../services/onlineIdentity';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';
import { SoundEngine } from '../systems/SoundEngine';
import { CropIcon } from './CropIcon';
import { ModalShell, WoodButton } from './ModalShell';
import { SmartTextInput } from './SmartTextInput';

// ============================================================================
// Kunjungi Kebun (v1.10): tab "🌐 Kebun Pemain Online" (Supabase) + "🏡 Kebun Contoh (NPC)"
// (3 kebun NPC + kode offline TA1:… sebagai cadangan bila offline / env belum diisi).
// ============================================================================
type VisitTab = 'online' | 'npc';

const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // WebView lama / izin ditolak → fallback textarea tersembunyi
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
};

// ----------------------------------------------------------------------------
// Kartu "Kode Kebunmu" + status sinkronisasi
// ----------------------------------------------------------------------------
const MyCodeCard = ({ now }: { now: number }) => {
  const identity = useGameStore((s) => s.progress.online);
  const likes = useGameStore((s) => s.farm.likes);
  const sync = useGameStore((s) => s.syncOnline);
  const status = useOnlineStore((s) => s.status);
  const message = useOnlineStore((s) => s.message);
  const [copied, setCopied] = useState(false);
  const configured = onlineConfigured();
  const syncing = status === 'syncing';

  let statusText: string;
  if (!configured) statusText = 'Mode offline — server online belum dikonfigurasi.';
  else if (syncing) statusText = 'Sedang menyinkronkan…';
  else if (status === 'offline') statusText = 'Perangkat offline — akan disinkronkan saat tersambung.';
  else if (status === 'error') statusText = message || 'Sinkronisasi gagal. Coba lagi.';
  else statusText = identity.lastSyncAt ? `Terakhir disinkronkan: ${timeAgo(identity.lastSyncAt, now)}` : 'Belum pernah disinkronkan — tekan Sinkronkan Online.';

  return (
    <section className={`mycode-card ${configured ? '' : 'mycode-card--off'}`} data-mycode-card data-guide-id="my-farm-code">
      <div className="mycode-card__main">
        <span className="mycode-card__label">Kode Kebunmu</span>
        <span className="mycode-card__code" data-my-farm-code>
          {identity.farmCode}
        </span>
        <span className="mycode-card__likes" title="Total Like kebunmu">
          <Heart size={13} fill="currentColor" /> {likes}
        </span>
      </div>
      <div className="mycode-card__actions">
        <button
          type="button"
          className="mini-btn"
          onClick={async () => {
            SoundEngine.play('click');
            const ok = await copyText(identity.farmCode);
            if (ok) {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1800);
            } else useGameStore.getState().pushToast(`Salin otomatis tidak tersedia. Kodemu: ${identity.farmCode}`, 'info');
          }}
          data-copy-code
        >
          {copied ? <Check size={15} strokeWidth={3} /> : <Copy size={15} />} {copied ? 'Tersalin!' : 'Salin Kode'}
        </button>
        <button type="button" className="mini-btn mini-btn--go" disabled={!configured || syncing} onClick={() => void sync(true)} data-sync-now>
          {syncing ? <Loader2 size={15} className="spin" /> : <CloudUpload size={15} />} Sinkronkan Online
        </button>
      </div>
      <p className={`mycode-card__status mycode-card__status--${configured ? status : 'disabled'}`} data-sync-status>
        {!configured || status === 'offline' ? <WifiOff size={12} /> : null} {statusText}
      </p>
    </section>
  );
};

// ----------------------------------------------------------------------------
// Tab Online
// ----------------------------------------------------------------------------
const OnlineRow = ({ row, mine, now }: { row: OnlineFarmRow; mine: boolean; now: number }) => {
  const visit = useGameStore((s) => s.visitOnlineFarm);
  const loadingCode = useOnlineStore((s) => s.loadingCode);
  const loading = loadingCode === row.code;
  return (
    <li className={`online-row ${mine ? 'online-row--mine' : ''}`} data-online-farm={row.code}>
      <span className="online-row__fruits" aria-hidden="true">
        {row.featured.length > 0 ? row.featured.map((c) => <CropIcon key={c} crop={c} size={22} />) : <CropIcon crop="wortel" size={22} />}
      </span>
      <div className="online-row__main">
        <p className="online-row__name">
          {row.farmName}
          <span className="online-row__code">{row.code}</span>
          {mine && <span className="online-row__mine">Kebunmu</span>}
        </p>
        <p className="online-row__meta">
          Lv {row.level} · Hari ke-{row.day} · aktif {timeAgo(row.updatedAt, now)}
        </p>
      </div>
      <span className="online-row__likes">
        <Heart size={14} fill="currentColor" /> {row.likes}
      </span>
      {mine ? (
        <span className="online-row__self">
          <Home size={14} />
        </span>
      ) : (
        <button type="button" className="mini-btn mini-btn--go" disabled={!!loadingCode} onClick={() => void visit(row.code)} data-visit-online={row.code}>
          {loading ? <Loader2 size={14} className="spin" /> : null} Kunjungi
        </button>
      )}
    </li>
  );
};

const OnlineTab = ({ now }: { now: number }) => {
  const list = useOnlineStore((s) => s.list);
  const loading = useOnlineStore((s) => s.listLoading);
  const error = useOnlineStore((s) => s.listError);
  const loadedAt = useOnlineStore((s) => s.listLoadedAt);
  const load = useGameStore((s) => s.loadOnlineFarms);
  const visit = useGameStore((s) => s.visitOnlineFarm);
  const myCode = useGameStore((s) => s.progress.online.farmCode);
  const [q, setQ] = useState('');
  const configured = onlineConfigured();

  useEffect(() => {
    // muat sekali saat tab dibuka (atau bila daftar sudah > 60 dtk)
    if (configured && Date.now() - useOnlineStore.getState().listLoadedAt > 60000) void load('');
  }, [configured, load]);

  const submit = () => {
    const code = normalizeFarmCode(q);
    if (code && q.replace(/[\s-]/g, '').length <= 6 && code !== myCode) {
      void visit(code);
      return;
    }
    void load(cleanQuery(q));
  };

  return (
    <>
      <MyCodeCard now={now} />
      {configured ? (
        <>
          <div className="online-search">
            <Search size={16} className="online-search__icon" />
            <SmartTextInput
              value={q}
              onChange={(v) => setQ(v.slice(0, 24))}
              onSubmit={submit}
              label="Cari Nama / Kode"
              maxLength={24}
              placeholder="Cari nama kebun atau kode TA-XXXX"
              className="wood-input online-search__input"
              okLabel="Cari"
              target="online-search"
            />
            <button type="button" className="mini-btn" onClick={submit} disabled={loading} data-online-search-go>
              <Search size={15} /> Cari
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                setQ('');
                void load('');
              }}
              disabled={loading}
              title="Muat ulang daftar"
              data-online-refresh
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
            </button>
          </div>
          {error ? (
            <div className="online-empty online-empty--error" data-online-error>
              <WifiOff size={22} />
              <p>{error}</p>
            </div>
          ) : loading && list.length === 0 ? (
            <div className="online-empty">
              <Loader2 size={22} className="spin" />
              <p>Memuat kebun pemain online…</p>
            </div>
          ) : list.length === 0 && loadedAt > 0 ? (
            <div className="online-empty" data-online-empty>
              <Globe2 size={22} />
              <p>Belum ada kebun yang cocok. Ajak teman memakai kode kebunmu!</p>
            </div>
          ) : (
            <ul className="online-list" data-online-list>
              {list.map((r) => (
                <OnlineRow key={r.code} row={r} mine={r.code === myCode} now={now} />
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="online-empty" data-online-disabled>
          <WifiOff size={22} />
          <p>
            Kebun Pemain Online belum aktif di versi ini. Kamu tetap bisa berkunjung ke <b>Kebun Contoh (NPC)</b> dan bertukar kode offline <b>TA1:…</b> dengan teman.
          </p>
        </div>
      )}
    </>
  );
};

// ----------------------------------------------------------------------------
// Tab Kebun Contoh (NPC) + kode offline TA1
// ----------------------------------------------------------------------------
const NpcTab = () => {
  const community = useGameStore((s) => s.community);
  const likedIds = useGameStore((s) => s.progress.likedFarmIds);
  const startVisit = useGameStore((s) => s.startVisit);
  const visitRandom = useGameStore((s) => s.visitRandom);
  const visitByCode = useGameStore((s) => s.visitByCode);
  const visitOnline = useGameStore((s) => s.visitOnlineFarm);
  const exportCode = useGameStore((s) => s.exportMyFarmCode);
  const [code, setCode] = useState('');
  const [myCode, setMyCode] = useState('');
  const [copied, setCopied] = useState(false);

  const copyMine = async () => {
    const c = exportCode();
    setMyCode(c);
    const ok = await copyText(c);
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 1800);
    else useGameStore.getState().pushToast('Salin otomatis tidak tersedia. Pilih teks kode lalu salin manual.', 'info');
  };

  const load = () => {
    const short = normalizeFarmCode(code);
    // kode pendek TA-XXXX diketik di sini → arahkan ke kebun online
    if (short && code.trim().length <= 8) {
      void visitOnline(short).then((ok) => ok && setCode(''));
      return;
    }
    if (visitByCode(code)) setCode('');
  };

  return (
    <>
      {community.length === 0 ? (
        <p className="py-6 text-center font-extrabold text-[#8a5a33]">Memuat kebun contoh…</p>
      ) : (
        <div className="npc-grid grid gap-2 sm:grid-cols-3">
          {community.map(({ summary, farm }) => {
            const liked = likedIds.includes(summary.farmId);
            return (
              <article key={summary.farmId} className="farm-card" data-npc-farm={summary.farmId}>
                <div
                  className="farm-card__awning"
                  style={{ background: `repeating-linear-gradient(90deg, ${summary.canopyColorHex} 0 14px, ${canopySecondary(summary.canopyColorHex)} 14px 28px)` }}
                />
                <div className="farm-card__body">
                  <h3 className="farm-card__title font-display text-lg leading-tight text-wood">{summary.farmName}</h3>
                  <p className="farm-card__meta text-xs font-extrabold text-[#8a5a33]">
                    {summary.ownerName} · Lv {summary.level} ({FENCE_LEVELS[summary.level].sizeLabel})
                  </p>
                  <p className="farm-card__desc mt-1 text-[13px] font-bold leading-snug text-[#5c3a1c]">{summary.description}</p>
                  <div className="farm-card__row mt-1.5 flex items-center gap-1">
                    {summary.highlights.map((c) => (
                      <CropIcon key={c} crop={c} size={22} />
                    ))}
                    <span className={`ml-auto flex items-center gap-1 text-sm font-black ${liked ? 'text-[#E63946]' : 'text-[#8a5a33]'}`}>
                      <Heart size={15} fill={liked ? 'currentColor' : 'none'} strokeWidth={2.6} /> {summary.likes}
                    </span>
                  </div>
                  <WoodButton variant="green" className="farm-card__go mt-2 w-full" onClick={() => startVisit(farm)}>
                    Kunjungi
                  </WoodButton>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="visit-boxes mt-3 grid gap-3 sm:grid-cols-2">
        <section className="visit-box">
          <h3 className="visit-box__title">
            <Users size={16} /> Kode offline teman
          </h3>
          <SmartTextInput
            multiline
            label="Kode Kebun Teman"
            className="wood-input h-16 resize-none font-mono text-[11px]"
            value={code}
            onChange={setCode}
            placeholder="Tempel kode offline TA1:… (atau ketik kode online TA-XXXX)"
            ariaLabel="Kode kebun teman"
            target="visit-code"
          />
          <div className="mt-2 flex gap-2">
            <WoodButton variant="primary" className="flex-1" disabled={!code.trim()} onClick={load}>
              Muat Kode
            </WoodButton>
            <WoodButton variant="sky" onClick={() => void visitRandom()}>
              <Shuffle size={18} /> Kunjungi Acak
            </WoodButton>
          </div>
        </section>
        <section className="visit-box">
          <h3 className="visit-box__title">Bagikan kebunmu (offline)</h3>
          <textarea
            className="wood-input h-16 resize-none font-mono text-[11px]"
            readOnly
            value={myCode}
            placeholder="Tekan Salin Kode TA1 untuk membuat kode offline kebunmu."
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Kode offline kebunku"
          />
          <WoodButton className="mt-2 w-full" onClick={() => void copyMine()}>
            {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? 'Kode tersalin!' : 'Salin Kode TA1'}
          </WoodButton>
        </section>
      </div>
    </>
  );
};

export const VisitModal = () => {
  const open = useGameStore((s) => s.modals.visit);
  const close = useGameStore((s) => s.closeModal);
  const tab = useGameStore((s) => s.uiTabs.visit);
  const setUiTab = useGameStore((s) => s.setUiTab);
  const setTab = (t: VisitTab) => setUiTab('visit', t);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    // saat dibuka: tab Online bila server online aktif, selain itu Kebun Contoh (NPC)
    useGameStore.getState().setUiTab('visit', onlineConfigured() ? 'online' : 'npc');
    setNow(Date.now());
    // perbarui teks "x menit lalu" (interval UI biasa, bukan render loop 3D)
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [open]);

  const tabBtn = (id: VisitTab, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      className={`modal-tab ${tab === id ? 'modal-tab--on' : ''}`}
      onClick={() => {
        SoundEngine.play('click');
        setTab(id);
      }}
      data-visit-tab={id}
      data-guide-id={`visit-tab-${id}`}
    >
      <span className="modal-tab__label">{label}</span>
    </button>
  );

  return (
    <ModalShell
      open={open}
      onClose={() => close('visit')}
      title="Kunjungi Kebun"
      width="max-w-3xl"
      z={75}
      cardClass="visit-modal"
      tabs={
        <div className="modal-tabs" role="tablist" aria-label="Pilihan kunjungan">
          {tabBtn('online', '🌐 Kebun Pemain Online')}
          {tabBtn('npc', '🏡 Kebun Contoh (NPC)')}
        </div>
      }
    >
      {tab === 'online' ? <OnlineTab now={now} /> : <NpcTab />}
    </ModalShell>
  );
};
