import { Activity, Gamepad2, Hand, Music, Volume2, VolumeX, Zap } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { SoundEngine } from '../systems/SoundEngine';
import type { ControlMode, GraphicsQuality } from '../types/game';
import { ModalShell } from './ModalShell';

const Segmented = <T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
}) => (
  <div className="segmented" role="radiogroup">
    {options.map((o) => (
      <button
        key={o.id}
        type="button"
        role="radio"
        aria-checked={value === o.id}
        className={value === o.id ? 'segmented__item segmented__item--on' : 'segmented__item'}
        onClick={() => {
          SoundEngine.unlock();
          SoundEngine.play('click');
          onChange(o.id);
        }}
      >
        {o.label}
      </button>
    ))}
  </div>
);

export const SettingsModal = () => {
  const open = useGameStore((s) => s.modals.settings);
  const settings = useGameStore((s) => s.settings);
  const update = useGameStore((s) => s.updateSettings);
  const close = useGameStore((s) => s.closeModal);

  return (
    <ModalShell open={open} onClose={() => close('settings')} title="Pengaturan" z={90}>
      <div className="space-y-4">
        <label className="setting-row">
          <span className="setting-row__label">
            <Music size={18} /> Musik
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.bgmVolume * 100)}
            onChange={(e) => update({ bgmVolume: Number(e.target.value) / 100 })}
            className="wood-range"
            aria-label="Volume musik"
          />
          <span className="setting-row__value">{Math.round(settings.bgmVolume * 100)}%</span>
        </label>
        <label className="setting-row">
          <span className="setting-row__label">
            <Volume2 size={18} /> Efek suara
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.sfxVolume * 100)}
            onChange={(e) => update({ sfxVolume: Number(e.target.value) / 100 })}
            onPointerUp={() => SoundEngine.play('coin')}
            className="wood-range"
            aria-label="Volume efek suara"
          />
          <span className="setting-row__value">{Math.round(settings.sfxVolume * 100)}%</span>
        </label>
        <button
          type="button"
          className={`toggle-row ${settings.muted ? 'toggle-row--on' : ''}`}
          onClick={() => {
            SoundEngine.unlock();
            update({ muted: !settings.muted });
          }}
        >
          {settings.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          <span>{settings.muted ? 'Semua suara dibisukan' : 'Bisukan semua suara'}</span>
          <span className="toggle-row__switch" aria-hidden="true" />
        </button>

        <div>
          <p className="setting-title">
            <Zap size={16} /> Kualitas grafis
          </p>
          <Segmented<GraphicsQuality>
            value={settings.quality}
            onChange={(v) => update({ quality: v })}
            options={[
              { id: 'low', label: 'Rendah' },
              { id: 'medium', label: 'Sedang' },
              { id: 'high', label: 'Tinggi' },
            ]}
          />
          <p className="setting-hint">Rendah menghemat baterai di ponsel; Tinggi untuk layar tajam.</p>
        </div>

        <button
          type="button"
          className={`toggle-row ${settings.showPerf ? 'toggle-row--on' : ''}`}
          onClick={() => {
            SoundEngine.unlock();
            update({ showPerf: !settings.showPerf });
          }}
        >
          <Activity size={18} />
          <span>Tampilkan FPS & Draw Calls</span>
          <span className="toggle-row__switch" aria-hidden="true" />
        </button>

        <div>
          <p className="setting-title">
            <Gamepad2 size={16} /> Kontrol
          </p>
          <Segmented<ControlMode>
            value={settings.controlMode}
            onChange={(v) => update({ controlMode: v })}
            options={[
              { id: 'both', label: 'Joystick + Ketuk' },
              { id: 'joystick', label: 'Joystick saja' },
              { id: 'tap', label: 'Ketuk saja' },
            ]}
          />
          <p className="setting-hint">
            <Hand size={13} className="inline -mt-0.5" /> Di komputer: WASD untuk jalan, Spasi untuk aksi, klik-tahan-geser untuk melihat peta, C untuk fokus ke karakter.
          </p>
        </div>
      </div>
    </ModalShell>
  );
};
