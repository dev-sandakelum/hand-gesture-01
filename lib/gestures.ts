// ─── Hand gesture classification + tracking (v3) ─────────────────────────────
  //
  // Drop-in upgrade for v2 — keeps the same exports (`classifyGesture`,
  // `GestureStabilizer`, `GestureResult`, `Landmark`) and adds a full
  // `GestureEngine` for motion gestures and continuous controls.
  //
  // Upgrades over v2:
  //  • Continuous per-finger "curl" scores (angle @ PIP + DIP + tip reach)
  //    instead of hard yes/no thresholds → far more robust at odd camera angles
  //  • Smarter thumb logic (spread vs. pinky-side + straightness + direction)
  //  • 4 new static gestures: 'pinch' 🤏, 'l' 👆+👍, 'spiderman' 🤟, 'four' 🖐(thumb in)
  //  • NEW GestureEngine with dynamic gestures:
  //      – swipeLeft / swipeRight / swipeUp / swipeDown
  //      – grab (open→fist) and release (fist→open)
  //      – pinch-drag with live dx/dy deltas
  //  • Continuous controls for driving particle params:
  //      – openness (0..1), pinch strength (0..1), hand roll angle (radians),
  //        smoothed palm position + velocity
  //  • Stabilizer v2: sticky output — holds the last confident gesture instead of
  //    flickering to 'neutral' between frames
  //  • Confidence score on every classification
  //
  // ── SUGGESTED ACTION MAP for the particle system ──────────────────────────────
  //   'open'        ✋  repel                    'fist'        ✊  attract
  //   'four'        🖐  (treat same as open,     'point'       ☝️  vortex / tornado
  //                     or: gravity wave)
  //   'peace'       ✌️  cycle shape              'three'       🖖  size down
  //   'shaka'       🤙  size up                  'rock'        🤘  cycle color
  //   'thumbsUp'    👍  burst                    'thumbsDown'  👎  reset
  //   'ok'          👌  toggle freeze            'l'           🔫  laser / beam mode
  //   'spiderman'   🤟  fireworks                'pinch'       🤏  grab & drag particles
  //   'neutral'         swirl
  //   swipe L/R         cycle scene / palette    swipe U/D        zoom in / out
  //   grab / release    clump / explode          roll             rotate the camera
  // ──────────────────────────────────────────────────────────────────────────────
  
  export type GestureName =
    | 'open'       // ✋ all fingers + thumb extended
    | 'four'       // 🖐 four fingers extended, thumb tucked
    | 'fist'       // ✊ everything curled
    | 'peace'      // ✌️ index + middle
    | 'three'      // 🖖 index + middle + ring
    | 'point'      // ☝️ index only
    | 'l'          // 🔫 thumb + index (L shape)
    | 'shaka'      // 🤙 thumb + pinky
    | 'rock'       // 🤘 index + pinky
    | 'spiderman'  // 🤟 thumb + index + pinky
    | 'thumbsUp'   // 👍 thumb up, fingers curled
    | 'thumbsDown' // 👎 thumb down, fingers curled
    | 'ok'         // 👌 thumb-index pinch + 3 fingers up
    | 'pinch'      // 🤏 thumb-index pinch, other fingers curled
    | 'neutral';   // anything else
  
  export interface Landmark {
    x: number;
    y: number;
    z?: number;
  }
  
  export interface GestureResult {
    gesture: GestureName;
    /** Thumb-tip ↔ index-tip distance, normalized by hand size (≈0.15 when pinching) */
    pinchDist: number;
    /** Raw pinch midpoint in normalized image coords */
    pinchX: number;
    pinchY: number;
    /** How many of the 4 non-thumb fingers are extended */
    extendedCount: number;
    /** Per-finger extended flags [thumb, index, middle, ring, pinky] */
    extended: [boolean, boolean, boolean, boolean, boolean];
    /** Wrist→middle-MCP distance — useful as a hand-size reference */
    handScale: number;
  
    // ── v3 additions ──
    /** 0..1 — how decisive the finger states were (higher = trust it more) */
    confidence: number;
    /** Per-finger curl amount, 0 = fully extended, 1 = fully curled */
    curls: [number, number, number, number, number];
    /** 0 = closed fist … 1 = fully open hand (continuous!) */
    openness: number;
    /** Hand roll in radians: 0 = fingers straight up, +/‑ = tilted (image coords) */
    roll: number;
    /** Palm center in normalized image coords */
    palmX: number;
    palmY: number;
    /** True when thumb & index tips are touching */
    isPinching: boolean;
  }
  
  // ─── Math helpers ─────────────────────────────────────────────────────────────
  
  function dist3(a: Landmark, b: Landmark): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = (a.z ?? 0) - (b.z ?? 0);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  
  /** Angle (radians) at point b formed by segments b→a and b→c */
  function angleAt(a: Landmark, b: Landmark, c: Landmark): number {
    const v1x = a.x - b.x, v1y = a.y - b.y, v1z = (a.z ?? 0) - (b.z ?? 0);
    const v2x = c.x - b.x, v2y = c.y - b.y, v2z = (c.z ?? 0) - (b.z ?? 0);
    const dot = v1x * v2x + v1y * v2y + v1z * v2z;
    const m1 = Math.sqrt(v1x * v1x + v1y * v1y + v1z * v1z);
    const m2 = Math.sqrt(v2x * v2x + v2y * v2y + v2z * v2z);
    if (m1 === 0 || m2 === 0) return Math.PI;
    return Math.acos(Math.min(1, Math.max(-1, dot / (m1 * m2))));
  }
  
  function clamp(v: number, lo: number, hi: number): number {
    return v < lo ? lo : v > hi ? hi : v;
  }
  
  const RAD = Math.PI / 180;
  
  // ─── Static gesture classification ───────────────────────────────────────────
  
  /**
   * Classify hand gesture from 21 MediaPipe landmark positions.
   *
   * Landmark indices:
   *   wrist=0
   *   thumb:  CMC=1  MCP=2  IP=3   tip=4
   *   index:  MCP=5  PIP=6  DIP=7  tip=8
   *   middle: MCP=9  PIP=10 DIP=11 tip=12
   *   ring:   MCP=13 PIP=14 DIP=15 tip=16
   *   pinky:  MCP=17 PIP=18 DIP=19 tip=20
   */
  export function classifyGesture(landmarks: Landmark[]): GestureResult {
    const wrist = landmarks[0];
  
    // Hand-size reference: wrist → middle-finger MCP. Everything is normalized
    // by this so thresholds are independent of distance to the camera.
    const handScale = Math.max(dist3(wrist, landmarks[9]), 1e-6);
  
    const tipIds = [8, 12, 16, 20];
    const dipIds = [7, 11, 15, 19];
    const pipIds = [6, 10, 14, 18];
    const mcpIds = [5, 9, 13, 17];
  
    // Continuous extension score per finger (0 = curled, 1 = extended).
    // Blends joint straightness (PIP + DIP angles) with tip reach past the PIP.
    // Much more tolerant of odd camera angles than a single hard threshold.
    const fingerScores: number[] = tipIds.map((tip, i) => {
      const mcp = landmarks[mcpIds[i]];
      const pip = landmarks[pipIds[i]];
      const dip = landmarks[dipIds[i]];
      const tipL = landmarks[tip];
  
      const anglePip = angleAt(mcp, pip, tipL);
      const angleDip = angleAt(pip, dip, tipL);
      const straight =
        clamp((anglePip - 100 * RAD) / (70 * RAD), 0, 1) * 0.7 +
        clamp((angleDip - 100 * RAD) / (70 * RAD), 0, 1) * 0.3;
  
      const tipD = dist3(tipL, wrist);
      const pipD = Math.max(dist3(pip, wrist), 1e-6);
      const reach = clamp((tipD / pipD - 1.0) / 0.3, 0, 1);
  
      return 0.55 * straight + 0.45 * reach;
    });
  
    const fingerExtended = fingerScores.map((s) => s >= 0.55);
  
    // ── Thumb ──
    // Extended = spread away from the pinky side of the palm, fairly straight,
    // and the tip is farther out than the IP joint (pointing away, not across).
    const spread = dist3(landmarks[4], landmarks[17]) / handScale;   // tip ↔ pinky MCP
    const spreadIp = dist3(landmarks[3], landmarks[17]) / handScale; // IP  ↔ pinky MCP
    const thumbAngle = angleAt(landmarks[2], landmarks[3], landmarks[4]);
    const thumbStraight = thumbAngle > 135 * RAD;
    const pointingOut = spread > spreadIp + 0.05;
    const thumbExtended = thumbStraight && pointingOut && spread > 1.25;
    const thumbScore = clamp((spread - 0.8) / 0.8, 0, 1) * (thumbStraight ? 1 : 0.6);
  
    const extended: [boolean, boolean, boolean, boolean, boolean] = [
      thumbExtended,
      fingerExtended[0],
      fingerExtended[1],
      fingerExtended[2],
      fingerExtended[3],
    ];
  
    const [thumb, index, middle, ring, pinky] = extended;
    const extendedCount = fingerExtended.filter(Boolean).length;
  
    const curls: [number, number, number, number, number] = [
      clamp(1 - thumbScore, 0, 1),
      clamp(1 - fingerScores[0], 0, 1),
      clamp(1 - fingerScores[1], 0, 1),
      clamp(1 - fingerScores[2], 0, 1),
      clamp(1 - fingerScores[3], 0, 1),
    ];
    const openness = clamp(
      (fingerScores[0] + fingerScores[1] + fingerScores[2] + fingerScores[3]) / 4,
      0,
      1,
    );
  
    // Normalized pinch distance + midpoint
    const pinchDist = dist3(landmarks[4], landmarks[8]) / handScale;
    const pinchX = (landmarks[4].x + landmarks[8].x) / 2;
    const pinchY = (landmarks[4].y + landmarks[8].y) / 2;
    const isPinching = pinchDist < 0.32;
  
    // Thumb direction (for thumbs up/down): vector from thumb MCP → tip.
    // In image coords, y grows downward, so "up" means dy < 0.
    const thumbDy = landmarks[4].y - landmarks[2].y;
    const thumbDx = landmarks[4].x - landmarks[2].x;
    const thumbVertical = Math.abs(thumbDy) > Math.abs(thumbDx) * 1.15;
    const thumbLen = dist3(landmarks[4], landmarks[2]) / handScale;
  
    // Palm center + roll
    const palmIds = [0, 5, 9, 13, 17];
    let palmX = 0, palmY = 0;
    for (const id of palmIds) { palmX += landmarks[id].x; palmY += landmarks[id].y; }
    palmX /= palmIds.length;
    palmY /= palmIds.length;
    // 0 when fingers point up; positive/negative when tilted (image coords).
    // Note: if you mirror the video for display, negate this for on-screen use.
    const roll = Math.atan2(landmarks[9].x - wrist.x, -(landmarks[9].y - wrist.y));
  
    // ── Decision tree (most specific first) ──
    let gesture: GestureName = 'neutral';
  
    if (isPinching && middle && ring && pinky) {
      // 👌 OK: thumb+index pinched, other three fingers up
      gesture = 'ok';
    } else if (
      extendedCount === 0 &&
      thumbStraight &&
      thumbVertical &&
      thumbLen > 0.55 &&
      !isPinching
    ) {
      // 👍 / 👎: only thumb out, clearly vertical
      gesture = thumbDy < 0 ? 'thumbsUp' : 'thumbsDown';
    } else if (isPinching && !middle && !ring && !pinky && fingerScores[0] > 0.3) {
      // 🤏 precision pinch: thumb+index touching, others curled.
      // The fingerScores[0] guard keeps a closed fist (where the thumb also
      // rests near the index) from being misread as a pinch.
      gesture = 'pinch';
    } else if (extendedCount === 4) {
      gesture = thumb ? 'open' : 'four';
    } else if (extendedCount === 0 && !thumb) {
      gesture = 'fist';
    } else if (thumb && !index && !middle && !ring && pinky) {
      gesture = 'shaka';
    } else if (thumb && index && !middle && !ring && pinky) {
      gesture = 'spiderman';
    } else if (!thumb && index && !middle && !ring && pinky) {
      gesture = 'rock';
    } else if (thumb && index && !middle && !ring && !pinky) {
      gesture = 'l';
    } else if (index && middle && !ring && !pinky) {
      gesture = 'peace';
    } else if (index && middle && ring && !pinky) {
      gesture = 'three';
    } else if (index && !middle && !ring && !pinky) {
      gesture = 'point';
    }
  
    // Confidence: how far each finger's score sits from the 0.5 decision
    // boundary. ~1 = crisp pose, ~0 = ambiguous (stabilizer will sort it out).
    const confidence =
      fingerScores.reduce((acc, s) => acc + Math.abs(s - 0.55) * 2, 0) /
      fingerScores.length;
  
    return {
      gesture,
      pinchDist,
      pinchX,
      pinchY,
      extendedCount,
      extended,
      handScale,
      confidence: clamp(confidence, 0, 1),
      curls,
      openness,
      roll,
      palmX,
      palmY,
      isPinching,
    };
  }
  
  // ─── Temporal stabilizer (v2) ────────────────────────────────────────────────
  //
  // A gesture only becomes "stable" once it wins a majority vote over the last
  // `windowSize` frames. v2 is *sticky*: when no gesture has enough votes yet
  // (e.g. during a transition), it keeps returning the previous stable gesture
  // instead of flickering to 'neutral'. That flicker was the #1 remaining cause
  // of unreliable-feeling controls in v2.
  
  export class GestureStabilizer {
    private history: GestureName[] = [];
    private lastStable: GestureName = 'neutral';
  
    constructor(
      private windowSize = 6,
      private requiredVotes = 4,
      /** Hold the last stable gesture during ambiguous transitions */
      private sticky = true,
    ) {}
  
    /** Push the latest raw gesture; returns the current stable gesture. */
    push(gesture: GestureName): GestureName {
      this.history.push(gesture);
      if (this.history.length > this.windowSize) this.history.shift();
  
      const counts = new Map<GestureName, number>();
      for (const g of this.history) counts.set(g, (counts.get(g) ?? 0) + 1);
  
      let best: GestureName = 'neutral';
      let bestCount = 0;
      for (const [g, c] of counts) {
        if (c > bestCount) { best = g; bestCount = c; }
      }
  
      if (bestCount >= this.requiredVotes) {
        this.lastStable = best;
        return best;
      }
      return this.sticky ? this.lastStable : 'neutral';
    }
  
    reset() {
      this.history = [];
      this.lastStable = 'neutral';
    }
  }
  
  // ─── GestureEngine: motion gestures + continuous controls ───────────────────
  //
  // Feed it landmarks once per frame; it layers on top of classifyGesture:
  //   • stabilized gesture + start/end events + hold duration
  //   • swipe left/right/up/down detection (velocity-based, camera-distance safe)
  //   • grab (open→fist) and release (fist→open) events
  //   • pinch state with hysteresis + drag deltas (for dragging particles around)
  //   • smoothed palm position & velocity
  //
  // Usage:
  //   const engine = new GestureEngine();
  //   // each frame, when a hand is detected:
  //   const frame = engine.update(landmarks, performance.now());
  //   for (const ev of frame.events) { ... }        // one-shot triggers
  //   applyForce(frame.gesture, frame.palm, ...);   // continuous state
  //   // when the hand is lost:
  //   engine.reset();
  //
  // Multi-hand: create one GestureEngine per tracked hand.
  //
  // NOTE on directions: swipes are reported in *image* coordinates. If you
  // mirror the video for display (selfie view), swap 'left' ↔ 'right'.
  
  export type SwipeDirection = 'left' | 'right' | 'up' | 'down';
  
  export interface GestureEvent {
    type:
      | 'gestureStart' // stable gesture changed to `gesture`
      | 'gestureEnd'   // stable gesture `gesture` just ended
      | 'swipe'        // quick hand flick; see `direction`
      | 'grab'         // open/four → fist
      | 'release'      // fist → open/four
      | 'pinchStart'   // thumb+index closed
      | 'pinchEnd';    // thumb+index opened
    gesture?: GestureName;
    direction?: SwipeDirection;
    /** Position where the event happened (normalized image coords) */
    x?: number;
    y?: number;
    t: number;
  }
  
  export interface PinchState {
    active: boolean;
    /** 0 = fingers apart … 1 = fully pinched (continuous) */
    strength: number;
    /** Current pinch midpoint (normalized image coords) */
    x: number;
    y: number;
    /** Drag delta since the pinch started (normalized image coords) */
    dx: number;
    dy: number;
  }
  
  export interface EngineFrame {
    /** Raw single-frame classification (with all continuous values) */
    raw: GestureResult;
    /** Jitter-free stabilized gesture — use this one for actions */
    gesture: GestureName;
    /** True on the exact frame the stable gesture changed */
    justStarted: boolean;
    /** How long the current stable gesture has been held (ms) */
    heldMs: number;
    /** Smoothed palm center + velocity (image units / second) */
    palm: { x: number; y: number; vx: number; vy: number };
    /** Hand roll angle in radians (see GestureResult.roll) */
    roll: number;
    /** 0 = fist … 1 = open (smoothed) — great for continuous particle params */
    openness: number;
    pinch: PinchState;
    /** Swipe fired this frame, if any */
    swipe: SwipeDirection | null;
    /** One-shot events fired this frame (fire discrete actions off these!) */
    events: GestureEvent[];
  }
  
  export interface EngineOptions {
    /** Pinch engages below this normalized distance (default 0.30) */
    pinchOn?: number;
    /** Pinch releases above this (hysteresis, default 0.42) */
    pinchOff?: number;
    /** Min swipe speed in hand-widths per second (default 5.5) */
    swipeSpeed?: number;
    /** Min swipe travel in hand-widths within the look-back window (default 0.9) */
    swipeMinDisp?: number;
    /** Dominant axis must beat the other by this ratio (default 1.5) */
    swipeAxisRatio?: number;
    /** Ignore further swipes for this long after one fires (default 450 ms) */
    swipeCooldownMs?: number;
    /** Position smoothing time constant (default 60 ms) */
    smoothTauMs?: number;
    /** Stabilizer window (default 6 frames) */
    windowSize?: number;
    /** Stabilizer votes needed (default 4) */
    requiredVotes?: number;
  }
  
  interface PosSample { t: number; x: number; y: number; scale: number }
  
  export class GestureEngine {
    private opts: Required<EngineOptions>;
    private stabilizer: GestureStabilizer;
  
    private lastT: number | null = null;
    private smX = 0; private smY = 0;
    private vX = 0; private vY = 0;
    private smOpen = 0;
    private posHistory: PosSample[] = [];
    private lastSwipeT = -1e9;
  
    private stableGesture: GestureName = 'neutral';
    private stableSinceT = 0;
  
    private pinchActive = false;
    private pinchOriginX = 0;
    private pinchOriginY = 0;
    /** True until the first update() after a reset() — used to re-anchor hold timing */
    private fresh = true;
  
    constructor(options: EngineOptions = {}) {
      this.opts = {
        pinchOn: options.pinchOn ?? 0.30,
        pinchOff: options.pinchOff ?? 0.42,
        swipeSpeed: options.swipeSpeed ?? 5.5,
        swipeMinDisp: options.swipeMinDisp ?? 0.9,
        swipeAxisRatio: options.swipeAxisRatio ?? 1.5,
        swipeCooldownMs: options.swipeCooldownMs ?? 450,
        smoothTauMs: options.smoothTauMs ?? 60,
        windowSize: options.windowSize ?? 6,
        requiredVotes: options.requiredVotes ?? 4,
      };
      this.stabilizer = new GestureStabilizer(
        this.opts.windowSize,
        this.opts.requiredVotes,
        true,
      );
    }
  
    /** Call once per frame with the 21 landmarks of one hand. */
    update(landmarks: Landmark[], tMs?: number): EngineFrame {
      const t = tMs ?? Date.now();
      const raw = classifyGesture(landmarks);
      const events: GestureEvent[] = [];
  
      // ── Smoothing ──
      const dt = this.lastT === null ? 16 : clamp(t - this.lastT, 1, 100);
      const alpha = 1 - Math.exp(-dt / this.opts.smoothTauMs);
      if (this.lastT === null) {
        this.smX = raw.palmX; this.smY = raw.palmY;
        this.smOpen = raw.openness;
      } else {
        const prevX = this.smX, prevY = this.smY;
        this.smX += (raw.palmX - this.smX) * alpha;
        this.smY += (raw.palmY - this.smY) * alpha;
        const instVx = (this.smX - prevX) / (dt / 1000);
        const instVy = (this.smY - prevY) / (dt / 1000);
        this.vX += (instVx - this.vX) * alpha;
        this.vY += (instVy - this.vY) * alpha;
        this.smOpen += (raw.openness - this.smOpen) * alpha;
      }
      this.lastT = t;
  
      // ── Swipe detection (normalized by hand size → distance-independent) ──
      this.posHistory.push({ t, x: raw.palmX, y: raw.palmY, scale: raw.handScale });
      while (this.posHistory.length > 0 && t - this.posHistory[0].t > 350) {
        this.posHistory.shift();
      }
      let swipe: SwipeDirection | null = null;
      if (t - this.lastSwipeT > this.opts.swipeCooldownMs) {
        // Compare against the sample closest to 180 ms ago
        let ref: PosSample | null = null;
        for (const s of this.posHistory) {
          if (t - s.t <= 220) { ref = s; break; }
        }
        if (ref && t - ref.t >= 80) {
          const scale = Math.max((ref.scale + raw.handScale) / 2, 1e-6);
          const dx = (raw.palmX - ref.x) / scale;
          const dy = (raw.palmY - ref.y) / scale;
          const elapsed = (t - ref.t) / 1000;
          const dispX = Math.abs(dx), dispY = Math.abs(dy);
          const disp = Math.max(dispX, dispY);
          const speed = disp / elapsed;
          if (speed >= this.opts.swipeSpeed && disp >= this.opts.swipeMinDisp) {
            if (dispX > dispY * this.opts.swipeAxisRatio) {
              swipe = dx > 0 ? 'right' : 'left';
            } else if (dispY > dispX * this.opts.swipeAxisRatio) {
              swipe = dy > 0 ? 'down' : 'up';
            }
            if (swipe) {
              this.lastSwipeT = t;
              events.push({ type: 'swipe', direction: swipe, x: raw.palmX, y: raw.palmY, t });
            }
          }
        }
      }
  
      // ── Stable gesture + start/end/grab/release events ──
      const stable = this.stabilizer.push(raw.gesture);
      let justStarted = false;
      if (this.fresh) {
        // First frame after reset(): anchor hold timing to now instead of
        // leaking a stale stableSinceT from a previous detection session.
        this.stableSinceT = t;
        this.fresh = false;
      }
      if (stable !== this.stableGesture) {
        const prev = this.stableGesture;
        events.push({ type: 'gestureEnd', gesture: prev, x: raw.palmX, y: raw.palmY, t });
        events.push({ type: 'gestureStart', gesture: stable, x: raw.palmX, y: raw.palmY, t });
        const wasOpen = prev === 'open' || prev === 'four';
        const isOpen = stable === 'open' || stable === 'four';
        if (wasOpen && stable === 'fist') {
          events.push({ type: 'grab', x: raw.palmX, y: raw.palmY, t });
        } else if (prev === 'fist' && isOpen) {
          events.push({ type: 'release', x: raw.palmX, y: raw.palmY, t });
        }
        this.stableGesture = stable;
        this.stableSinceT = t;
        justStarted = true;
      }
  
      // ── Pinch with hysteresis + drag ──
      if (!this.pinchActive && raw.pinchDist < this.opts.pinchOn) {
        this.pinchActive = true;
        this.pinchOriginX = raw.pinchX;
        this.pinchOriginY = raw.pinchY;
        events.push({ type: 'pinchStart', x: raw.pinchX, y: raw.pinchY, t });
      } else if (this.pinchActive && raw.pinchDist > this.opts.pinchOff) {
        this.pinchActive = false;
        events.push({ type: 'pinchEnd', x: raw.pinchX, y: raw.pinchY, t });
      }
      const pinch: PinchState = {
        active: this.pinchActive,
        strength: clamp((0.5 - raw.pinchDist) / (0.5 - 0.12), 0, 1),
        x: raw.pinchX,
        y: raw.pinchY,
        dx: this.pinchActive ? raw.pinchX - this.pinchOriginX : 0,
        dy: this.pinchActive ? raw.pinchY - this.pinchOriginY : 0,
      };
  
      return {
        raw,
        gesture: stable,
        justStarted,
        heldMs: t - this.stableSinceT,
        palm: { x: this.smX, y: this.smY, vx: this.vX, vy: this.vY },
        roll: raw.roll,
        openness: this.smOpen,
        pinch,
        swipe,
        events,
      };
    }
  
    /** Call when the hand is lost (no detection this frame). */
    reset() {
      this.stabilizer.reset();
      this.lastT = null;
      this.posHistory = [];
      this.vX = 0;
      this.vY = 0;
      this.smOpen = 0;
      this.lastSwipeT = -1e9;
      if (this.pinchActive) this.pinchActive = false;
      this.stableGesture = 'neutral';
      this.fresh = true;
    }
  }
  