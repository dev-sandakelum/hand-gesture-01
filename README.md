# ✨ Hand Gesture Particle System

A real-time, webcam-controlled 3D particle playground built with **Next.js 16**, **Three.js** and **MediaPipe Hands**. Control gravity, vortices, shockwaves and more with 15 recognised hand gestures — including two-hand stretching, swipe controls and motion events.

## Features

- 🖐️ **Two-hand tracking** with per-hand gesture engines (stable slot assignment via handedness)
- 🌀 **9 particle shapes** — sphere, torus, cube, galaxy, heart, helix, wave, saturn, butterfly
- 🎨 **8 colour palettes** — Nebula, Fire, Matrix, Magenta, Sunset, Ice, Aurora, Rainbow
- ⚡ **Adaptive quality** — the engine scales the particle budget (2.5k–8k) to hold a stable frame rate on any device
- 📊 **Live HUD** — FPS, particle count, detected hands, current shape & palette
- 🧲 **Rich physics modes** — attract, repel, swirl, vortex, gravity well, wave, pinch-condense, two-hand stretch and shockwaves
- 🖱️ **Mouse + touch + keyboard fallbacks** — rotate (drag / one finger), zoom (wheel / pinch / `+` `−`), shortcuts for every action
- 📷 **Camera background mode** and cross-browser fullscreen (incl. Safari/iOS)
- 🛡️ **Robust by design** — pinned MediaPipe version, init watchdog with retry UI, full camera/inference teardown on unmount, frame-rate-independent physics (identical feel at 30–144 Hz)

## Getting started

```bash
npm install
npm run dev
```

Open <http://localhost:3000>, allow camera access and raise a hand.

> **Note:** the camera API requires a secure context — use `localhost` or HTTPS in production.

### Other scripts

```bash
npm run build      # production build
npm run start      # serve the production build
npm run lint       # ESLint (next/core-web-vitals + next/typescript)
npm run typecheck  # TypeScript, no emit
```

## Gesture reference

Press **📖 Guide** (or hit `G`) in the app for the always-available in-app reference.

### Continuous modes

| Gesture | Action |
| --- | --- |
| ✊ Fist | Attract — pull the cloud in |
| ✋ Open palm / 🖐 four | Repel — push particles away |
| 👍 Thumbs up | Attract |
| ☝️ Point | Vortex — 3D tornado |
| 👌 OK | Gravity well — orbit & fall in |
| 🖖 Three fingers | Wave — travelling ripple |
| 🤏 Pinch | Burst on close, then condense into a ball |
| 🙌 Two hands | Stretch the cloud between your palms |

### One-shot actions

| Gesture | Action |
| --- | --- |
| ✌️ Peace | Cycle shape |
| 🤘 Rock | Cycle palette |
| 🤙 Shaka | Grow particles ×1.25 |
| 🔫 L shape | Shrink particles ×0.8 |
| 👎 Thumbs down | Reset scene |

### Motion

| Motion | Action |
| --- | --- |
| Swipe left / right | Cycle palette / cycle shape |
| Swipe up / down | Zoom camera in / out |
| Open → fist (slam) | Shockwave blast |

### Keyboard

`C` colour · `S` shape · `R` reset · `B` camera background · `F` fullscreen · `G` guide · `+`/`−` zoom · `Esc` close guide

## Tips for reliable recognition

- Keep your hand 30–60 cm from the camera, palm facing it
- Good, even lighting dramatically improves tracking
- Hold each pose briefly — gestures are stabilised over several frames (majority voting), so quick flickers are ignored
- A closed fist sometimes looks like a pinch; deliberate pinches (other fingers curled, thumb meeting index) fire bursts

## Architecture

```
app/                    Next.js app router shell
components/             UI — HUD, Controls, LoadingScreen, GestureGuide, GestureParticles
hooks/
  useMediaPipeHands     camera + MediaPipe session lifecycle, gesture → action mapping
  useParticleSystem     Three.js scene, physics loop, adaptive quality, stats
lib/
  gestures              landmark classification, temporal stabiliser, GestureEngine
                        (swipes, grab/release, pinch hysteresis, continuous controls)
  particleShapes        shape generators + colour palettes
```

MediaPipe's JS/wasm is bundled from npm (`@mediapipe/hands`, pinned to `0.4.1675469240`); model/wasm assets are fetched from the same pinned version on jsDelivr. If the CDN is unreachable, the app shows a **retry screen** instead of hanging, and mouse/touch controls keep working.

## Browser support

| Browser | Status |
| --- | --- |
| Chrome / Edge (desktop) | ✅ Full |
| Firefox (desktop) | ✅ Full |
| Safari (desktop & iOS) | ✅ Full (incl. WebKit fullscreen) |
| Any modern mobile browser | ✅ Full, with a reduced initial particle budget |

Requires WebGL and a front-facing camera.
