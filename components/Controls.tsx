interface ControlsProps {
  onCycleColor: () => void;
  onCycleShape: () => void;
  onReset: () => void;
}

export default function Controls({ onCycleColor, onCycleShape, onReset }: ControlsProps) {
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
    </div>
  );
}
