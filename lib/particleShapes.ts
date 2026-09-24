// ─── Particle shape generators & colour palettes (v2) ───────────────────────
  // New shapes: heart, helix (DNA), wave, saturn
  
  export type ShapeName =
    | 'sphere'
    | 'torus'
    | 'cube'
    | 'galaxy'
    | 'heart'
    | 'helix'
    | 'wave'
    | 'saturn';
  
  export const SHAPES: ShapeName[] = [
    'sphere', 'torus', 'cube', 'galaxy', 'heart', 'helix', 'wave', 'saturn',
  ];
  
  /** RGB triplets, each channel in [0, 1] */
  export type RGBTriplet = [number, number, number];
  
  export const COLOR_PALETTES: RGBTriplet[][] = [
    [[0.48, 0.97, 1.0], [0.2, 0.6, 1.0], [0.7, 0.3, 1.0]],  // cyan / blue / purple
    [[1.0, 0.35, 0.5], [1.0, 0.6, 0.2], [1.0, 0.85, 0.3]],  // fire
    [[0.3, 1.0, 0.5], [0.1, 0.8, 0.6], [0.6, 1.0, 0.3]],    // matrix green
    [[1.0, 0.4, 0.9], [0.6, 0.3, 1.0], [0.3, 0.7, 1.0]],    // magenta / violet
    [[1.0, 0.85, 0.6], [1.0, 0.65, 0.3], [0.9, 0.4, 0.7]],  // sunset
    [[0.8, 0.9, 1.0], [0.55, 0.7, 1.0], [1.0, 1.0, 1.0]],   // ice / starlight
  ];
  
  export function randRange(a: number, b: number): number {
    return a + Math.random() * (b - a);
  }
  
  export function shapePosition(shape: ShapeName): [number, number, number] {
    switch (shape) {
      case 'sphere': {
        const phi = Math.acos(2 * Math.random() - 1);
        const theta = Math.random() * Math.PI * 2;
        const r = 18 + Math.random() * 4;
        return [
          r * Math.sin(phi) * Math.cos(theta),
          r * Math.sin(phi) * Math.sin(theta),
          r * Math.cos(phi),
        ];
      }
      case 'torus': {
        const u = Math.random() * Math.PI * 2;
        const v = Math.random() * Math.PI * 2;
        const R = 16, r2 = 6;
        return [
          (R + r2 * Math.cos(v)) * Math.cos(u),
          (R + r2 * Math.cos(v)) * Math.sin(u),
          r2 * Math.sin(v),
        ];
      }
      case 'cube': {
        return [randRange(-16, 16), randRange(-16, 16), randRange(-16, 16)];
      }
      case 'galaxy': {
        const arm = Math.floor(Math.random() * 3);
        const armAngle = (arm / 3) * Math.PI * 2;
        const r = Math.random() * 22;
        const spin = r * 0.35 + armAngle;
        const spread = randRange(-2, 2);
        return [
          Math.cos(spin) * r + spread,
          randRange(-2, 2),
          Math.sin(spin) * r + spread,
        ];
      }
      case 'heart': {
        // Classic parametric heart curve, extruded with jitter into 3D
        const t = Math.random() * Math.PI * 2;
        const s = 1.15;
        const x = s * 16 * Math.pow(Math.sin(t), 3);
        const y = s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        // Fill the interior a little, not just the outline
        const fill = Math.pow(Math.random(), 0.4);
        return [x * fill, y * fill, randRange(-3, 3)];
      }
      case 'helix': {
        // Double helix (DNA) with occasional "rungs"
        const strand = Math.random() < 0.5 ? 0 : Math.PI;
        const t = randRange(-Math.PI * 3, Math.PI * 3);
        const r = 8;
        if (Math.random() < 0.12) {
          // rung connecting the strands
          const k = Math.random();
          const a = t + 0, b = t + Math.PI;
          return [
            r * Math.cos(a) * (1 - k) + r * Math.cos(b) * k,
            t * 2.2,
            r * Math.sin(a) * (1 - k) + r * Math.sin(b) * k,
          ];
        }
        return [
          r * Math.cos(t + strand) + randRange(-0.6, 0.6),
          t * 2.2,
          r * Math.sin(t + strand) + randRange(-0.6, 0.6),
        ];
      }
      case 'wave': {
        // Rippling sine sheet
        const x = randRange(-24, 24);
        const z = randRange(-24, 24);
        const d = Math.sqrt(x * x + z * z);
        const y = Math.sin(d * 0.45) * 6 + randRange(-0.5, 0.5);
        return [x, y, z];
      }
      case 'saturn': {
        if (Math.random() < 0.55) {
          // planet body
          const phi = Math.acos(2 * Math.random() - 1);
          const theta = Math.random() * Math.PI * 2;
          const r = 10 + Math.random() * 1.5;
          return [
            r * Math.sin(phi) * Math.cos(theta),
            r * Math.cos(phi),
            r * Math.sin(phi) * Math.sin(theta),
          ];
        }
        // rings (flat, tilted slightly via jitter)
        const theta = Math.random() * Math.PI * 2;
        const r = randRange(14, 22);
        return [Math.cos(theta) * r, randRange(-0.6, 0.6), Math.sin(theta) * r];
      }
    }
  }