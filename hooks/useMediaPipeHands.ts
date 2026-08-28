'use client';

import { useEffect, useRef, useCallback } from 'react';
import { classifyGesture } from '@/lib/gestures';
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
}

/**
 * Bootstraps MediaPipe Hands + getUserMedia inside a useEffect.
 * Writes detected gesture data into `gestureRef` so the animation
 * loop can read it without React re-renders.
 */
export function useMediaPipeHands({
  videoRef,
  overlayRef,
  gestureRef,
  onHUDUpdate,
  onBurst,
  onLoadingDone,
}: UseMediaPipeHandsOptions) {
  const pinchRef = useRef({ active: false, cooldown: 0 });

  const start = useCallback(async () => {
    if (typeof window === 'undefined') return;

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

      // Keep overlay canvas in sync with its CSS size
      overlay.width = overlay.clientWidth || 220;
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
            color: '#7cf7ff',
            lineWidth: 2,
          });
          MP.drawLandmarks(ctx, lm, {
            color: '#ff6ec7',
            lineWidth: 1,
            radius: 2,
          });
        }

        // Palm center ≈ midpoint of wrist (0) and middle-finger MCP (9)
        const cx = (lm[0].x + lm[9].x) / 2;
        const cy = (lm[0].y + lm[9].y) / 2;

        // Map normalised [0,1] → [-1,1], mirror horizontally
        gestureRef.current.handX = -(cx - 0.5) * 2;
        gestureRef.current.handY = -(cy - 0.5) * 2;

        const { gesture, pinchDist } = classifyGesture(lm);
        const pinch = pinchRef.current;

        let label = '🌀 Swirl';
        if (gesture === 'fist') {
          gestureRef.current.mode = 'attract';
          label = '✊ Fist → Attract';
        } else if (gesture === 'open') {
          gestureRef.current.mode = 'repel';
          label = '✋ Open → Repel';
        } else {
          gestureRef.current.mode = 'swirl';
        }

        // Pinch burst
        if (pinchDist < 0.05) {
          if (!pinch.active && pinch.cooldown <= 0) {
            onBurst(
              gestureRef.current.handX * 30,
              gestureRef.current.handY * 20,
            );
            pinch.cooldown = 20;
            pinch.active = true;
            label = '👆 Pinch → Burst!';
          }
        } else {
          pinch.active = false;
        }
        if (pinch.cooldown > 0) pinch.cooldown--;

        onHUDUpdate({ gestureLabel: label });
      } else {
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
      video.srcObject = stream;
      await video.play();

      onHUDUpdate({ cameraStatus: 'active' });
      onLoadingDone();

      const cam = new MP.Camera(video, {
        onFrame: async () => {
          await hands.send({ image: video });
        },
        width: 320,
        height: 240,
      });
      cam.start();
    } catch (err) {
      console.error(err);
      onHUDUpdate({ cameraStatus: 'denied' });
    }
  }, [videoRef, overlayRef, gestureRef, onHUDUpdate, onBurst, onLoadingDone]);

  useEffect(() => {
    start();
  }, [start]);
}
