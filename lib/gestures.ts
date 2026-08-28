// ─── Hand gesture classification helpers ───────────────────────────────────

export type GestureName = 'open' | 'fist' | 'neutral';

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

export interface GestureResult {
  gesture: GestureName;
  pinchDist: number;
  extendedCount: number;
}

function dist3(a: Landmark, b: Landmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Classify hand gesture from 21 MediaPipe landmark positions.
 *
 * Finger tip indices:  thumb=4, index=8, middle=12, ring=16, pinky=20
 * Finger MCP indices:  thumb=2, index=5, middle=9,  ring=13, pinky=17
 */
export function classifyGesture(landmarks: Landmark[]): GestureResult {
  const wrist = landmarks[0];
  const tipIds = [4, 8, 12, 16, 20];
  const mcpIds = [2, 5, 9, 13, 17];

  let extendedCount = 0;
  // Skip thumb (index 0) — use a simplified straight-line test for fingers 1-4
  for (let i = 1; i < tipIds.length; i++) {
    const tip = landmarks[tipIds[i]];
    const base = landmarks[mcpIds[i]];
    if (dist3(tip, wrist) > dist3(base, wrist) * 1.3) extendedCount++;
  }

  const pinchDist = dist3(landmarks[4], landmarks[8]);

  let gesture: GestureName = 'neutral';
  if (extendedCount >= 3) gesture = 'open';
  else if (extendedCount <= 1) gesture = 'fist';

  return { gesture, pinchDist, extendedCount };
}
