'use client';

import { useRef, useState, useCallback } from 'react';import Script from 'next/script';
import HUD from './HUD';
import Controls from './Controls';
import LoadingScreen from './LoadingScreen';
import { useParticleSystem } from '@/hooks/useParticleSystem';
import { useMediaPipeHands } from '@/hooks/useMediaPipeHands';
import type { GestureInput } from '@/hooks/useParticleSystem';
import type { HUDState } from '@/hooks/useMediaPipeHands';

export default function GestureParticles() {
  // DOM refs
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);

  // Gesture data written by MediaPipe, read by the animation loop — no re-renders needed
  const gestureRef = useRef<GestureInput>({
    handsPresent: 0,
    handX: 0,
    handY: 0,
    smoothX: 0,
    smoothY: 0,
    mode: 'idle',
  });

  // React state only for things that drive UI
  const [hud, setHud] = useState<HUDState>({
    cameraStatus: 'initializing',
    handCount: 0,
    gestureLabel: 'None',
  });
  const [loadingDismissed, setLoadingDismissed] = useState(false);

  const updateHUD = useCallback((partial: Partial<HUDState>) => {
    setHud((prev) => ({ ...prev, ...partial }));
  }, []);

  // Three.js particle system — animation loop reads gestureRef each frame
  const { triggerBurst, cycleColor, cycleShape, reset } = useParticleSystem(
    containerRef,
    gestureRef,
  );

  // MediaPipe hands + camera — writes into the same gestureRef
  useMediaPipeHands({
    videoRef,
    overlayRef,
    gestureRef,
    onHUDUpdate: updateHUD,
    onBurst: triggerBurst,
    onLoadingDone: () => updateHUD({ cameraStatus: 'active' }),
  });

  const showLoading =
    !loadingDismissed && hud.cameraStatus !== 'active';

  return (
    <>
      {/* MediaPipe CDN scripts — loaded once, strategy="beforeInteractive" not
          needed here; afterInteractive is fine as the hook polls for readiness */}
      <Script
        src="https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js"
        strategy="afterInteractive"
        crossOrigin="anonymous"
      />
      <Script
        src="https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js"
        strategy="afterInteractive"
        crossOrigin="anonymous"
      />
      <Script
        src="https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js"
        strategy="afterInteractive"
        crossOrigin="anonymous"
      />

      {/* Loading / error screen */}
      {showLoading && (
        <LoadingScreen
          cameraStatus={hud.cameraStatus}
          onDismiss={() => setLoadingDismissed(true)}
        />
      )}

      {/* Three.js canvas container — fills viewport */}
      <div ref={containerRef} className="fixed inset-0" aria-hidden="true" />

      {/* Mirrored webcam preview */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label="Webcam preview"
        className="fixed bottom-4 right-4 z-10 h-[165px] w-[220px] -scale-x-100 rounded-xl border-2 border-[#444] bg-[#111] opacity-85"
      />

      {/* Hand skeleton overlay — mirrors the video */}
      <canvas
        ref={overlayRef}
        aria-hidden="true"
        className="fixed bottom-4 right-4 z-[11] h-[165px] w-[220px] -scale-x-100 rounded-xl pointer-events-none"
      />

      {/* HUD */}
      <HUD
        cameraStatus={hud.cameraStatus}
        handCount={hud.handCount}
        gestureLabel={hud.gestureLabel}
      />

      {/* Control buttons */}
      <Controls
        onCycleColor={cycleColor}
        onCycleShape={cycleShape}
        onReset={reset}
      />

      {/* Gesture hint bar */}
      <div
        className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/40 px-3 py-1.5 text-[12px] text-[#ccc]"
        role="note"
        aria-label="Gesture instructions"
      >
        ✊ Fist = attract &nbsp;|&nbsp; ✋ Open palm = repel &nbsp;|&nbsp;
        👆 Pinch = spawn burst &nbsp;|&nbsp; Move hand = swirl
      </div>
    </>
  );
}
