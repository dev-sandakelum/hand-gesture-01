import { useState, useEffect } from 'react';

interface ControlsProps {
  onCycleColor: () => void;
  onCycleShape: () => void;
  onReset: () => void;
  camBg: boolean;
  onToggleCamBg: () => void;
}

export default function Controls({ onCycleColor, onCycleShape, onReset, camBg, onToggleCamBg }: ControlsProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Keep button state in sync with actual fullscreen state (e.g. user pressing Esc)
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(console.error);
    } else {
      document.exitFullscreen().catch(console.error);
    }
  };

  return (
    <div className="fixed bottom-4 left-4 z-20 flex gap-2" role="toolbar" aria-label="Particle controls">
      <button
        onClick={onCycleColor}
        className="rounded-lg border border-[#456] bg-[rgba(20,20,30,0.7)] px-[14px] py-2 text-[13px] text-[#cff] cursor-pointer hover:bg-[rgba(40,40,60,0.9)] transition-colors"
        aria-label="Cycle colour palette"
      >
        🎨 Cycle Color
      </button>

      <button
        onClick={onCycleShape}
        className="rounded-lg border border-[#456] bg-[rgba(20,20,30,0.7)] px-[14px] py-2 text-[13px] text-[#cff] cursor-pointer hover:bg-[rgba(40,40,60,0.9)] transition-colors"
        aria-label="Cycle particle shape"
      >
        🌀 Cycle Shape
      </button>

      <button
        onClick={onReset}
        className="rounded-lg border border-[#456] bg-[rgba(20,20,30,0.7)] px-[14px] py-2 text-[13px] text-[#cff] cursor-pointer hover:bg-[rgba(40,40,60,0.9)] transition-colors"
        aria-label="Reset particle system"
      >
        🔄 Reset
      </button>

      <button
        onClick={onToggleCamBg}
        className={[
          'rounded-lg border px-[14px] py-2 text-[13px] cursor-pointer transition-colors',
          camBg
            ? 'border-[#7cf7ff] bg-[rgba(30,60,80,0.85)] text-[#7cf7ff]'
            : 'border-[#456] bg-[rgba(20,20,30,0.7)] text-[#cff] hover:bg-[rgba(40,40,60,0.9)]',
        ].join(' ')}
        aria-label={camBg ? 'Disable camera background' : 'Enable camera background'}
        aria-pressed={camBg}
      >
        {camBg ? '📷 Cam BG: On' : '📷 Cam BG: Off'}
      </button>

      <button
        onClick={toggleFullscreen}
        className={[
          'rounded-lg border px-[14px] py-2 text-[13px] cursor-pointer transition-colors',
          isFullscreen
            ? 'border-[#7cf7ff] bg-[rgba(30,60,80,0.85)] text-[#7cf7ff]'
            : 'border-[#456] bg-[rgba(20,20,30,0.7)] text-[#cff] hover:bg-[rgba(40,40,60,0.9)]',
        ].join(' ')}
        aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        aria-pressed={isFullscreen}
      >
        {isFullscreen ? '⛶ Exit Full' : '⛶ Fullscreen'}
      </button>
    </div>
  );
}
