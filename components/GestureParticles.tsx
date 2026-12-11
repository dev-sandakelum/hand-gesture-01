'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import HUD from './HUD';
import Controls from './Controls';
import LoadingScreen from './LoadingScreen';
import GestureGuide from './GestureGuide';
import { useParticleSystem, type EngineStats } from '@/hooks/useParticleSystem';
import {
  useMediaPipeHands,
  type HUDState,
  type SwipeDirection,
} from '@/hooks/useMediaPipeHands';
import type { GestureInput } from '@/hooks/useParticleSystem';

const INITIAL_STATS: EngineStats = {
  fps: 60,
  particles: 6000,
  shape: 'Sphere',
  palette: 'Nebula',
};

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
  const [stats, setStats] = useState<EngineStats>(INITIAL_STATS);
  const [loadingDismissed, setLoadingDismissed] = useState(false);
  const [camBg, setCamBg] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  // Update HUD state only when a value actually changed — onResults fires
  // 15–30×/s and must not cause re-renders for identical payloads.
  const updateHUD = useCallback((partial: Partial<HUDState>) => {
    setHud((prev) => {
      for (const key of Object.keys(partial) as (keyof HUDState)[]) {
        if (prev[key] !== partial[key]) {
          return { ...prev, ...partial };
        }
      }
      return prev;
    });
  }, []);

  // Three.js particle system — animation loop reads gestureRef each frame
  const {
    triggerBurst,
    triggerShockwave,
    cycleColor,
    cycleShape,
    reset,
    scaleSize,
    zoomCamera,
    setCamBg: setThreeCamBg,
  } = useParticleSystem(containerRef, gestureRef, { onStats: setStats });

  // MediaPipe hands + camera — writes into the same gestureRef
  const { restart } = useMediaPipeHands({
    videoRef,
    overlayRef,
    gestureRef,
    onHUDUpdate: updateHUD,
    onBurst: triggerBurst,
    onShockwave: triggerShockwave,
    onCycleShape: cycleShape,
    onCycleColor: cycleColor,
    onScaleSize: scaleSize,
    onReset: reset,
    onSwipe: (direction: SwipeDirection) => {
      // Directions arrive in *camera-image* space while the preview is
      // mirrored — swap left/right so the action matches on-screen motion.
      switch (direction) {
        case 'left':   cycleColor(); break;  // user swiped towards screen-right
        case 'right':  cycleShape(); break;  // user swiped towards screen-left
        case 'up':     zoomCamera(-14); break; // zoom in
        case 'down':   zoomCamera(14); break;  // zoom out
      }
    },
  });

  const handleToggleCamBg = useCallback(() => {
    setCamBg((prev) => {
      const next = !prev;
      setThreeCamBg(next);
      return next;
    });
  }, [setThreeCamBg]);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(console.error);
    } else {
      document.exitFullscreen().catch(console.error);
    }
  }, []);

  // Keyboard shortcuts (C/S/R/B/F/G, +/−, Esc)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key.toLowerCase()) {
        case 'c': cycleColor(); break;
        case 's': cycleShape(); break;
        case 'r': reset(); break;
        case 'b': handleToggleCamBg(); break;
        case 'f': handleToggleFullscreen(); break;
        case 'g': setGuideOpen((o) => !o); break;
        case '+': case '=': zoomCamera(-8); break;
        case '-': case '_': zoomCamera(8); break;
        case 'escape': setGuideOpen(false); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cycleColor, cycleShape, reset, handleToggleCamBg, handleToggleFullscreen, zoomCamera]);

  // Sync the background video's srcObject whenever camBg is on and the camera
  // stream is (re)established — including when the camera activates later.
  useEffect(() => {
    const bg = bgVideoRef.current;
    const src = videoRef.current;
    if (!bg || !src) return;

    if (camBg && hud.cameraStatus === 'active' && src.srcObject) {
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
  }, [camBg, hud.cameraStatus]);

  const showLoading = !loadingDismissed && hud.cameraStatus !== 'active';

  return (
    <>
      {/* Loading / error screen */}
      {showLoading && (
        <LoadingScreen
          cameraStatus={hud.cameraStatus}
          onDismiss={() => setLoadingDismissed(true)}
          onRetry={restart}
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
          'fixed bottom-4 right-4 z-10 h-[110px] w-[150px] -scale-x-100 rounded-xl border-2 bg-[#111] transition-opacity duration-300',
          'sm:h-[165px] sm:w-[220px]',
          camBg
            ? 'opacity-0 pointer-events-none border-transparent'
            : 'opacity-85 border-[#444]',
        ].join(' ')}
      />

      {/* Hand skeleton overlay — always in the corner, matches preview size */}
      <canvas
        ref={overlayRef}
        aria-hidden="true"
        className="fixed bottom-4 right-4 z-[11] h-[110px] w-[150px] -scale-x-100 rounded-xl pointer-events-none sm:h-[165px] sm:w-[220px]"
      />

      {/* Gesture guide toggle — top right */}
      <button
        onClick={() => setGuideOpen((o) => !o)}
        className="fixed top-4 right-4 z-20 rounded-lg border border-[#456] bg-[rgba(20,20,30,0.7)] px-[14px] py-2 text-[13px] cursor-pointer text-[#cff] transition-colors hover:bg-[rgba(40,40,60,0.9)] select-none"
        aria-label="Toggle gesture guide"
        aria-pressed={guideOpen}
      >
        📖 Guide
      </button>

      {/* Gesture guide panel */}
      {guideOpen && <GestureGuide onClose={() => setGuideOpen(false)} />}

      {/* HUD */}
      <HUD
        cameraStatus={hud.cameraStatus}
        handCount={hud.handCount}
        gestureLabel={hud.gestureLabel}
        stats={stats}
      />

      {/* Control buttons */}
      <Controls
        onCycleColor={cycleColor}
        onCycleShape={cycleShape}
        onReset={reset}
        camBg={camBg}
        onToggleCamBg={handleToggleCamBg}
      />

      {/* Gesture hint bar (desktop only — the Guide covers small screens) */}
      <div
        className="fixed bottom-4 left-1/2 z-20 hidden -translate-x-1/2 whitespace-nowrap rounded-full bg-black/40 px-3 py-1.5 text-[12px] text-[#ccc] lg:block"
        role="note"
        aria-label="Gesture instructions"
      >
        ✊ Attract · ✋ Repel · ☝️ Vortex · 👌 Gravity · 🖖 Wave · 🤏 Pinch ·
        ✌️ Shape · 🤘 Color · 🤙 Size↑ · 🔫 Size↓ · 👎 Reset · Swipes · 📖 Guide (G)
      </div>
    </>
  );
}
