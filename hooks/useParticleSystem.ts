'use client';

import { useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import {
  COLOR_PALETTES,
  PALETTE_NAMES,
  SHAPE_LABELS,
  SHAPES,
  ShapeName,
  randRange,
  shapePosition,
} from '@/lib/particleShapes';

/** Total GPU buffer capacity — the hard upper bound for particles. */
export const MAX_PARTICLES = 8000;
/** Adaptive-quality floor: never simulate fewer than this. */
const MIN_PARTICLES = 2500;
const BOUNDS = 40;
/** Camera zoom limits (distance from origin). */
const ZOOM_MIN = 15;
const ZOOM_MAX = 120;
/** How often engine stats are reported to the HUD (ms). */
const STATS_INTERVAL_MS = 500;
/** How often adaptive quality re-evaluates the particle budget (ms). */
const ADAPT_INTERVAL_MS = 1500;

/** All gesture modes the particle system understands. */
export type GestureMode =
  | 'idle'
  | 'attract'   // fist / thumbs up — pull particles in
  | 'repel'     // open palm — push away
  | 'swirl'     // circular motion around hand
  | 'vortex'    // full 3D tornado around hand
  | 'explode'   // shockwave outward from hand
  | 'gravity'   // heavy gravity-well (stronger, tighter than attract)
  | 'wave'      // ripple that follows hand X
  | 'pinch'     // condense particles into a tight ball at the hand
  | 'stretch';  // two hands: stretch/scale the cloud between them

export interface GestureInput {
  handsPresent: number;
  /** Raw normalised position of primary hand, range ≈ [-1, 1] */
  handX: number;
  handY: number;
  /** Optional depth (0 = close to camera, 1 = far). Default 0.5 */
  handZ?: number;
  /** Optional second hand (for 'stretch' and richer control) */
  hand2X?: number;
  hand2Y?: number;
  /** 0..1 pinch strength of primary hand (thumb–index distance) */
  pinchStrength?: number;
  /** Smoothed values — updated each frame inside the animation loop */
  smoothX: number;
  smoothY: number;
  mode: GestureMode;
}

/** Live engine telemetry shown in the HUD. */
export interface EngineStats {
  fps: number;
  particles: number;
  shape: string;
  palette: string;
}

export interface ParticleSystemHandles {
  triggerBurst: (worldX: number, worldY: number) => void;
  /** Radial shockwave impulse from a world position (open → fist slam). */
  triggerShockwave: (worldX: number, worldY: number) => void;
  cycleColor: () => void;
  cycleShape: () => void;
  reset: () => void;
  /** Multiply every particle size by `factor` (clamped to [0.2, 4.0]) */
  scaleSize: (factor: number) => void;
  /** Move the camera along the zoom axis by `delta` (negative = zoom in). */
  zoomCamera: (delta: number) => void;
  /** Show/hide the fog so the camera background can show through */
  setCamBg: (enabled: boolean) => void;
}

interface UseParticleSystemOptions {
  /** Called ~2×/second with live engine stats (for the HUD). */
  onStats?: (stats: EngineStats) => void;
}

/** Pick an initial particle budget from the device's capabilities. */
function detectTargetCount(): number {
  if (typeof window === 'undefined') return 6000;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  if (coarse) return 3000; // phones / tablets
  const cores = navigator.hardwareConcurrency ?? 4;
  return cores >= 8 ? MAX_PARTICLES : 6000;
}

/** Initialises and drives the Three.js particle system inside `container`. */
export function useParticleSystem(
  containerRef: React.RefObject<HTMLDivElement | null>,
  gestureRef: React.RefObject<GestureInput>,
  options?: UseParticleSystemOptions,
): ParticleSystemHandles {
  const stateRef = useRef({
    paletteIndex: 0,
    shapeIndex: 0,
    sizeMultiplier: 1.0,
  });
  /** Currently simulated particle count (adaptive). */
  const activeCountRef = useRef(6000);
  /** Device-tuned target the adaptive system climbs back towards. */
  const targetCountRef = useRef(6000);
  /** Latest stats callback — kept in a ref so the effect never re-runs. */
  const onStatsRef = useRef<((stats: EngineStats) => void) | undefined>(
    options?.onStats,
  );
  useEffect(() => {
    onStatsRef.current = options?.onStats;
  });

  const positions = useRef(new Float32Array(MAX_PARTICLES * 3));
  const velocities = useRef(new Float32Array(MAX_PARTICLES * 3));
  const colors = useRef(new Float32Array(MAX_PARTICLES * 3));
  const sizes = useRef(new Float32Array(MAX_PARTICLES));
  const basePos = useRef(new Float32Array(MAX_PARTICLES * 3));
  const baseSizes = useRef(new Float32Array(MAX_PARTICLES));

  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    points: THREE.Points;
    geometry: THREE.BufferGeometry;
    animId: number;
    clock: THREE.Clock;
    time: number;
  } | null>(null);

  // ── helpers ────────────────────────────────────────────────────────────────

  const applyPalette = useCallback((index: number) => {
    const palette = COLOR_PALETTES[index];
    const col = colors.current;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const c = palette[Math.floor(Math.random() * palette.length)];
      const jitter = randRange(0.85, 1.15);
      col[i * 3] = Math.min(1, c[0] * jitter);
      col[i * 3 + 1] = Math.min(1, c[1] * jitter);
      col[i * 3 + 2] = Math.min(1, c[2] * jitter);
    }
  }, []);

  const applyShape = useCallback((shape: ShapeName) => {
    const bp = basePos.current;
    const pos = positions.current;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const [x, y, z] = shapePosition(shape);
      bp[i * 3] = x; bp[i * 3 + 1] = y; bp[i * 3 + 2] = z;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
  }, []);

  const initParticles = useCallback(() => {
    const { paletteIndex, shapeIndex } = stateRef.current;
    applyShape(SHAPES[shapeIndex]);
    applyPalette(paletteIndex);
    const vel = velocities.current;
    const sz = sizes.current;
    const bsz = baseSizes.current;
    stateRef.current.sizeMultiplier = 1.0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      vel[i * 3] = randRange(-0.02, 0.02);
      vel[i * 3 + 1] = randRange(-0.02, 0.02);
      vel[i * 3 + 2] = randRange(-0.02, 0.02);
      const s = randRange(0.6, 2.2);
      sz[i] = s;
      bsz[i] = s;
    }
  }, [applyShape, applyPalette]);

  // ── scene bootstrap ────────────────────────────────────────────────────────

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Device-tuned particle budget
    targetCountRef.current = detectTargetCount();
    activeCountRef.current = targetCountRef.current;
    const targetCount = targetCountRef.current;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000005, 0.02);
    scene.add(new THREE.AmbientLight(0x404060, 1.2));

    const camera = new THREE.PerspectiveCamera(
      65,
      window.innerWidth / window.innerHeight,
      0.1,
      1000,
    );
    camera.position.set(0, 0, 55);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    initParticles();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions.current, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors.current, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes.current, 1));
    geometry.setDrawRange(0, activeCountRef.current);

    const material = new THREE.ShaderMaterial({
      vertexShader: `
        attribute float size;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (300.0 / -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vColor, alpha * 0.9);
        }
      `,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    /** Change how many particles are simulated (adaptive quality). */
    const setActiveCount = (n: number) => {
      const clamped = Math.max(MIN_PARTICLES, Math.min(MAX_PARTICLES, Math.round(n)));
      activeCountRef.current = clamped;
      geometry.setDrawRange(0, clamped);
    };

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    // ── Mouse drag / wheel + touch fallback ─────────────────────────────────
    let isDragging = false, lastX = 0, lastY = 0;
    const onDown = (e: MouseEvent) => { isDragging = true; lastX = e.clientX; lastY = e.clientY; };
    const onUp = () => { isDragging = false; };
    const onMove = (e: MouseEvent) => {
      if (!isDragging) return;
      points.rotation.y += (e.clientX - lastX) * 0.005;
      points.rotation.x += (e.clientY - lastY) * 0.005;
      lastX = e.clientX; lastY = e.clientY;
    };
    const onWheel = (e: WheelEvent) => {
      camera.position.z = THREE.MathUtils.clamp(camera.position.z + e.deltaY * 0.02, ZOOM_MIN, ZOOM_MAX);
    };
    renderer.domElement.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('mousemove', onMove);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    // Touch: one finger rotates, two fingers pinch-zoom
    let touchLast: { x: number; y: number } | null = null;
    let pinchStartDist = 0;
    let pinchStartZoom = camera.position.z;
    const touchDist = (e: TouchEvent) =>
      Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        touchLast = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      } else if (e.touches.length === 2) {
        pinchStartDist = touchDist(e);
        pinchStartZoom = camera.position.z;
        touchLast = null;
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault(); // keep the gesture for ourselves
      if (e.touches.length === 1 && touchLast) {
        points.rotation.y += (e.touches[0].clientX - touchLast.x) * 0.005;
        points.rotation.x += (e.touches[0].clientY - touchLast.y) * 0.005;
        touchLast = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      } else if (e.touches.length === 2 && pinchStartDist > 0) {
        const d = touchDist(e);
        if (d > 0) {
          camera.position.z = THREE.MathUtils.clamp(
            pinchStartZoom * (pinchStartDist / d),
            ZOOM_MIN,
            ZOOM_MAX,
          );
        }
      }
    };
    const onTouchEnd = () => { touchLast = null; pinchStartDist = 0; };
    renderer.domElement.addEventListener('touchstart', onTouchStart, { passive: true });
    renderer.domElement.addEventListener('touchmove', onTouchMove, { passive: false });
    renderer.domElement.addEventListener('touchend', onTouchEnd);
    renderer.domElement.addEventListener('touchcancel', onTouchEnd);

    const clock = new THREE.Clock();
    threeRef.current = { renderer, scene, camera, points, geometry, animId: 0, clock, time: 0 };

    // ── Animation loop ──────────────────────────────────────────────────────
    const pos = positions.current;
    const vel = velocities.current;
    const bp = basePos.current;

    // Adaptive smoothing state (One-Euro-style):
    // fast hand motion → follow quickly; slow motion → heavy smoothing (no jitter)
    let prevRawX = 0, prevRawY = 0;
    let smooth2X = 0, smooth2Y = 0;
    // Gesture strength ramps up/down so mode changes feel fluid, not jerky
    let modeStrength = 0;
    let lastMode: GestureMode = 'idle';

    // Telemetry / adaptive-quality bookkeeping
    let fpsEMA = 60;
    let lastStatsAt = 0;
    let lastAdaptAt = 0;

    function animate() {
      const three = threeRef.current;
      if (!three) return;
      three.animId = requestAnimationFrame(animate);

      const rawDt = three.clock.getDelta();
      const dt = Math.min(rawDt, 0.05); // clamp huge jumps (tab switches)
      three.time += dt;

      // dt normalised to a 60 fps reference frame — keeps the tuned feel of
      // the physics identical on 30/60/120/144 Hz displays.
      const dt60 = dt * 60;

      // FPS estimate (ignore absurd gaps, e.g. after returning to the tab)
      if (rawDt > 0 && rawDt < 0.25) {
        fpsEMA += (1 / rawDt - fpsEMA) * 0.08;
      }

      const g = gestureRef.current!;

      // ── Adaptive smoothing ────────────────────────────────────────────
      const speed = Math.hypot(g.handX - prevRawX, g.handY - prevRawY) / Math.max(dt, 1e-4);
      prevRawX = g.handX; prevRawY = g.handY;
      // alpha between 0.08 (still hand, max smoothing) and 0.45 (fast hand, responsive)
      const alpha = THREE.MathUtils.clamp(0.08 + speed * 0.12, 0.08, 0.45) * dt60;
      g.smoothX += (g.handX - g.smoothX) * alpha;
      g.smoothY += (g.handY - g.smoothY) * alpha;

      const handWorldX = g.smoothX * 30;
      const handWorldY = g.smoothY * 20;
      // Depth: hand close to camera reaches "into" the cloud
      const handWorldZ = ((g.handZ ?? 0.5) - 0.5) * -40;

      // Second hand (for stretch)
      smooth2X += ((g.hand2X ?? 0) - smooth2X) * alpha;
      smooth2Y += ((g.hand2Y ?? 0) - smooth2Y) * alpha;
      const hand2WorldX = smooth2X * 30;
      const hand2WorldY = smooth2Y * 20;

      // ── Mode strength ramp (smooth transitions between gestures) ─────
      if (g.mode !== lastMode) { modeStrength = 0; lastMode = g.mode; }
      const active = g.handsPresent > 0 && g.mode !== 'idle';
      modeStrength += ((active ? 1 : 0) - modeStrength) * Math.min(1, dt * 6);
      const S = modeStrength;

      const pinch = THREE.MathUtils.clamp(g.pinchStrength ?? 0, 0, 1);
      const t = three.time;

      // Stretch axis (two hands)
      const sdx = hand2WorldX - handWorldX;
      const sdy = hand2WorldY - handWorldY;
      const sLen = Math.max(Math.hypot(sdx, sdy), 1e-3);
      const sAxisX = sdx / sLen, sAxisY = sdy / sLen;
      const sMidX = (handWorldX + hand2WorldX) * 0.5;
      const sMidY = (handWorldY + hand2WorldY) * 0.5;

      const count = activeCountRef.current;
      for (let i = 0; i < count; i++) {
        const ix = i * 3, iy = i * 3 + 1, iz = i * 3 + 2;
        let px = pos[ix], py = pos[iy], pz = pos[iz];
        let vx = vel[ix], vy = vel[iy], vz = vel[iz];

        if (S > 0.01) {
          const dx = handWorldX - px;
          const dy = handWorldY - py;
          const dz = handWorldZ - pz;
          const distSq = dx * dx + dy * dy + dz * dz + 4;
          const invDist = 1 / Math.sqrt(distSq);

          switch (g.mode) {
            case 'attract': {
              const force = 18 / distSq * S;
              vx += dx * invDist * force * dt;
              vy += dy * invDist * force * dt;
              vz += dz * invDist * force * dt * 0.5;
              break;
            }
            case 'repel': {
              const force = 30 / distSq * S;
              vx -= dx * invDist * force * dt;
              vy -= dy * invDist * force * dt;
              vz -= dz * invDist * force * dt * 0.5;
              break;
            }
            case 'swirl': {
              const force = 10 / (distSq * 0.3 + 1) * S;
              vx += -dy * invDist * force * dt * 4;
              vy += dx * invDist * force * dt * 4;
              vx += dx * invDist * 2 * dt * S;
              vy += dy * invDist * 2 * dt * S;
              break;
            }
            case 'vortex': {
              // 3D tornado: tangential in XZ plane + upward lift near core
              const force = 14 / (distSq * 0.25 + 1) * S;
              vx += -dz * invDist * force * dt * 4;
              vz += dx * invDist * force * dt * 4;
              vy += invDist * force * dt * 20;           // lift
              vx += dx * invDist * 2.5 * dt * S;          // inward pull
              vz += dz * invDist * 2.5 * dt * S;
              break;
            }
            case 'explode': {
              // Sharp shockwave — strongest near the hand
              const force = 90 / distSq * S;
              vx -= dx * invDist * force * dt;
              vy -= dy * invDist * force * dt;
              vz -= dz * invDist * force * dt;
              break;
            }
            case 'gravity': {
              // Tight, heavy well — particles orbit and fall in
              const force = 45 / (distSq * 0.5 + 2) * S;
              vx += dx * invDist * force * dt;
              vy += dy * invDist * force * dt;
              vz += dz * invDist * force * dt;
              // slight tangential kick → orbiting look
              vx += -dy * invDist * force * dt * 0.6;
              vy += dx * invDist * force * dt * 0.6;
              break;
            }
            case 'wave': {
              // Travelling ripple emanating from the hand's X position
              const phase = (px - handWorldX) * 0.35 - t * 4;
              vy += Math.sin(phase) * 1.6 * dt * S * (30 / (Math.abs(px - handWorldX) + 10));
              break;
            }
            case 'pinch': {
              // Condense into a tight ball; pinchStrength controls tightness
              const k = 0.5 + pinch * 2.5;
              vx += dx * k * dt * S;
              vy += dy * k * dt * S;
              vz += dz * k * dt * S;
              // extra damping near the core so the ball stays tight
              if (distSq < 30) { vx *= 0.9; vy *= 0.9; vz *= 0.9; }
              break;
            }
            case 'stretch': {
              if (g.handsPresent >= 2) {
                // Pull particles along the axis between the two hands
                const rx = px - sMidX, ry = py - sMidY;
                const along = rx * sAxisX + ry * sAxisY;
                const target = Math.sign(along) * sLen * 0.5;
                vx += (sMidX + sAxisX * target - px) * 1.2 * dt * S;
                vy += (sMidY + sAxisY * target - py) * 1.2 * dt * S;
              }
              break;
            }
          }
        }

        // Spring toward base shape (weakened while a gesture is active,
        // so gestures visibly "win" against the home shape)
        const spring = 0.0025 * (1 - S * 0.7) * dt60;
        vx += (bp[ix] - px) * spring;
        vy += (bp[iy] - py) * spring;
        vz += (bp[iz] - pz) * spring;

        // Damping — pow() form is frame-rate independent
        const damp = Math.pow(0.96, dt60);
        vx *= damp; vy *= damp; vz *= damp;

        px += vx * dt60; py += vy * dt60; pz += vz * dt60;

        // Wrap boundaries
        if (px > BOUNDS) px = -BOUNDS; else if (px < -BOUNDS) px = BOUNDS;
        if (py > BOUNDS) py = -BOUNDS; else if (py < -BOUNDS) py = BOUNDS;
        if (pz > BOUNDS) pz = -BOUNDS; else if (pz < -BOUNDS) pz = BOUNDS;

        pos[ix] = px; pos[iy] = py; pos[iz] = pz;
        vel[ix] = vx; vel[iy] = vy; vel[iz] = vz;
      }

      geometry.attributes.position.needsUpdate = true;

      three.points.rotation.y += 0.0009 * dt60;
      three.points.rotation.x = Math.sin(three.time * 0.05) * 0.05;

      // ── Adaptive quality: trade particle count for a stable frame rate ──
      const nowMs = performance.now();
      if (nowMs - lastAdaptAt >= ADAPT_INTERVAL_MS) {
        if (lastAdaptAt > 0) { // skip the very first tick (no data yet)
          const n = activeCountRef.current;
          if (fpsEMA < 42 && n > MIN_PARTICLES) {
            setActiveCount(n * 0.75);
          } else if (fpsEMA > 57 && n < targetCount) {
            setActiveCount(Math.min(targetCount, n * 1.2));
          }
        }
        lastAdaptAt = nowMs;
      }

      // ── Report engine stats to the HUD (~2×/s, no re-render storms) ────
      if (nowMs - lastStatsAt >= STATS_INTERVAL_MS) {
        lastStatsAt = nowMs;
        onStatsRef.current?.({
          fps: Math.max(0, Math.round(fpsEMA)),
          particles: activeCountRef.current,
          shape: SHAPE_LABELS[SHAPES[stateRef.current.shapeIndex]],
          palette: PALETTE_NAMES[stateRef.current.paletteIndex] ?? '—',
        });
      }

      renderer.render(scene, camera);
    }
    animate();

    return () => {
      const three = threeRef.current;
      if (three) cancelAnimationFrame(three.animId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('mousemove', onMove);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('touchstart', onTouchStart);
      renderer.domElement.removeEventListener('touchmove', onTouchMove);
      renderer.domElement.removeEventListener('touchend', onTouchEnd);
      renderer.domElement.removeEventListener('touchcancel', onTouchEnd);
      renderer.dispose();
      renderer.forceContextLoss();
      geometry.dispose();
      material.dispose();
      if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement);
      threeRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Public handles ─────────────────────────────────────────────────────────

  const triggerBurst = useCallback((worldX: number, worldY: number) => {
    const pos = positions.current;
    const vel = velocities.current;
    const count = activeCountRef.current;
    for (let n = 0; n < 150; n++) {
      const i = Math.floor(Math.random() * count);
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(0.3, 1.2);
      pos[i * 3] = worldX + randRange(-0.5, 0.5);
      pos[i * 3 + 1] = worldY + randRange(-0.5, 0.5);
      pos[i * 3 + 2] = randRange(-2, 2);
      vel[i * 3] = Math.cos(angle) * speed;
      vel[i * 3 + 1] = Math.sin(angle) * speed;
      vel[i * 3 + 2] = randRange(-0.3, 0.3);
    }
  }, []);

  const triggerShockwave = useCallback((worldX: number, worldY: number) => {
    const pos = positions.current;
    const vel = velocities.current;
    const count = activeCountRef.current;
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      const dx = pos[ix] - worldX;
      const dy = pos[ix + 1] - worldY;
      const dz = pos[ix + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 2;
      const force = Math.min(320 / (d * d), 8); // strong core, fast falloff
      vel[ix] += (dx / d) * force;
      vel[ix + 1] += (dy / d) * force;
      vel[ix + 2] += (dz / d) * force;
    }
  }, []);

  const cycleColor = useCallback(() => {
    stateRef.current.paletteIndex =
      (stateRef.current.paletteIndex + 1) % COLOR_PALETTES.length;
    applyPalette(stateRef.current.paletteIndex);
    if (threeRef.current) {
      threeRef.current.geometry.attributes.color.needsUpdate = true;
    }
  }, [applyPalette]);

  const cycleShape = useCallback(() => {
    stateRef.current.shapeIndex =
      (stateRef.current.shapeIndex + 1) % SHAPES.length;
    applyShape(SHAPES[stateRef.current.shapeIndex]);
    if (threeRef.current) {
      threeRef.current.geometry.attributes.position.needsUpdate = true;
    }
  }, [applyShape]);

  const reset = useCallback(() => {
    stateRef.current.paletteIndex = 0;
    stateRef.current.shapeIndex = 0;
    stateRef.current.sizeMultiplier = 1.0;
    initParticles();
    if (threeRef.current) {
      const { geometry, camera, points } = threeRef.current;
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
      geometry.attributes.size.needsUpdate = true;
      geometry.setDrawRange(0, targetCountRef.current);
      activeCountRef.current = targetCountRef.current;
      camera.position.set(0, 0, 55);
      points.rotation.set(0, 0, 0);
    }
  }, [initParticles]);

  const scaleSize = useCallback((factor: number) => {
    const state = stateRef.current;
    state.sizeMultiplier = Math.min(4.0, Math.max(0.2, state.sizeMultiplier * factor));
    const sz = sizes.current;
    const bsz = baseSizes.current;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      sz[i] = bsz[i] * state.sizeMultiplier;
    }
    if (threeRef.current) {
      threeRef.current.geometry.attributes.size.needsUpdate = true;
    }
  }, []);

  const zoomCamera = useCallback((delta: number) => {
    const three = threeRef.current;
    if (!three) return;
    three.camera.position.z = THREE.MathUtils.clamp(
      three.camera.position.z + delta,
      ZOOM_MIN,
      ZOOM_MAX,
    );
  }, []);

  const setCamBg = useCallback((enabled: boolean) => {
    const three = threeRef.current;
    if (!three) return;
    // Remove fog when camera is bg so it doesn't paint a dark haze over the feed.
    // Keep it for the normal dark-space look when cam bg is off.
    three.scene.fog = enabled ? null : new THREE.FogExp2(0x000005, 0.02);
    // Make the canvas element itself transparent so the video div behind shows through.
    three.renderer.domElement.style.background = enabled ? 'transparent' : '';
  }, []);

  return {
    triggerBurst,
    triggerShockwave,
    cycleColor,
    cycleShape,
    reset,
    scaleSize,
    zoomCamera,
    setCamBg,
  };
}
