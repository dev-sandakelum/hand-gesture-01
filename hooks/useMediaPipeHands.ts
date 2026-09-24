'use client';

import { useEffect, useRef, useCallback } from 'react';
import { GestureEngine } from '@/lib/gestures';
import type { GestureInput } from './useParticleSystem';

export interface HUDState {
  cameraStatus: 'initializing' | 'active' | 'denied';
  handCount: number;
  gestureLabel: string;
}

interface UseMediaPipeHandsOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayRef: React.RefObject<HTMLCanvasElement | null>;
  gestureRef: React.MutableRefObject<GestureInput>;
  onHUDUpdate: (state: Partial<HUDState>) => void;
  onBurst: (worldX: number, worldY: number) => void;
  onLoadingDone: () => void;
  onCycleShape: () => void;
  onCycleColor: () => void;
  onScaleSize: (factor: number) => void;
}

// ── Gesture → particle mode + label ──────────────────────────────────────────
// Gestures that drive continuous physics every frame
const CONTINUOUS_MODES: Partial<Record<string, { mode: GestureInput['mode']; label: string }>> = {
  fist:      { mode: 'attract', label: '✊ Fist → Attract' },
  open:      { mode: 'repel',   label: '✋ Open → Repel'   },
  four:      { mode: 'repel',   label: '🖐 Four → Repel'   },
  thumbsUp:  { mode: 'attract', label: '👍 Thumbs Up → Attract' },
};

// Gestures that trigger a one-shot action (fired via GestureEngine events)
const ONE_SHOT_LABELS: Partial<Record<string, string>> = {
  peace:     '✌️ Peace → Cycle Shape',
  rock:      '🤘 Rock → Cycle Color',
  shaka:     '🤙 Shaka → Size Up',
  point:     '☝️ Point → Size Down',
  thumbsDown:'👎 Thumbs Down → Reset',
};

export function useMediaPipeHands({
  videoRef,
  overlayRef,
  gestureRef,
  onHUDUpdate,
  onBurst,
  onLoadingDone,
  onCycleShape,
  onCycleColor,
  onScaleSize,
}: UseMediaPipeHandsOptions) {
  // Prevent start() from running more than once (StrictMode / HMR)
  const startedRef = useRef(false);
  // One GestureEngine per hand — handles stabilization + events
  const engineRef = useRef(new GestureEngine({ windowSize: 7, requiredVotes: 4 }));
  // Track pinch burst separately (engine fires pinchStart, we gate with cooldown)
  const burstCooldownRef = useRef(0);

  const start = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (startedRef.current) return;
    startedRef.current = true;

    // MediaPipe is loaded via <Script> tags; wait until globals are ready
    const waitForMP = (): Promise<void> =>
      new Promise((resolve) => {
        const check = () =>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).Hands ? resolve() : setTimeout(check, 100);
        check();
      });

    await waitForMP();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const MP = window as any;
    const engine = engineRef.current;

    const hands = new MP.Hands({
      locateFile: (file: string) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6,
    });

    hands.onResults((results: any) => {
      const overlay = overlayRef.current;
      if (!overlay) return;
      const ctx = overlay.getContext('2d')!;

      overlay.width  = overlay.clientWidth  || 220;
      overlay.height = overlay.clientHeight || 165;
      ctx.save();
      ctx.clearRect(0, 0, overlay.width, overlay.height);

      const handLandmarks: any[][] = results.multiHandLandmarks ?? [];
      gestureRef.current.handsPresent = handLandmarks.length;
      onHUDUpdate({ handCount: handLandmarks.length });

      if (handLandmarks.length > 0) {
        const lm = handLandmarks[0];

        // Draw skeleton
        if (MP.drawConnectors && MP.HAND_CONNECTIONS) {
          MP.drawConnectors(ctx, lm, MP.HAND_CONNECTIONS, {
            color: '#7cf7ff', lineWidth: 2,
          });
          MP.drawLandmarks(ctx, lm, {
            color: '#ff6ec7', lineWidth: 1, radius: 2,
          });
        }

        // Palm position → world coords (mirrored)
        const cx = (lm[0].x + lm[9].x) / 2;
        const cy = (lm[0].y + lm[9].y) / 2;
        gestureRef.current.handX = -(cx - 0.5) * 2;
        gestureRef.current.handY = -(cy - 0.5) * 2;

        // Run the full gesture engine (stabilizer + events + continuous values)
        const frame = engine.update(lm, performance.now());
        const { gesture, events, pinch } = frame;

        // ── Continuous mode (particle physics) ───────────────────────────────
        const contMode = CONTINUOUS_MODES[gesture];
        if (contMode) {
          gestureRef.current.mode = contMode.mode;
        } else if (gesture === 'neutral' || gesture === 'l' || gesture === 'spiderman' || gesture === 'ok') {
          gestureRef.current.mode = 'swirl';
        }
        // For one-shot gestures keep the current mode so particles don't jerk
        // (the gesture is transient; physics continues from last state)

        // ── One-shot actions via engine events ───────────────────────────────
        for (const ev of events) {
          if (ev.type === 'gestureStart') {
            switch (ev.gesture) {
              case 'peace':     onCycleShape(); break;
              case 'rock':      onCycleColor(); break;
              case 'shaka':     onScaleSize(1.25); break;
              case 'point':     onScaleSize(0.8);  break;
              case 'thumbsDown':
                // reset is handled in GestureParticles via Controls; here just repel
                gestureRef.current.mode = 'repel';
                break;
            }
          }
          if (ev.type === 'pinchStart' && burstCooldownRef.current <= 0) {
            onBurst(
              gestureRef.current.handX * 30,
              gestureRef.current.handY * 20,
            );
            burstCooldownRef.current = 25;
          }
        }
        if (burstCooldownRef.current > 0) burstCooldownRef.current--;

        // ── HUD label ────────────────────────────────────────────────────────
        let label = contMode?.label ?? ONE_SHOT_LABELS[gesture] ?? '🌀 Swirl';
        if (pinch.active) label = '🤏 Pinch → Burst!';

        onHUDUpdate({ gestureLabel: label });
      } else {
        // No hand detected — reset engine so next detection starts fresh
        engine.reset();
        gestureRef.current.mode = 'idle';
        onHUDUpdate({ gestureLabel: 'None' });
      }

      ctx.restore();
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: 'user' },
        audio: false,
      });

      const video = videoRef.current!;

      if (video.srcObject) {
        (video.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      }
      video.srcObject = stream;

      await video.play().catch((err: unknown) => {
        if ((err as DOMException)?.name !== 'AbortError') throw err;
      });

      await new Promise<void>((resolve) => {
        if (video.videoWidth > 0 && video.videoHeight > 0) { resolve(); return; }
        const onPlaying = () => { video.removeEventListener('playing', onPlaying); resolve(); };
        video.addEventListener('playing', onPlaying);
      });

      onHUDUpdate({ cameraStatus: 'active' });
      onLoadingDone();

      const cam = new MP.Camera(video, {
        onFrame: async () => {
          if (video.videoWidth > 0 && video.videoHeight > 0) {
            await hands.send({ image: video });
          }
        },
        width: 320,
        height: 240,
      });
      cam.start();
    } catch (err) {
      console.error(err);
      onHUDUpdate({ cameraStatus: 'denied' });
      startedRef.current = false;
    }
  }, [videoRef, overlayRef, gestureRef, onHUDUpdate, onBurst, onLoadingDone, onCycleShape, onCycleColor, onScaleSize]);

  useEffect(() => {
    start();
  }, [start]);
}
