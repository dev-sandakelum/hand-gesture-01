'use client';

import { useState, useEffect, useCallback } from 'react';

interface ControlsProps {
  onCycleColor: () => void;
  onCycleShape: () => void;
  onReset: () => void;
  camBg: boolean;
  onToggleCamBg: () => void;
}

/** Fullscreen helpers that also cover Safari / iOS WebKit. */
function isFullscreen(): boolean {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(document.fullscreenElement ?? doc.webkitFullscreenElement);
}

export default function Controls({ onCycleColor, onCycleShape, onReset, camBg, onToggleCamBg }: ControlsProps) {
  const [isFs, setIsFs] = useState(false);

  // Keep button state in sync with the actual fullscreen state (e.g. Esc)
  useEffect(() => {
    const handler = () => setIsFs(isFullscreen());
    document.addEventListener('fullscreenchange', handler);
    document.addEventListener('webkitfullscreenchange', handler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      document.removeEventListener('webkitfullscreenchange', handler);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!isFullscreen()) {
      const req = root.requestFullscreen
        ? root.requestFullscreen()
        : root.webkitRequestFullscreen?.();
      Promise.resolve(req).catch(console.error);
    } else {
      const exit = document.fullscreenElement
        ? document.exitFullscreen()
        : doc.webkitExitFullscreen?.();
      Promise.resolve(exit).catch(console.error);
    }
  }, []);

  const btnBase =
    'rounded-lg border px-[14px] py-2 text-[13px] cursor-pointer transition-colors select-none';
  const btnNormal =
    'border-[#456] bg-[rgba(20,20,30,0.7)] text-[#cff] hover:bg-[rgba(40,40,60,0.9)]';
  const btnActive = 'border-[#7cf7ff] bg-[rgba(30,60,80,0.85)] text-[#7cf7ff]';

  return (
    <div
      className="fixed bottom-4 left-4 z-20 flex max-w-[calc(100vw-2rem)] flex-wrap gap-2"
      role="toolbar"
      aria-label="Particle controls"
    >
      <button onClick={onCycleColor} className={`${btnBase} ${btnNormal}`} aria-label="Cycle colour palette">
        🎨 Color
      </button>

      <button onClick={onCycleShape} className={`${btnBase} ${btnNormal}`} aria-label="Cycle particle shape">
        🌀 Shape
      </button>

      <button onClick={onReset} className={`${btnBase} ${btnNormal}`} aria-label="Reset particle system">
        🔄 Reset
      </button>

      <button
        onClick={onToggleCamBg}
        className={`${btnBase} ${camBg ? btnActive : btnNormal}`}
        aria-label={camBg ? 'Disable camera background' : 'Enable camera background'}
        aria-pressed={camBg}
      >
        {camBg ? '📷 BG: On' : '📷 BG: Off'}
      </button>

      <button
        onClick={toggleFullscreen}
        className={`${btnBase} ${isFs ? btnActive : btnNormal}`}
        aria-label={isFs ? 'Exit fullscreen' : 'Enter fullscreen'}
        aria-pressed={isFs}
      >
        {isFs ? '⛶ Exit' : '⛶ Full'}
      </button>
    </div>
  );
}
