import type { CameraStatus } from '@/hooks/useMediaPipeHands';
import type { EngineStats } from '@/hooks/useParticleSystem';

interface HUDProps {
  cameraStatus: CameraStatus;
  handCount: number;
  gestureLabel: string;
  stats: EngineStats;
}

function fpsColor(fps: number): string {
  if (fps >= 50) return 'text-green-400';
  if (fps >= 30) return 'text-yellow-400';
  return 'text-red-400';
}

export default function HUD({ cameraStatus, handCount, gestureLabel, stats }: HUDProps) {
  const statusText =
    cameraStatus === 'active'
      ? 'Active'
      : cameraStatus === 'denied'
      ? 'Camera denied / unavailable'
      : cameraStatus === 'error'
      ? 'Tracking failed'
      : 'Initializing…';

  const statusColor =
    cameraStatus === 'active'
      ? 'text-green-400'
      : cameraStatus === 'initializing'
      ? 'text-yellow-400'
      : 'text-red-400';

  return (
    <div
      className="fixed top-4 left-4 z-20 rounded-[10px] bg-black/45 px-[18px] py-[14px] text-[13px] leading-relaxed text-white backdrop-blur-sm max-w-xs"
      role="status"
      aria-live="polite"
      aria-label="Gesture particle system status"
    >
      <h1 className="text-[16px] font-semibold text-[#7cf7ff] mb-2">
        ✨ Gesture Particle System
      </h1>

      <div className="flex justify-between gap-3">
        <span className="text-[#9aa]">Camera</span>
        <span className={statusColor}>{statusText}</span>
      </div>

      <div className="flex justify-between gap-3">
        <span className="text-[#9aa]">Hands detected</span>
        <span>{handCount}</span>
      </div>

      <div className="flex justify-between gap-3">
        <span className="text-[#9aa]">Gesture</span>
        <span>{gestureLabel}</span>
      </div>

      <div className="flex justify-between gap-3">
        <span className="text-[#9aa]">Particles</span>
        <span>{stats.particles.toLocaleString()}</span>
      </div>

      <div className="flex justify-between gap-3">
        <span className="text-[#9aa]">FPS</span>
        <span className={fpsColor(stats.fps)}>{stats.fps}</span>
      </div>

      <div className="flex justify-between gap-3">
        <span className="text-[#9aa]">Shape</span>
        <span>{stats.shape}</span>
      </div>

      <div className="flex justify-between gap-3">
        <span className="text-[#9aa]">Palette</span>
        <span>{stats.palette}</span>
      </div>
    </div>
  );
}
