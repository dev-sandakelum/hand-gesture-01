'use client';

import type { CameraStatus } from '@/hooks/useMediaPipeHands';

interface LoadingScreenProps {
  cameraStatus: CameraStatus;
  onDismiss: () => void;
  onRetry: () => void;
}

export default function LoadingScreen({ cameraStatus, onDismiss, onRetry }: LoadingScreenProps) {
  if (cameraStatus === 'active') return null;

  if (cameraStatus === 'denied' || cameraStatus === 'error') {
    const denied = cameraStatus === 'denied';
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black p-4">
        <div className="max-w-[440px] p-5 text-center">
          <h2 className={denied ? 'text-[#f66] text-xl font-bold mb-3' : 'text-[#fc6] text-xl font-bold mb-3'}>
            {denied ? 'Camera access needed' : 'Hand tracking failed to start'}
          </h2>
          <p className="text-white text-sm mb-5">
            {denied
              ? 'Please allow camera access and retry. You can also continue without a camera and explore the system with mouse / touch.'
              : 'The tracking library or its model files could not be loaded (check your network / ad-blocker and retry). You can still explore the system with mouse / touch.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              onClick={onRetry}
              className="rounded-lg border-none bg-[#7cf7ff] px-[18px] py-2.5 font-bold cursor-pointer text-black"
              aria-label="Retry starting the camera"
            >
              🔄 Retry
            </button>
            <button
              onClick={onDismiss}
              className="rounded-lg border border-[#567] bg-transparent px-[18px] py-2.5 font-semibold cursor-pointer text-[#cff]"
              aria-label="Continue without camera"
            >
              Continue without camera
            </button>
          </div>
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
      <div className="text-[12px] text-[#789]">Camera permission may be requested</div>
    </div>
  );
}
