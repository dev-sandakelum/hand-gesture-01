'use client';

import { useCallback, useEffect, useRef } from 'react';
import type {
  Hands,
  LandmarkConnectionArray,
  NormalizedLandmarkList,
  Results,
} from '@mediapipe/hands';
import { GestureEngine, type GestureName, type Landmark } from '@/lib/gestures';
import type { GestureInput, GestureMode } from './useParticleSystem';

export type CameraStatus = 'initializing' | 'active' | 'denied' | 'error';
export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

export interface HUDState {
  cameraStatus: CameraStatus;
  handCount: number;
  gestureLabel: string;
}

/**
 * @mediapipe/hands is loaded as an npm dependency (bundled & type-checked),
 * while the wasm/model assets are fetched from the same pinned version on
 * jsdelivr — no un-pinned `latest` CDN tags, no `window.Hands` polling.
 */
const MP_VERSION = '0.4.1675469240';
const MP_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/hands@${MP_VERSION}`;

/** Milliseconds without a single inference result before we surface an error. */
const INIT_WATCHDOG_MS = 25_000;

interface UseMediaPipeHandsOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayRef: React.RefObject<HTMLCanvasElement | null>;
  gestureRef: React.RefObject<GestureInput>;
  onHUDUpdate: (state: Partial<HUDState>) => void;
  onBurst: (worldX: number, worldY: number) => void;
  onShockwave: (worldX: number, worldY: number) => void;
  onCycleShape: () => void;
  onCycleColor: () => void;
  onScaleSize: (factor: number) => void;
  onReset: () => void;
  onSwipe: (direction: SwipeDirection) => void;
}

// ── Gesture → particle mode + label ──────────────────────────────────────────
// Gestures that drive continuous physics every frame
const CONTINUOUS_MODES: Partial<Record<GestureName, { mode: GestureMode; label: string }>> = {
  fist:     { mode: 'attract', label: '✊ Fist → Attract' },
  open:     { mode: 'repel',   label: '✋ Open → Repel' },
  four:     { mode: 'repel',   label: '🖐 Four → Repel' },
  thumbsUp: { mode: 'attract', label: '👍 Thumbs Up → Attract' },
  point:    { mode: 'vortex',  label: '☝️ Point → Vortex' },
  ok:       { mode: 'gravity', label: '👌 OK → Gravity Well' },
  three:    { mode: 'wave',    label: '🖖 Three → Wave' },
  pinch:    { mode: 'pinch',   label: '🤏 Pinch → Condense' },
};

// Gestures that trigger a one-shot action (fired via GestureEngine events).
// While held they keep the previous physics mode so particles don't jerk.
const ONE_SHOT_LABELS: Partial<Record<GestureName, string>> = {
  peace:      '✌️ Peace → Cycle Shape',
  rock:       '🤘 Rock → Cycle Color',
  shaka:      '🤙 Shaka → Size Up',
  l:          '🔫 L → Size Down',
  thumbsDown: '👎 Thumbs Down → Reset',
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Draw a hand skeleton with plain Canvas 2D (no drawing_utils dependency). */
function drawHand(
  ctx: CanvasRenderingContext2D,
  lm: Landmark[],
  w: number,
  h: number,
  connections: LandmarkConnectionArray,
): void {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#7cf7ff';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [a, b] of connections) {
    ctx.moveTo(lm[a].x * w, lm[a].y * h);
    ctx.lineTo(lm[b].x * w, lm[b].y * h);
  }
  ctx.stroke();
  ctx.fillStyle = '#ff6ec7';
  for (const p of lm) {
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Tracks one in-flight `start()` so it can be abandoned cleanly. */
interface Session {
  cancelled: boolean;
}

export function useMediaPipeHands(options: UseMediaPipeHandsOptions) {
  // Latest callbacks live in a ref: `start` keeps a stable identity, so the
  // mount effect never re-runs and the camera is never restarted by an
  // unrelated re-render (and never goes stale either).
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  // Prevent start() from running more than once (StrictMode / HMR)
  const startedRef = useRef(false);
  const sessionRef = useRef<Session | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  // Track pinch burst separately (engine fires pinchStart, we gate with cooldown)
  const burstCooldownRef = useRef(0);
  // Smoothed depth proxy (hand size ≈ distance to camera)
  const handZSmoothRef = useRef(0.5);
  // One GestureEngine per hand slot — handles stabilization + events
  const enginesRef = useRef<[GestureEngine, GestureEngine]>([
    new GestureEngine({ windowSize: 7, requiredVotes: 4 }),
    new GestureEngine({ windowSize: 7, requiredVotes: 4 }),
  ]);

  const start = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (startedRef.current) return;
    startedRef.current = true;

    const session: Session = { cancelled: false };
    sessionRef.current = session;

    // ── Session-scoped mutable state, torn down by `cleanup` ──────────────
    let hands: Hands | null = null;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let stopped = false;
    let sendErrors = 0;
    let gotFirstResults = false;
    let watchdogTimer: number | null = null;

    const clearWatchdog = () => {
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };

    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      clearWatchdog();
      cancelAnimationFrame(rafId);
      try {
        hands?.close().catch(() => {});
      } catch {
        // already closed
      }
      hands = null;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      const video = optionsRef.current.videoRef.current;
      if (video) video.srcObject = null;
      cleanupRef.current = null;
    };

    const fail = (status: CameraStatus, message: string) => {
      if (session.cancelled || stopped) return;
      console.error(`[hand-tracking] ${message}`);
      optionsRef.current.onHUDUpdate({ cameraStatus: status });
      cleanup();
      startedRef.current = false;
    };

    // Hard watchdog: covers blocked CDNs, hung wasm downloads and dead
    // streams — anything that prevents the first inference result.
    watchdogTimer = window.setTimeout(() => {
      if (!gotFirstResults) {
        fail('error', 'Hand tracking failed to initialize (network blocked or CDN unreachable).');
      }
    }, INIT_WATCHDOG_MS);

    try {
      // MediaPipe ships as a client-only package — import it lazily so it is
      // never evaluated during SSR / prerender.
      const mp = await import('@mediapipe/hands');
      if (session.cancelled || stopped) return;
      const connections = mp.HAND_CONNECTIONS;

      const handleResults = (results: Results) => {
        if (session.cancelled || stopped) return;

        if (!gotFirstResults) {
          gotFirstResults = true;
          clearWatchdog();
        }

        const { overlayRef, gestureRef, onHUDUpdate } = optionsRef.current;
        const overlay = overlayRef.current;
        if (!overlay) return;

        // Keep the backing store in sync with the element's CSS size.
        const w = overlay.clientWidth || 220;
        const h = overlay.clientHeight || 165;
        if (overlay.width !== w || overlay.height !== h) {
          overlay.width = w;
          overlay.height = h;
        }
        const ctx = overlay.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, w, h);

        const handLandmarks: NormalizedLandmarkList[] = results.multiHandLandmarks ?? [];
        const handedness = results.multiHandedness ?? [];
        const g = gestureRef.current;

        g.handsPresent = handLandmarks.length;
        onHUDUpdate({ handCount: handLandmarks.length });

        if (handLandmarks.length === 0) {
          enginesRef.current[0].reset();
          enginesRef.current[1].reset();
          g.mode = 'idle';
          onHUDUpdate({ gestureLabel: 'None' });
          return;
        }

        // Assign each detected hand to a stable slot (0 = "Left", 1 = "Right")
        // so per-hand gesture engines keep their identity across frames.
        const slots: { lm: Landmark[]; engine: GestureEngine }[] = [];
        const used = new Set<number>();
        for (let i = 0; i < handLandmarks.length && i < 2; i++) {
          let slot = handedness[i]?.label === 'Right' ? 1 : 0;
          if (used.has(slot)) slot = 1 - slot;
          used.add(slot);
          slots.push({ lm: handLandmarks[i], engine: enginesRef.current[slot] });
        }
        // Reset engines whose hand disappeared this frame.
        for (let s = 0; s < 2; s++) {
          if (!used.has(s)) enginesRef.current[s].reset();
        }

        // Draw every hand's skeleton (raw image coords; canvas is CSS-mirrored)
        for (const s of slots) drawHand(ctx, s.lm, w, h, connections);

        // Secondary hand keeps its engine warm and feeds the stretch axis.
        if (slots.length >= 2) {
          const l2 = slots[1].lm;
          slots[1].engine.update(l2, performance.now());
          g.hand2X = -((l2[0].x + l2[9].x) / 2 - 0.5) * 2;
          g.hand2Y = -((l2[0].y + l2[9].y) / 2 - 0.5) * 2;
        }

        // Primary hand drives position, mode and one-shot actions.
        const lm = slots[0].lm;
        // Palm position → world coords (x negated because the preview is mirrored)
        g.handX = -((lm[0].x + lm[9].x) / 2 - 0.5) * 2;
        g.handY = -((lm[0].y + lm[9].y) / 2 - 0.5) * 2;

        const frame = slots[0].engine.update(lm, performance.now());
        const { gesture, events, pinch, raw } = frame;

        if (slots.length >= 2) {
          // Two hands: stretch the cloud between them (overrides other modes)
          g.mode = 'stretch';
          onHUDUpdate({ gestureLabel: '🙌 Two Hands → Stretch' });
          return;
        }

        // Pinch strength + depth proxy (bigger hand ≈ closer to camera)
        g.pinchStrength = pinch.strength;
        const depthTarget = clamp01(0.5 + (0.18 - raw.handScale) * 3);
        handZSmoothRef.current += (depthTarget - handZSmoothRef.current) * 0.2;
        g.handZ = handZSmoothRef.current;

        // ── Continuous mode (particle physics) ───────────────────────────────
        const contMode = CONTINUOUS_MODES[gesture];
        if (contMode) {
          g.mode = contMode.mode;
        } else if (gesture === 'neutral' || gesture === 'spiderman') {
          g.mode = 'swirl';
        }
        // One-shot gestures keep the current mode so particles don't jerk
        // (the gesture is transient; physics continues from last state)

        // ── One-shot actions via engine events ───────────────────────────────
        for (const ev of events) {
          if (ev.type === 'gestureStart') {
            switch (ev.gesture) {
              case 'peace':     optionsRef.current.onCycleShape(); break;
              case 'rock':      optionsRef.current.onCycleColor(); break;
              case 'shaka':     optionsRef.current.onScaleSize(1.25); break;
              case 'l':         optionsRef.current.onScaleSize(0.8); break;
              case 'thumbsDown': optionsRef.current.onReset(); break;
            }
          } else if (ev.type === 'swipe' && ev.direction) {
            optionsRef.current.onSwipe(ev.direction);
          } else if (ev.type === 'grab') {
            // Slamming a fist (open → fist) fires a radial shockwave
            optionsRef.current.onShockwave(g.handX * 30, g.handY * 20);
          } else if (
            ev.type === 'pinchStart' &&
            // Only a *deliberate* pinch gesture bursts — a closed fist or an
            // OK sign also bring thumb and index together and must not fire.
            raw.gesture === 'pinch' &&
            burstCooldownRef.current <= 0
          ) {
            optionsRef.current.onBurst(
              g.handX * 30,
              g.handY * 20,
            );
            burstCooldownRef.current = 25;
          }
        }
        if (burstCooldownRef.current > 0) burstCooldownRef.current--;

        // ── HUD label ────────────────────────────────────────────────────────
        let label = contMode?.label ?? ONE_SHOT_LABELS[gesture] ?? '🌀 Swirl';
        if (pinch.active && (gesture === 'pinch' || raw.gesture === 'pinch')) {
          label = '🤏 Pinch → Burst + Condense';
        }
        onHUDUpdate({ gestureLabel: label });
      };

      hands = new mp.Hands({
        locateFile: (file: string) => `${MP_CDN}/${file}`,
      });
      hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.7,
        minTrackingConfidence: 0.6,
      });
      hands.onResults(handleResults);

      const video = optionsRef.current.videoRef.current;
      if (!video) throw new Error('Video element is not mounted.');

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera API unavailable — serve the app over HTTPS (or localhost).');
      }

      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      if (session.cancelled || stopped) {
        cleanup();
        return;
      }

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
      if (session.cancelled || stopped) {
        cleanup();
        return;
      }

      optionsRef.current.onHUDUpdate({ cameraStatus: 'active' });

      // Frame pump: serialized sends — the next frame is only scheduled after
      // the previous inference finishes, so slow devices never build a queue.
      const pump = async () => {
        if (session.cancelled || stopped) return;
        if (video.readyState >= 2 && video.videoWidth > 0) {
          try {
            await hands?.send({ image: video });
            sendErrors = 0;
          } catch (err) {
            if (++sendErrors > 20) {
              fail('error', `Hand tracking failed repeatedly: ${String(err)}`);
              return;
            }
          }
        }
        if (!session.cancelled && !stopped) {
          rafId = requestAnimationFrame(pump);
        }
      };
      rafId = requestAnimationFrame(pump);
      cleanupRef.current = cleanup;
    } catch (err) {
      const name = (err as DOMException)?.name;
      const message = err instanceof Error ? err.message : String(err);
      if (
        name === 'NotAllowedError' || name === 'PermissionDeniedError' ||
        name === 'NotFoundError' || name === 'OverconstrainedError'
      ) {
        fail('denied', `Camera unavailable: ${message}`);
      } else {
        fail('error', `Failed to start hand tracking: ${message}`);
      }
    }
  }, []);

  /** Tear down the current session (camera, inference, RAF) and start fresh. */
  const restart = useCallback(() => {
    if (sessionRef.current) sessionRef.current.cancelled = true;
    cleanupRef.current?.();
    startedRef.current = false;
    enginesRef.current[0].reset();
    enginesRef.current[1].reset();
    burstCooldownRef.current = 0;
    optionsRef.current.onHUDUpdate({
      cameraStatus: 'initializing',
      handCount: 0,
      gestureLabel: 'None',
    });
    void start();
  }, [start]);

  useEffect(() => {
    void start();
    return () => {
      if (sessionRef.current) sessionRef.current.cancelled = true;
      cleanupRef.current?.();
      startedRef.current = false;
    };
  }, [start]);

  return { restart };
}
