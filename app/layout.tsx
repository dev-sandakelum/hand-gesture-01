import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Gesture Controlled 3D Particle System',
  description:
    'Control a Three.js particle system with your hands using MediaPipe Hands gesture recognition — 15 gestures, two-hand tracking, swipes and shockwaves.',
};

export const viewport: Viewport = {
  themeColor: '#000000',
  width: 'device-width',
  initialScale: 1,
  // Pinch gestures belong to the particle camera, not the page zoom.
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
