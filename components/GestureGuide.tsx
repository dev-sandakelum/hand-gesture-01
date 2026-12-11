'use client';

interface GestureGuideProps {
  onClose: () => void;
}

interface GuideRow {
  glyph: string;
  name: string;
  action: string;
}

const CONTINUOUS: GuideRow[] = [
  { glyph: '✊', name: 'Fist', action: 'Attract — pull the particle cloud in' },
  { glyph: '✋', name: 'Open palm', action: 'Repel — push particles away' },
  { glyph: '🖐', name: 'Four fingers', action: 'Repel — push particles away' },
  { glyph: '👍', name: 'Thumbs up', action: 'Attract — pull the particle cloud in' },
  { glyph: '☝️', name: 'Point', action: 'Vortex — 3D tornado at your fingertip' },
  { glyph: '👌', name: 'OK', action: 'Gravity well — particles orbit and fall in' },
  { glyph: '🖖', name: 'Three fingers', action: 'Wave — travelling ripple through the cloud' },
  { glyph: '🤏', name: 'Pinch', action: 'Burst on close, then condense into a tight ball' },
  { glyph: '🙌', name: 'Two hands', action: 'Stretch the cloud between your palms' },
];

const ONE_SHOT: GuideRow[] = [
  { glyph: '✌️', name: 'Peace', action: 'Cycle particle shape (9 shapes)' },
  { glyph: '🤘', name: 'Rock', action: 'Cycle colour palette (8 palettes)' },
  { glyph: '🤙', name: 'Shaka', action: 'Grow particles ×1.25' },
  { glyph: '🔫', name: 'L shape', action: 'Shrink particles ×0.8' },
  { glyph: '👎', name: 'Thumbs down', action: 'Reset the whole scene' },
];

const MOTION: GuideRow[] = [
  { glyph: '↔️', name: 'Swipe left / right', action: 'Cycle palette / cycle shape' },
  { glyph: '↕️', name: 'Swipe up / down', action: 'Zoom camera in / out' },
  { glyph: '✊', name: 'Slam (open → fist)', action: 'Shockwave blast from your hand' },
  { glyph: '🌀', name: 'Neutral / other', action: 'Swirl around your hand' },
];

const INPUT: GuideRow[] = [
  { glyph: '🖱️', name: 'Drag', action: 'Rotate the particle cloud' },
  { glyph: '🖲️', name: 'Wheel / pinch', action: 'Zoom camera in / out' },
  { glyph: '⌨️', name: 'C / S / R', action: 'Cycle color · shape · reset' },
  { glyph: '⌨️', name: 'B / F / G', action: 'Camera background · fullscreen · this guide' },
  { glyph: '⌨️', name: '+ / −', action: 'Zoom camera in / out' },
];

function GuideTable({ title, rows }: { title: string; rows: GuideRow[] }) {
  return (
    <section className="mb-4">
      <h3 className="mb-2 text-[12px] font-bold uppercase tracking-wider text-[#7cf7ff]">
        {title}
      </h3>
      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={`${row.name}-${row.action}`} className="flex items-baseline gap-2 text-[13px]">
            <span aria-hidden="true" className="w-6 shrink-0 text-center text-[15px]">{row.glyph}</span>
            <span className="min-w-[6.5rem] shrink-0 font-semibold text-[#cff]">{row.name}</span>
            <span className="text-[#9ab]">{row.action}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function GestureGuide({ onClose }: GestureGuideProps) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-4 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Gesture guide"
      onClick={onClose}
    >
      <div
        className="max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#345] bg-[rgba(12,14,22,0.96)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-white">📖 Gesture Guide</h2>
          <button
            onClick={onClose}
            className="rounded-lg border border-[#456] bg-[rgba(20,20,30,0.7)] px-3 py-1 text-[13px] cursor-pointer text-[#cff] hover:bg-[rgba(40,40,60,0.9)]"
            aria-label="Close gesture guide"
          >
            ✕ Close
          </button>
        </div>

        <GuideTable title="Continuous modes" rows={CONTINUOUS} />
        <GuideTable title="One-shot actions" rows={ONE_SHOT} />
        <GuideTable title="Motion" rows={MOTION} />
        <GuideTable title="Mouse · touch · keyboard" rows={INPUT} />

        <p className="mt-2 text-[12px] leading-relaxed text-[#789]">
          Tip: keep your hand ~30–60&nbsp;cm from the camera in good lighting.
          Gestures are stabilised over several frames — hold each pose briefly
          for the most reliable recognition.
        </p>
      </div>
    </div>
  );
}
