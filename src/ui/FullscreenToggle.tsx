import { Maximize, Minimize } from 'lucide-react';
import { useEffect, useState } from 'react';
import { enterFullscreen, exitFullscreen, getFullscreenElement } from '../systems/Fullscreen';

export const FullscreenToggle = ({ className = '' }: { className?: string }) => {
  const [fullscreen, setFullscreen] = useState(() => getFullscreenElement() !== null);

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(getFullscreenElement() !== null);
    document.addEventListener('fullscreenchange', updateFullscreen);
    document.addEventListener('webkitfullscreenchange', updateFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', updateFullscreen);
      document.removeEventListener('webkitfullscreenchange', updateFullscreen);
    };
  }, []);

  const label = fullscreen ? 'Keluar dari layar penuh' : 'Masuk ke layar penuh';
  return (
    <button
      type="button"
      className={`round-btn fullscreen-toggle ${className}`}
      onClick={() => (fullscreen ? void exitFullscreen() : void enterFullscreen())}
      title={label}
      aria-label={label}
      data-tutorial-target="fullscreen-btn"
    >
      {fullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
    </button>
  );
};
