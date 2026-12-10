import { ArrowBigDown } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { guidePrimary, skipActiveGuide, useGuideView, type GuideView } from '../systems/FeatureGuides';

// ============================================================================
// v1.11 — SpotlightOverlay: cincin berdenyut + panah memantul + kartu info ringkas (maks. 280px).
//  • Posisi dibaca dari getBoundingClientRect tiap frame (rAF), DOM ditulis hanya bila berubah.
//  • Lapisan pointer-events: none → target yang disorot tetap bisa diketuk; hanya kartu yang menerima sentuhan.
//  • Kartu otomatis pindah ke sisi layar yang kosong (tidak menutupi target/label) & tidak terpotong tepi layar.
//  • TANPA blur latar (backdrop), TANPA komponen Html drei, TANPA setState per frame.
// ============================================================================

type Rect = { x: number; y: number; w: number; h: number };
const EDGE = 8;
const LABEL_H = 62;

const overlap = (a: Rect, b: Rect): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};
const rectOf = (el: Element | null): Rect | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
};
const clip = (r: Rect, c: Rect): Rect | null => {
  const x = Math.max(r.x, c.x);
  const y = Math.max(r.y, c.y);
  const w = Math.min(r.x + r.w, c.x + c.w) - x;
  const h = Math.min(r.y + r.h, c.y + c.h) - y;
  return w > 4 && h > 4 ? { x, y, w, h } : null;
};
const findTarget = (ids: string[]): HTMLElement | null => {
  for (const id of ids) {
    const els = document.querySelectorAll<HTMLElement>(`[data-guide-id="${id}"]`);
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
};

/** <html data-guide-card="tl|tr|tc"> → toast menyingkir ke sisi kartu yang kosong (tidak menumpuk) */
const setFlag = (slot: string | null, r?: Rect) => {
  const root = document.documentElement;
  if (slot && r) {
    if (root.dataset.guideCard !== slot) root.dataset.guideCard = slot;
    root.style.setProperty('--guide-card-left', `${Math.round(r.x)}px`);
    root.style.setProperty('--guide-card-right', `${Math.round(r.x + r.w)}px`);
    root.style.setProperty('--guide-card-bottom', `${Math.round(r.y + r.h)}px`);
  } else if (root.dataset.guideCard) delete root.dataset.guideCard;
};

export const SpotlightOverlay = () => {
  const view = useGuideView();
  useEffect(() => () => setFlag(null), []);
  if (!view) return null;
  return <GuideLayer view={view} />;
};

const GuideLayer = ({ view }: { view: GuideView }) => {
  const ringRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const extraRefs = useRef<Array<HTMLDivElement | null>>([]);
  const targetsKey = view.targets.join(',');
  const extraKey = view.extra.join(',');

  useEffect(() => {
    const ring = ringRef.current;
    const card = cardRef.current;
    const dim = dimRef.current;
    let raf = 0;
    let el: HTMLElement | null = null;
    let scrolled = false;
    let ringKey = '';
    let dirKey = '';
    let sxKey = NaN;
    let cardKey = '';
    let extraKeys: string[] = [];
    const ids = targetsKey ? targetsKey.split(',') : [];
    const extras = extraKey ? extraKey.split(',') : [];
    if (ring) ring.style.visibility = 'hidden';
    if (card) card.style.visibility = 'hidden';
    if (dim) dim.style.visibility = 'hidden';

    const loop = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const short = vh <= 520;
      // ---------------- cincin target ----------------
      if (ids.length && (!el || !el.isConnected || el.getBoundingClientRect().width === 0)) {
        el = findTarget(ids);
        scrolled = false;
      }
      let tr: Rect | null = el ? rectOf(el) : null;
      if (el && tr) {
        const body = el.closest('.modal-card__body');
        const br = rectOf(body);
        if (br) {
          // target di dalam isi modal yang bisa digulir → gulir sekali agar terlihat, lalu potong ke area isi
          if (!scrolled && (tr.y < br.y || tr.y + Math.min(tr.h, br.h) > br.y + br.h)) {
            scrolled = true;
            el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            tr = rectOf(el);
          }
          tr = tr ? clip(tr, br) : null;
        }
        if (tr) tr = clip(tr, { x: 2, y: 2, w: vw - 4, h: vh - 4 });
      }
      const big = !!tr && tr.w * tr.h > vw * vh * 0.22;
      if (ring) {
        const k = tr ? `${Math.round(tr.x)},${Math.round(tr.y)},${Math.round(tr.w)},${Math.round(tr.h)}` : 'none';
        if (k !== ringKey) {
          ringKey = k;
          if (!tr) ring.style.visibility = 'hidden';
          else {
            ring.style.visibility = 'visible';
            ring.style.transform = `translate3d(${Math.round(tr.x + tr.w / 2)}px,${Math.round(tr.y + tr.h / 2)}px,0)`;
            ring.style.setProperty('--tw', `${Math.round(tr.w)}px`);
            ring.style.setProperty('--th', `${Math.round(tr.h)}px`);
          }
          // peredup layar dengan "lubang" di target: elemen terpisah tanpa transform (bayangan raksasa
          // di dalam lapisan ter-komposit bisa tidak tergambar di sebagian GPU)
          if (dim) {
            if (!tr) dim.style.visibility = 'hidden';
            else {
              dim.style.visibility = 'visible';
              dim.style.left = `${Math.round(tr.x - 7)}px`;
              dim.style.top = `${Math.round(tr.y - 7)}px`;
              dim.style.width = `${Math.round(tr.w + 14)}px`;
              dim.style.height = `${Math.round(tr.h + 14)}px`;
            }
          }
        }
        // arah label: dekat tepi atas / di dalam modal → di bawah target; selain itu di atas
        const tip = tipRef.current;
        if (tr && tip) {
          const roomBelow = tr.y + tr.h + LABEL_H + 6 < vh;
          const roomAbove = tr.y > LABEL_H + 10;
          const dir = !roomAbove || (view.inModal && roomBelow) ? 'below' : 'above';
          if (dir !== dirKey) {
            dirKey = dir;
            ring.dataset.dir = dir;
          }
          const half = tip.offsetWidth / 2;
          const cx = tr.x + tr.w / 2;
          let sx = 0;
          if (cx - half < EDGE) sx = EDGE - (cx - half);
          else if (cx + half > vw - EDGE) sx = vw - EDGE - (cx + half);
          sx = Math.round(sx);
          if (sx !== sxKey) {
            sxKey = sx;
            ring.style.setProperty('--sx', `${sx}px`);
          }
          tip.style.display = big && !view.label ? 'none' : '';
        }
      }
      // ---------------- cincin tambahan ----------------
      extras.forEach((id, i) => {
        const node = extraRefs.current[i];
        if (!node) return;
        const r = rectOf(findTarget([id]));
        const k = r ? `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}` : 'none';
        if (k === extraKeys[i]) return;
        extraKeys[i] = k;
        if (!r) node.style.visibility = 'hidden';
        else {
          node.style.visibility = 'visible';
          node.style.transform = `translate3d(${Math.round(r.x + r.w / 2)}px,${Math.round(r.y + r.h / 2)}px,0)`;
          node.style.setProperty('--tw', `${Math.round(r.w)}px`);
          node.style.setProperty('--th', `${Math.round(r.h)}px`);
        }
      });
      // ---------------- kartu info: pilih sisi layar yang paling kosong ----------------
      if (card) {
        const cw = card.offsetWidth;
        const ch = card.offsetHeight;
        const tipR = tr && tipRef.current && tipRef.current.style.display !== 'none' ? rectOf(tipRef.current) : null;
        const key = `${vw}x${vh}|${cw}x${ch}|${ringKey}|${tipR ? `${Math.round(tipR.x)},${Math.round(tipR.y)}` : '-'}`;
        if (key !== cardKey) {
          cardKey = key;
          // v1.13 — zona aman HP landscape: kanan ≥ 72px (kolom kamera +/−/Fokus), kiri ≥ 64px (rel Surat/Tugas),
          // atas ≥ 52px (bar HUD). Batas dibaca dari elemen nyata + nilai minimum agar tidak pernah menindih tombol.
          const rail = view.inModal ? null : rectOf(document.querySelector('.side-rail'));
          const cam = view.inModal ? null : rectOf(document.querySelector('.cam-controls'));
          const bar = view.inModal ? null : rectOf(document.querySelector('.top-bar'));
          const safeL = view.inModal ? EDGE : Math.max(rail ? rail.x + rail.w + 8 : EDGE, short ? 64 : EDGE);
          const safeR = view.inModal ? EDGE : Math.max(cam ? vw - cam.x + 6 : EDGE, short ? 72 : EDGE);
          const safeT = view.inModal ? 6 : Math.max(bar ? bar.y + bar.h + 6 : 0, short ? 52 : 58);
          const obstacles: Array<{ r: Rect; w: number }> = [];
          if (tr) obstacles.push({ r: { x: tr.x - 12, y: tr.y - 12, w: tr.w + 24, h: tr.h + 24 }, w: 12 });
          if (tipR) obstacles.push({ r: tipR, w: 6 });
          for (const extra of extras) {
            const r = rectOf(findTarget([extra]));
            if (r) obstacles.push({ r, w: 8 });
          }
          if (view.inModal) {
            // di dalam modal: hindari menutupi tombol/tab lain (pemain tetap bisa memakai modal tanpa menutup kartu)
            const modal = el?.closest('.modal-card, .kc') ?? document.querySelector('.modal-card, .kc'); // v1.18: + Mode Etalase Kios
            if (modal) {
              const ctrls = modal.querySelectorAll('button, [role="tab"], input, select');
              const lim = Math.min(ctrls.length, 48);
              for (let i = 0; i < lim; i++) {
                const r = rectOf(ctrls[i]);
                if (r) obstacles.push({ r, w: 2 });
              }
            }
          } else {
            // panah 3D / karakter di tengah layar; tombol kamera, aksi & joystick tidak boleh tertutup kartu
            if (view.world) obstacles.push({ r: { x: vw / 2 - 90, y: vh / 2 - 120, w: 180, h: 200 }, w: 3 });
            if (cam) obstacles.push({ r: { x: cam.x - 4, y: cam.y - 4, w: cam.w + 8, h: cam.h + 8 }, w: 10 });
            const act = rectOf(document.querySelector('.action-cluster'));
            if (act) obstacles.push({ r: { x: act.x - 6, y: act.y - 6, w: act.w + 12, h: act.h + 12 }, w: 8 });
            const joy = rectOf(document.querySelector('[data-tutorial-target="joystick"]'));
            if (joy) obstacles.push({ r: joy, w: 4 });
            if (rail) obstacles.push({ r: rail, w: 6 });
            // v1.15: Mode Dekor — panel dekor & dialog Perluas Lahan tetap terlihat (kartu di atasnya)
            const dp = rectOf(document.querySelector('.decor-panel'));
            if (dp) obstacles.push({ r: dp, w: 3 });
            const ec = rectOf(document.querySelector('.expand-confirm'));
            if (ec) obstacles.push({ r: ec, w: 6 });
          }
          const slots: Array<{ x: number; y: number; slot: string }> = [];
          const right = vw - cw - safeR;
          const center = (vw - cw) / 2;
          if (view.banner) slots.push({ x: center, y: safeT, slot: 'top' });
          // kartu bebas (tanpa target HUD): hanya atas-kanan (jarak kanan 72px) atau atas-tengah; sisi lain cadangan
          const free = !tr && !view.inModal;
          if (free) {
            slots.push({ x: right, y: safeT, slot: 'top' });
            slots.push({ x: center, y: safeT, slot: 'top' });
          }
          const preferred = slots.length;
          slots.push({ x: safeL, y: safeT, slot: 'top' });
          slots.push({ x: right, y: safeT, slot: 'top' });
          slots.push({ x: center, y: vh - ch - EDGE, slot: 'bottom' });
          if (view.inModal) {
            slots.push({ x: EDGE, y: vh - ch - EDGE, slot: 'bottom' });
            slots.push({ x: vw - cw - EDGE, y: vh - ch - EDGE, slot: 'bottom' });
          }
          slots.push({ x: safeL, y: (vh - ch) / 2, slot: 'mid' });
          slots.push({ x: right, y: (vh - ch) / 2, slot: 'mid' });
          slots.push({ x: center, y: safeT, slot: 'top' });
          const minX = Math.min(safeL, Math.max(EDGE, vw - cw - safeR));
          const maxX = Math.max(minX, vw - cw - safeR);
          const minY = view.inModal ? EDGE : Math.min(safeT, Math.max(EDGE, vh - ch - EDGE));
          let best = slots[0];
          let bestScore = Infinity;
          slots.forEach((s, i) => {
            const x = Math.max(minX, Math.min(maxX, s.x));
            const y = Math.max(minY, Math.min(vh - ch - EDGE, s.y));
            const r = { x, y, w: cw, h: ch };
            let score = i * 40 + (free && i >= preferred ? 40000 : 0);
            for (const o of obstacles) score += overlap(r, o.r) * o.w;
            if (score < bestScore) {
              bestScore = score;
              best = { x, y, slot: s.slot };
            }
          });
          card.style.transform = `translate3d(${Math.round(best.x)}px,${Math.round(best.y)}px,0)`;
          card.style.visibility = 'visible';
          card.dataset.slot = best.slot;
          const side = best.x + cw / 2 < vw * 0.4 ? 'tl' : best.x + cw / 2 > vw * 0.6 ? 'tr' : 'tc';
          setFlag(best.slot === 'top' && best.y < 140 ? side : null, { x: best.x, y: best.y, w: cw, h: ch });
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      setFlag(null);
    };
  }, [view.key, targetsKey, extraKey, view.inModal, view.banner, view.world, view.label]);

  const showSkip = view.showSkip || !view.primary || view.primary.kind !== 'finish';
  return (
    <div className="guide-layer" aria-live="polite" data-guide-active={view.guideId}>
      {view.dim && view.targets.length > 0 && <div ref={dimRef} className="guide-dim" aria-hidden="true" />}
      {view.targets.length > 0 && (
        <div ref={ringRef} className="guide-ring" data-dir="above" aria-hidden="true">
          <span className="guide-ring__halo" />
          <span ref={tipRef} className="guide-ring__tip">
            {view.label && <span className="guide-ring__label">{view.label}</span>}
            <ArrowBigDown className="guide-ring__arrow" size={32} strokeWidth={2.4} />
          </span>
        </div>
      )}
      {view.extra.map((id, i) => (
        <div
          key={id}
          ref={(n) => {
            extraRefs.current[i] = n;
          }}
          className="guide-ring guide-ring--extra"
          style={{ visibility: 'hidden' }}
          aria-hidden="true"
        >
          <span className="guide-ring__halo" />
        </div>
      ))}
      {view.card && (
        <div
          ref={cardRef}
          className={`guide-card ${view.banner ? 'guide-card--banner' : ''} ${view.inModal ? 'guide-card--compact' : ''}`}
          role="dialog"
          aria-label={view.title}
          data-guide-card={view.guideId}
          style={{ visibility: 'hidden' }}
        >
          <div className="guide-card__head">
            <span className="guide-card__emoji" aria-hidden="true">
              {view.emoji}
            </span>
            <b className="guide-card__title">{view.title}</b>
            {view.tutorial && view.stepNo > 0 && view.stepCount > 1 && (
              <span className="guide-card__step">
                {view.stepNo}/{view.stepCount}
              </span>
            )}
          </div>
          <p className="guide-card__text">{view.text}</p>
          <div className="guide-card__actions">
            {showSkip && (
              <button type="button" className="guide-card__btn guide-card__btn--skip" onClick={skipActiveGuide} data-guide-skip>
                Lewati
              </button>
            )}
            {view.primary && (
              <button type="button" className="guide-card__btn guide-card__btn--primary" onClick={guidePrimary} data-guide-primary>
                {view.primary.text}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
