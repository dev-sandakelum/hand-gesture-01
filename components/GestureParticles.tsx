'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import Script from 'next/script';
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
  const bgVideoRef = useRef<HTMLVideoElement>(null);  // stable ref for bg video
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
  const [camBg, setCamBg] = useState(false);

  const updateHUD = useCallback((partial: Partial<HUDState>) => {
    setHud((prev) => ({ ...prev, ...partial }));
  }, []);

  // Three.js particle system — animation loop reads gestureRef each frame
  const { triggerBurst, cycleColor, cycleShape, reset, scaleSize, setCamBg: setThreeCamBg } = useParticleSystem(
    containerRef,
    gestureRef,
  );

  const handleToggleCamBg = useCallback(() => {
    setCamBg((prev) => {
      const next = !prev;
      setThreeCamBg(next);
      return next;
    });
  }, [setThreeCamBg]);

  // Sync the background video's srcObject once when camBg turns on.
  // Using useEffect + stable ref avoids the callback-ref re-run glitch.
  useEffect(() => {
    const bg = bgVideoRef.current;
    const src = videoRef.current;
    if (!bg || !src) return;

    if (camBg && src.srcObject) {
      // Only assign if it's a different stream to avoid restarting
      if (bg.srcObject !== src.srcObject) {
        bg.srcObject = src.srcObject;
        bg.play().catch(() => {});
      }
    } else if (!camBg) {
      // Release the stream reference so the element goes idle quietly
      bg.pause();
      bg.srcObject = null;
    }
  }, [camBg]);

  // MediaPipe hands + camera — writes into the same gestureRef
  useMediaPipeHands({
    videoRef,
    overlayRef,
    gestureRef,
    onHUDUpdate: updateHUD,
    onBurst: triggerBurst,
    onLoadingDone: () => updateHUD({ cameraStatus: 'active' }),
    onCycleShape: cycleShape,
    onCycleColor: cycleColor,
    onScaleSize: scaleSize,
  });

  const showLoading = !loadingDismissed && hud.cameraStatus !== 'active';

  return (
    <>
      {/* MediaPipe CDN scripts */}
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

      {/* ── Camera fullscreen background layer ──
          Always mounted so the video element is never torn down mid-stream.
          Visibility is controlled by opacity/pointer-events only. */}
      <div
        className="fixed inset-0 overflow-hidden transition-opacity duration-300"
        style={{ zIndex: 0, opacity: camBg ? 1 : 0, pointerEvents: 'none' }}
        aria-hidden="true"
      >
        <video
          ref={bgVideoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full object-cover -scale-x-100"
          aria-label="Camera background"
        />
        {/* Subtle dark overlay keeps particles readable */}
        <div className="absolute inset-0 bg-black/30" />
      </div>

      {/* Three.js canvas container — z-index 1, transparent when camBg on */}
      <div ref={containerRef} className="fixed inset-0" style={{ zIndex: 1 }} aria-hidden="true" />

      {/* Mirrored webcam corner preview — fades out when cam bg is active */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label="Webcam preview"
        className={[
          'fixed bottom-4 right-4 z-10 h-[165px] w-[220px] -scale-x-100 rounded-xl border-2 bg-[#111] transition-opacity duration-300',
          camBg
            ? 'opacity-0 pointer-events-none border-transparent'
            : 'opacity-85 border-[#444]',
        ].join(' ')}
      />

      {/* Hand skeleton overlay — always in the corner */}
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
        camBg={camBg}
        onToggleCamBg={handleToggleCamBg}
      />

      {/* Gesture hint bar */}
      <div
        className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/40 px-3 py-1.5 text-[12px] text-[#ccc]"
        role="note"
        aria-label="Gesture instructions"
      >
        ✊ Attract &nbsp;|&nbsp; ✋ Repel &nbsp;|&nbsp; ✌️ Shape &nbsp;|&nbsp;
        🤘 Color &nbsp;|&nbsp; 🤙 Size↑ &nbsp;|&nbsp; ☝️ Size↓ &nbsp;|&nbsp;
        🤏 Burst &nbsp;|&nbsp; Move = Swirl
      </div>
    </>
  );
}
