import type { HUDState } from '@/hooks/useMediaPipeHands';
import { MAX_PARTICLES } from '@/hooks/useParticleSystem';

interface HUDProps {
  cameraStatus: HUDState['cameraStatus'];
  handCount: number;
  gestureLabel: string;
}

export default function HUD({ cameraStatus, handCount, gestureLabel }: HUDProps) {
  const statusText =
    cameraStatus === 'active'
      ? 'Active'
      : cameraStatus === 'denied'
      ? 'Camera denied / unavailable'
      : 'Initializing…';

  const statusColor =
    cameraStatus === 'active' ? 'text-green-400' : 'text-red-400';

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
        <span>{MAX_PARTICLES.toLocaleString()}</span>
      </div>
    </div>
  );
}
