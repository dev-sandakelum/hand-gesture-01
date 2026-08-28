// ─── Particle shape generators & colour palettes ───────────────────────────

export type ShapeName = 'sphere' | 'torus' | 'cube' | 'galaxy';

export const SHAPES: ShapeName[] = ['sphere', 'torus', 'cube', 'galaxy'];

/** RGB triplets, each channel in [0, 1] */
export type RGBTriplet = [number, number, number];

export const COLOR_PALETTES: RGBTriplet[][] = [
  [[0.48, 0.97, 1.0], [0.2, 0.6, 1.0], [0.7, 0.3, 1.0]],  // cyan / blue / purple
  [[1.0, 0.35, 0.5], [1.0, 0.6, 0.2], [1.0, 0.85, 0.3]],  // fire
  [[0.3, 1.0, 0.5], [0.1, 0.8, 0.6], [0.6, 1.0, 0.3]],    // matrix green
  [[1.0, 0.4, 0.9], [0.6, 0.3, 1.0], [0.3, 0.7, 1.0]],    // magenta / violet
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
  }
}
