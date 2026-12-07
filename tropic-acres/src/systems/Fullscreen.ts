type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape') => Promise<void>;
};

export const isMobileDevice = (): boolean =>
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent));

export const getFullscreenElement = (): Element | null => {
  const fullscreenDocument = document as FullscreenDocument;
  return document.fullscreenElement ?? fullscreenDocument.webkitFullscreenElement ?? null;
};

export const enterFullscreen = async (): Promise<void> => {
  const element = document.documentElement as FullscreenElement;
  try {
    if (element.requestFullscreen) await element.requestFullscreen();
    else await element.webkitRequestFullscreen?.();
  } catch {
    // Fullscreen may be unavailable or rejected by the browser.
  }

  try {
    await (screen.orientation as LockableScreenOrientation | undefined)?.lock?.('landscape');
  } catch {
    // Orientation locking is optional and may require fullscreen support.
  }
};

export const exitFullscreen = async (): Promise<void> => {
  const fullscreenDocument = document as FullscreenDocument;
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else await fullscreenDocument.webkitExitFullscreen?.();
  } catch {
    // Fullscreen may be exited by the browser or unavailable on this platform.
  }
};
