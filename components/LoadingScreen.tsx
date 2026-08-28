'use client';

interface LoadingScreenProps {
  cameraStatus: 'initializing' | 'active' | 'denied';
  onDismiss: () => void;
}

export default function LoadingScreen({ cameraStatus, onDismiss }: LoadingScreenProps) {
  if (cameraStatus === 'active') return null;

  if (cameraStatus === 'denied') {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black">
        <div className="max-w-[420px] p-5 text-center">
          <h2 className="text-[#f66] text-xl font-bold mb-3">Camera access needed</h2>
          <p className="text-white text-sm mb-5">
            Please allow camera access and reload to control particles with your hand.
            You can still explore the system using mouse drag.
          </p>
          <button
            onClick={onDismiss}
            className="rounded-lg border-none bg-[#7cf7ff] px-[18px] py-2.5 font-bold cursor-pointer text-black"
            aria-label="Continue without camera"
          >
            Continue without camera
          </button>
        </div>
      </div>
    );
  }

  // initializing
  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-black text-[#7cf7ff] text-[18px]"
      aria-live="polite"
      role="status"
    >
      {/* Spinner */}
      <div
        className="h-10 w-10 rounded-full border-4 border-[#234] border-t-[#7cf7ff] animate-spin"
        aria-hidden="true"
      />
      <div>Loading hand tracking &amp; particle engine…</div>
    </div>
  );
}
