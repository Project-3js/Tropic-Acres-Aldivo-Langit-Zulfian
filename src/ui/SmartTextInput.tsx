import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useMobileKeyboard } from './useMobileKeyboard';

// ============================================================================
// SmartTextInput — kolom ketik yang aman dari keyboard HP landscape.
//
// Desktop / tablet: <input>/<textarea> biasa.
// HP (pointer: coarse, layar ≤ 520 px): kolom di modal menjadi "tombol" (readOnly). Begitu disentuh,
// fokus dipindah SINKRON (masih di dalam gestur sentuh → keyboard pasti muncul) ke
// FLOATING INPUT BAR 1 baris yang menempel di paling atas layar: label kolom, kotak ketik,
// penghitung karakter, dan tombol hijau "Selesai / OK". Nilai tersinkron real-time dengan
// state modal di bawahnya (satu sumber nilai: prop `value`). Enter = konfirmasi + tutup keyboard.
// Bar selalu terpasang (tersembunyi) selama mode HP agar bisa difokus seketika.
// ============================================================================
export interface SmartTextInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Enter / tombol OK. Bar mengambang selalu menutup keyboard sesudahnya. */
  onSubmit?: () => void;
  /** false = Enter/OK di bar mengambang hanya menutup keyboard (tanpa onSubmit) */
  submitFromBar?: boolean;
  /** label singkat nama kolom (tampil di bar mengambang), mis. "Nama Kebun" */
  label: string;
  maxLength?: number;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
  ariaLabel?: string;
  okLabel?: string;
  /** penanda untuk uji otomatis / tutorial */
  target?: string;
}

export const SmartTextInput = ({
  id,
  value,
  onChange,
  onSubmit,
  submitFromBar = true,
  label,
  maxLength,
  placeholder,
  multiline = false,
  className = '',
  ariaLabel,
  okLabel = 'Selesai / OK',
  target,
}: SmartTextInputProps) => {
  const kb = useMobileKeyboard();
  const compact = kb.compact;
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const sawKeyboard = useRef(false);
  const barRef = useRef<HTMLInputElement>(null);
  const autoId = useId();
  const barId = `${id ?? autoId}-bar`;

  const openBar = () => {
    const el = barRef.current;
    if (!compact || !el) return;
    // fokus sinkron di dalam gestur sentuh → keyboard virtual muncul untuk kotak di bar
    el.focus({ preventScroll: true });
    try {
      const n = el.value.length;
      el.setSelectionRange(n, n);
    } catch {
      // beberapa tipe input tidak mendukung seleksi — abaikan
    }
    if (!openRef.current) {
      openRef.current = true;
      sawKeyboard.current = false;
      setOpen(true);
    }
  };

  const closeBar = (submit: boolean) => {
    if (!openRef.current) return;
    openRef.current = false;
    setOpen(false);
    barRef.current?.blur();
    if (submit && submitFromBar) onSubmit?.();
  };

  // Android: tombol "kembali" menyembunyikan keyboard TANPA blur → tutup bar saat keyboard hilang
  useEffect(() => {
    if (!open) return;
    if (kb.keyboardOpen) sawKeyboard.current = true;
    else if (sawKeyboard.current) closeBar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kb.keyboardOpen, open]);

  // keluar dari mode HP (rotasi ke layar besar) → pastikan bar tertutup
  useEffect(() => {
    if (!compact && openRef.current) {
      openRef.current = false;
      setOpen(false);
    }
  }, [compact]);

  const onInlineKey = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && onSubmit && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  const common = {
    id,
    value,
    maxLength,
    placeholder,
    'aria-label': ariaLabel ?? label,
    'data-smart-input': target ?? id ?? label,
    className: `${className} ${compact ? 'smart-input--compact' : ''}`,
    readOnly: compact,
    // mode HP: kolom di modal hanya pemicu — keyboard dibuka untuk bar mengambang
    inputMode: compact ? ('none' as const) : undefined,
    onFocus: compact ? openBar : undefined,
    onClick: compact ? openBar : undefined,
    onChange: compact ? undefined : (e: { target: { value: string } }) => onChange(e.target.value),
    onKeyDown: compact ? undefined : onInlineKey,
  };

  return (
    <>
      {multiline ? <textarea {...common} /> : <input {...common} autoComplete="off" />}
      {compact &&
        createPortal(
          <div className={`kb-bar-layer ${open ? 'kb-bar-layer--open' : ''}`} aria-hidden={!open} data-kb-bar={target ?? id ?? label}>
            <div
              className="kb-bar-backdrop"
              onPointerDown={(e) => {
                e.preventDefault();
                closeBar(false);
              }}
            />
            <div className="kb-bar" role="dialog" aria-label={`Ketik ${label}`} style={{ top: 6 + kb.offsetTop }}>
              <label className="kb-bar__label" htmlFor={barId}>
                {label}
              </label>
              <input
                ref={barRef}
                id={barId}
                className="kb-bar__input"
                value={value}
                maxLength={maxLength}
                placeholder={placeholder}
                tabIndex={open ? 0 : -1}
                enterKeyHint="done"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize={multiline ? 'off' : 'sentences'}
                spellCheck={false}
                onChange={(e) => onChange(e.target.value)}
                onFocus={() => {
                  if (!openRef.current && compact) {
                    openRef.current = true;
                    setOpen(true);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    closeBar(true);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    closeBar(false);
                  }
                }}
                onBlur={() => {
                  // ketuk di luar / keyboard disembunyikan → tutup bar (nilai tetap tersimpan)
                  window.setTimeout(() => {
                    if (openRef.current && document.activeElement !== barRef.current) {
                      openRef.current = false;
                      setOpen(false);
                    }
                  }, 80);
                }}
              />
              {maxLength !== undefined && (
                <span className={`kb-bar__count ${value.length >= maxLength ? 'kb-bar__count--max' : ''}`}>
                  {value.length}/{maxLength}
                </span>
              )}
              <button
                type="button"
                className="kb-bar__ok"
                tabIndex={open ? 0 : -1}
                // jangan biarkan input kehilangan fokus sebelum klik tercatat
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => closeBar(true)}
              >
                <Check size={17} strokeWidth={3.2} /> {okLabel}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
