import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { SoundEngine } from '../systems/SoundEngine';

type Variant = 'primary' | 'cream' | 'green' | 'danger' | 'sky';

const VARIANT_CLASS: Record<Variant, string> = {
  primary: 'btn-wood btn-primary',
  cream: 'btn-wood',
  green: 'btn-wood btn-green',
  danger: 'btn-wood btn-danger',
  sky: 'btn-wood btn-sky',
};

export const WoodButton = ({
  children,
  onClick,
  variant = 'cream',
  disabled = false,
  className = '',
  title,
  pulse = false,
  dataTarget,
  guideId,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: Variant;
  disabled?: boolean;
  className?: string;
  title?: string;
  pulse?: boolean;
  dataTarget?: string;
  /** v1.11 — target SpotlightOverlay */
  guideId?: string;
}) => (
  <motion.button
    type="button"
    data-tutorial-target={dataTarget}
    data-guide-id={guideId}
    title={title}
    aria-label={title}
    disabled={disabled}
    whileTap={disabled ? undefined : { scale: 0.92, y: 2 }}
    whileHover={disabled ? undefined : { scale: 1.03 }}
    transition={{ type: 'spring', stiffness: 520, damping: 18 }}
    className={`${VARIANT_CLASS[variant]} ${pulse ? 'tutorial-pulse' : ''} ${className}`}
    onClick={() => {
      SoundEngine.unlock();
      if (!disabled) onClick?.();
    }}
  >
    {children}
  </motion.button>
);

export const ModalShell = ({
  open,
  onClose,
  title,
  children,
  width = 'max-w-lg',
  z = 60,
  closeTarget,
  footer,
  tabs,
  titleExtra,
  cardClass = '',
}: {
  open: boolean;
  onClose?: () => void;
  title: string;
  children: ReactNode;
  width?: string;
  z?: number;
  closeTarget?: string;
  /** tombol aksi utama — dipaku di bawah (tidak pernah ikut tergulir/terpotong) */
  footer?: ReactNode;
  /** v1.13 — bar tab dipaku di bawah judul (shrink-0): hanya isi yang tergulir */
  tabs?: ReactNode;
  /** v1.13 — keterangan ringkas di baris judul (hanya tampil di HP landscape ≤ 520px) */
  titleExtra?: ReactNode;
  /** v1.13 — kelas tambahan kartu (tata letak ringkas per modal) */
  cardClass?: string;
}) => (
  <AnimatePresence>
    {open && (
      <motion.div
        key="modal"
        className="modal-wrap fixed inset-0 flex items-center justify-center safe-pad p-3"
        style={{ zIndex: z }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
      >
        <div className="absolute inset-0 bg-[#2b1a0c]/50" onClick={onClose} />
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`panel-cream modal-card relative w-full ${width} ${cardClass}`}
          initial={{ scale: 0.88, y: 24 }}
          animate={{ scale: 1, y: 0 }}
          exit={{ scale: 0.92, y: 12 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        >
          <header className="modal-card__head">
            <h2 className="modal-card__title font-display text-2xl leading-none text-wood">
              {title}
              {titleExtra && <span className="modal-card__title-extra"> · {titleExtra}</span>}
            </h2>
            {onClose && (
              <motion.button whileTap={{ scale: 0.88 }} className="icon-btn" onClick={onClose} aria-label="Tutup" type="button" data-tutorial-target={closeTarget}>
                <X size={20} strokeWidth={3} />
              </motion.button>
            )}
          </header>
          {tabs && <div className="modal-card__tabs">{tabs}</div>}
          <div className="modal-card__body">{children}</div>
          {footer && <footer className="modal-card__foot">{footer}</footer>}
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);
