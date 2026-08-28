'use client';

import { useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import {
  COLOR_PALETTES,
  SHAPES,
  ShapeName,
  randRange,
  shapePosition,
} from '@/lib/particleShapes';

export const MAX_PARTICLES = 6000;
const BOUNDS = 40;

export interface GestureInput {
  handsPresent: number;
  /** Raw normalised position written by MediaPipe, range ≈ [-1, 1] */
  handX: number;
  handY: number;
  /** Smoothed values — updated each frame inside the animation loop */
  smoothX: number;
  smoothY: number;
  mode: 'idle' | 'attract' | 'repel' | 'swirl';
}

export interface ParticleSystemHandles {
  triggerBurst: (worldX: number, worldY: number) => void;
  cycleColor: () => void;
  cycleShape: () => void;
  reset: () => void;
}

/** Initialises and drives the Three.js particle system inside `container`. */
export function useParticleSystem(
  containerRef: React.RefObject<HTMLDivElement | null>,
  gestureRef: React.RefObject<GestureInput>,
): ParticleSystemHandles {
  // Typed mutable refs so we can access them from callbacks without re-renders
  const stateRef = useRef({
    paletteIndex: 0,
    shapeIndex: 0,
  });

  // Flat typed arrays — allocated once
  const positions = useRef(new Float32Array(MAX_PARTICLES * 3));
  const velocities = useRef(new Float32Array(MAX_PARTICLES * 3));
  const colors = useRef(new Float32Array(MAX_PARTICLES * 3));
  const sizes = useRef(new Float32Array(MAX_PARTICLES));
  const basePos = useRef(new Float32Array(MAX_PARTICLES * 3));

  // Three.js objects we need to reach from callbacks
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
    for (let i = 0; i < MAX_PARTICLES; i++) {
      vel[i * 3] = randRange(-0.02, 0.02);
      vel[i * 3 + 1] = randRange(-0.02, 0.02);
      vel[i * 3 + 2] = randRange(-0.02, 0.02);
      sz[i] = randRange(0.6, 2.2);
    }
  }, [applyShape, applyPalette]);

  // ── scene bootstrap ────────────────────────────────────────────────────────

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Scene
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000005, 0.02);
    scene.add(new THREE.AmbientLight(0x404060, 1.2));

    // Camera
    const camera = new THREE.PerspectiveCamera(
      65,
      window.innerWidth / window.innerHeight,
      0.1,
      1000,
    );
    camera.position.set(0, 0, 55);

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    container.appendChild(renderer.domElement);

    // Geometry
    initParticles();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions.current, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors.current, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes.current, 1));

    // Shader material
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

    // Resize handler
    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    // Mouse drag / wheel fallback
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
      camera.position.z = THREE.MathUtils.clamp(camera.position.z + e.deltaY * 0.02, 15, 120);
    };
    renderer.domElement.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('mousemove', onMove);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    // Store refs
    const clock = new THREE.Clock();
    threeRef.current = { renderer, scene, camera, points, geometry, animId: 0, clock, time: 0 };

    // ── Animation loop ──────────────────────────────────────────────────────
    const pos = positions.current;
    const vel = velocities.current;
    const bp = basePos.current;

    function animate() {
      const three = threeRef.current!;
      three.animId = requestAnimationFrame(animate);

      const dt = Math.min(three.clock.getDelta(), 0.05);
      three.time += dt;

      const g = gestureRef.current!;
      // Smooth raw hand position to reduce jitter
      g.smoothX += (g.handX - g.smoothX) * 0.15;
      g.smoothY += (g.handY - g.smoothY) * 0.15;
      const handWorldX = g.smoothX * 30;
      const handWorldY = g.smoothY * 20;

      for (let i = 0; i < MAX_PARTICLES; i++) {
        const ix = i * 3, iy = i * 3 + 1, iz = i * 3 + 2;
        let px = pos[ix], py = pos[iy], pz = pos[iz];
        let vx = vel[ix], vy = vel[iy], vz = vel[iz];

        if (g.handsPresent > 0) {
          const dx = handWorldX - px;
          const dy = handWorldY - py;
          const dz = -pz;
          const distSq = dx * dx + dy * dy + dz * dz + 4;
          const invDist = 1 / Math.sqrt(distSq);

          if (g.mode === 'attract') {
            const force = 18 / distSq;
            vx += dx * invDist * force * dt;
            vy += dy * invDist * force * dt;
            vz += dz * invDist * force * dt * 0.3;
          } else if (g.mode === 'repel') {
            const force = 30 / distSq;
            vx -= dx * invDist * force * dt;
            vy -= dy * invDist * force * dt;
          } else if (g.mode === 'swirl') {
            const force = 10 / (distSq * 0.3 + 1);
            vx += -dy * invDist * force * dt * 4;
            vy += dx * invDist * force * dt * 4;
            vx += dx * invDist * 2 * dt;
            vy += dy * invDist * 2 * dt;
          }
        }

        // Spring toward base shape
        vx += (bp[ix] - px) * 0.0025;
        vy += (bp[iy] - py) * 0.0025;
        vz += (bp[iz] - pz) * 0.0025;

        // Damping
        vx *= 0.96; vy *= 0.96; vz *= 0.96;

        px += vx; py += vy; pz += vz;

        // Wrap boundaries
        if (px > BOUNDS) px = -BOUNDS; else if (px < -BOUNDS) px = BOUNDS;
        if (py > BOUNDS) py = -BOUNDS; else if (py < -BOUNDS) py = BOUNDS;
        if (pz > BOUNDS) pz = -BOUNDS; else if (pz < -BOUNDS) pz = BOUNDS;

        pos[ix] = px; pos[iy] = py; pos[iz] = pz;
        vel[ix] = vx; vel[iy] = vy; vel[iz] = vz;
      }

      geometry.attributes.position.needsUpdate = true;

      three.points.rotation.y += 0.0009;
      three.points.rotation.x = Math.sin(three.time * 0.05) * 0.05;

      renderer.render(scene, camera);
    }
    animate();

    // ── Cleanup ─────────────────────────────────────────────────────────────
    return () => {
      cancelAnimationFrame(threeRef.current!.animId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('mousemove', onMove);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.dispose();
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
    for (let n = 0; n < 150; n++) {
      const i = Math.floor(Math.random() * MAX_PARTICLES);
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
    initParticles();
    if (threeRef.current) {
      const { geometry, camera, points } = threeRef.current;
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
      geometry.attributes.size.needsUpdate = true;
      camera.position.set(0, 0, 55);
      points.rotation.set(0, 0, 0);
    }
  }, [initParticles]);

  return { triggerBurst, cycleColor, cycleShape, reset };
}
