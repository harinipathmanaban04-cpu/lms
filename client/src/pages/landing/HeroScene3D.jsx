import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import logoImg from '../../assets/logo.png';
import dashPreviewImg from '../../assets/student-dashboard-preview.jpg';

/**
 * Scroll-driven 3D MacBook hero (React Three Fiber).
 *   0.00 -> 0.22 : closed laptop opens, revealing macOS-style desktop wallpaper
 *   0.22 -> 0.34 : transitions to Chrome browser with LearningHub search/URL
 *   0.42 -> 0.54 : transitions to "Entering LearningHub..." screen
 *   0.60 -> 0.72 : transitions to LearningHub + Eco Friendly Tech logo screen
 *   0.78 -> 0.90 : transitions to Student Dashboard
 *   0.90 -> 1.00 : settles, then normal scroll continues to Students Trained
 */
const TAU = Math.PI * 2;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 3;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function useTex(draw, w, h) {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    draw(ctx, w, h, () => {
      t.needsUpdate = true;
    });
    return t;
  }, []); // eslint-disable-line
}

const drawWallpaper = (g, w, h) => {
  // Premium macOS-style deep teal/mint/coral aurora mesh wallpaper (1200x760)
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#041C24');
  bg.addColorStop(0.42, '#0A4B56');
  bg.addColorStop(0.78, '#0D8D8F');
  bg.addColorStop(1, '#5FD3C6');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // Flowing silk aurora ribbons
  const glow1 = g.createRadialGradient(w * 0.78, h * 0.24, 20, w * 0.78, h * 0.24, 420);
  glow1.addColorStop(0, 'rgba(95, 211, 198, 0.55)');
  glow1.addColorStop(0.5, 'rgba(22, 181, 170, 0.22)');
  glow1.addColorStop(1, 'rgba(22, 181, 170, 0)');
  g.fillStyle = glow1;
  g.fillRect(0, 0, w, h);

  const glow2 = g.createRadialGradient(w * 0.22, h * 0.75, 20, w * 0.22, h * 0.75, 380);
  glow2.addColorStop(0, 'rgba(255, 112, 75, 0.36)');
  glow2.addColorStop(0.55, 'rgba(255, 112, 75, 0.10)');
  glow2.addColorStop(1, 'rgba(255, 112, 75, 0)');
  g.fillStyle = glow2;
  g.fillRect(0, 0, w, h);

  // Smooth wave layers
  g.fillStyle = 'rgba(255, 255, 255, 0.06)';
  g.beginPath();
  g.moveTo(0, h * 0.62);
  g.bezierCurveTo(w * 0.32, h * 0.38, w * 0.68, h * 0.78, w, h * 0.44);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  g.fill();

  g.fillStyle = 'rgba(11, 42, 52, 0.22)';
  g.beginPath();
  g.moveTo(0, h * 0.78);
  g.bezierCurveTo(w * 0.35, h * 0.55, w * 0.65, h * 0.90, w, h * 0.64);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  g.fill();

  // Realistic macOS translucent top menu bar
  g.fillStyle = 'rgba(8, 28, 36, 0.58)';
  g.fillRect(0, 0, w, 44);
  g.fillStyle = 'rgba(255, 255, 255, 0.95)';
  g.font = '700 20px sans-serif';
  g.fillText('   Finder    File    Edit    View    Go    Window', 28, 29);
  g.textAlign = 'right';
  g.font = '600 18px sans-serif';
  g.fillText('Wi-Fi   100%   Thu 10:30 AM', w - 28, 29);
  g.textAlign = 'left';

  // Realistic macOS frosted glass dock
  const dockW = 540;
  const dockH = 82;
  const dockX = (w - dockW) / 2;
  const dockY = h - 104;
  g.fillStyle = 'rgba(255, 255, 255, 0.22)';
  rr(g, dockX, dockY, dockW, dockH, 28);
  g.fill();
  g.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  g.lineWidth = 2;
  g.stroke();

  // Realistic dock app icons (Finder, Chrome, VS Code, Terminal, Notes, Settings)
  const apps = [
    { bg: '#2B8CFF', label: 'F' },
    { bg: '#FFFFFF', chrome: true },
    { bg: '#078F91', label: '</>' },
    { bg: '#16232B', label: '>_', fg: '#5FD3C6' },
    { bg: '#FF704B', label: '★' },
    { bg: '#5C6B73', label: '⚙' },
  ];
  apps.forEach((app, i) => {
    const ix = dockX + 28 + i * 82;
    const iy = dockY + 13;
    g.fillStyle = app.bg;
    rr(g, ix, iy, 56, 56, 15);
    g.fill();
    if (app.chrome) {
      g.fillStyle = '#EA4335';
      g.beginPath(); g.arc(ix + 28, iy + 28, 18, -Math.PI * 0.85, 0.15); g.lineTo(ix + 28, iy + 28); g.fill();
      g.fillStyle = '#FBBC05';
      g.beginPath(); g.arc(ix + 28, iy + 28, 18, 0.15, Math.PI * 0.85); g.lineTo(ix + 28, iy + 28); g.fill();
      g.fillStyle = '#34A853';
      g.beginPath(); g.arc(ix + 28, iy + 28, 18, Math.PI * 0.85, Math.PI * 1.15); g.lineTo(ix + 28, iy + 28); g.fill();
      g.fillStyle = '#FFFFFF';
      g.beginPath(); g.arc(ix + 28, iy + 28, 10, 0, TAU); g.fill();
      g.fillStyle = '#4285F4';
      g.beginPath(); g.arc(ix + 28, iy + 28, 7, 0, TAU); g.fill();
    } else {
      g.textAlign = 'center';
      g.fillStyle = app.fg || '#FFFFFF';
      g.font = '700 22px sans-serif';
      g.fillText(app.label, ix + 28, iy + 36);
      g.textAlign = 'left';
    }
  });
};

const drawChrome = (g, w, h) => {
  // Opaque white Google Chrome browser window (1200x760)
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, w, h);

  // Chrome tab strip
  g.fillStyle = '#DEE1E6';
  g.fillRect(0, 0, w, 68);
  ['#FF5F56', '#FFBD2E', '#27C93F'].forEach((c, i) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(38 + i * 28, 34, 9, 0, TAU);
    g.fill();
  });

  // Active Google tab
  g.fillStyle = '#FFFFFF';
  rr(g, 134, 14, 310, 54, 16);
  g.fill();
  g.fillStyle = '#4285F4';
  g.beginPath();
  g.arc(166, 40, 10, 0, TAU);
  g.fill();
  g.fillStyle = '#202124';
  g.font = '600 20px sans-serif';
  g.fillText('Google', 188, 47);

  // Chrome toolbar + omnibox
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 68, w, 72);
  g.strokeStyle = '#E5E7EB';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 140);
  g.lineTo(w, 140);
  g.stroke();

  // Back / Forward / Reload icons
  g.fillStyle = '#5F6368';
  g.font = '700 24px sans-serif';
  g.fillText('←   →   ↻', 28, 112);

  // Address bar
  g.fillStyle = '#F1F3F4';
  rr(g, 180, 82, w - 260, 44, 22);
  g.fill();
  g.fillStyle = '#188038';
  g.font = '700 18px sans-serif';
  g.fillText('🔒', 204, 111);
  g.fillStyle = '#202124';
  g.font = '500 20px sans-serif';
  g.fillText('https://www.google.com/search?q=learninghub+eco+friendly+tech', 238, 111);

  // Classic multi-color Google wordmark
  const letters = [
    ['G', '#4285F4'],
    ['o', '#EA4335'],
    ['o', '#FBBC05'],
    ['g', '#4285F4'],
    ['l', '#34A853'],
    ['e', '#EA4335'],
  ];
  g.font = '700 96px sans-serif';
  const totalW = letters.reduce((acc, [ch]) => acc + g.measureText(ch).width, 0);
  let lx = (w - totalW) / 2;
  letters.forEach(([ch, col]) => {
    g.fillStyle = col;
    g.fillText(ch, lx, 290);
    lx += g.measureText(ch).width;
  });

  // Realistic Google Search Box with subtle shadow
  g.fillStyle = '#FFFFFF';
  rr(g, 190, 336, w - 380, 76, 38);
  g.fill();
  g.strokeStyle = '#DFE1E5';
  g.lineWidth = 2.5;
  g.stroke();

  // Magnifying glass
  g.strokeStyle = '#9AA0A6';
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(236, 372, 11, 0, TAU);
  g.stroke();
  g.beginPath();
  g.moveTo(244, 380);
  g.lineTo(254, 390);
  g.stroke();

  // Query text
  g.fillStyle = '#202124';
  g.font = '500 26px sans-serif';
  g.fillText('LearningHub Eco Friendly Tech', 274, 383);

  // Google Search / I'm Feeling Lucky buttons
  g.fillStyle = '#F8F9FA';
  rr(g, w / 2 - 220, 444, 200, 52, 10);
  g.fill();
  g.strokeStyle = '#DADCE0';
  g.lineWidth = 1.5;
  g.stroke();
  rr(g, w / 2 + 20, 444, 210, 52, 10);
  g.fill();
  g.stroke();
  g.textAlign = 'center';
  g.fillStyle = '#3C4043';
  g.font = '600 20px sans-serif';
  g.fillText('Google Search', w / 2 - 120, 477);
  g.fillText("I'm Feeling Lucky", w / 2 + 125, 477);

  // Top result preview card
  g.textAlign = 'left';
  g.fillStyle = '#F1FAF9';
  rr(g, 230, 534, w - 460, 148, 18);
  g.fill();
  g.strokeStyle = '#CEEBE9';
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = '#078F91';
  g.font = '600 18px sans-serif';
  g.fillText('https://learninghub.eco-friendly.tech', 262, 574);
  g.fillStyle = '#1A0DAB';
  g.font = '700 26px sans-serif';
  g.fillText('LearningHub LMS — Eco Friendly Tech Solutions', 262, 612);
  g.fillStyle = '#4D5156';
  g.font = '500 18px sans-serif';
  g.fillText('Interactive courses, live classes, quizzes & placement-ready training.', 262, 648);
};

const drawEntering = (g, w, h) => {
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0B2A34');
  bg.addColorStop(1, '#103D4B');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // Subtle glow
  g.fillStyle = 'rgba(22, 181, 170, 0.18)';
  g.beginPath();
  g.arc(w / 2, h / 2, 130, 0, TAU);
  g.fill();

  // Loading ring
  g.lineWidth = 8;
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.15)';
  g.beginPath();
  g.arc(w / 2, h / 2 - 42, 34, 0, TAU);
  g.stroke();
  g.strokeStyle = '#16B5AA';
  g.beginPath();
  g.arc(w / 2, h / 2 - 42, 34, -Math.PI / 2, Math.PI * 0.85);
  g.stroke();

  g.textAlign = 'center';
  g.fillStyle = '#FFFFFF';
  g.font = '800 28px sans-serif';
  g.fillText('Entering LearningHub...', w / 2, h / 2 + 34);

  g.fillStyle = '#9DD7D4';
  g.font = '500 15px sans-serif';
  g.fillText('Connecting to your workspace', w / 2, h / 2 + 64);

  // Progress bar
  g.fillStyle = 'rgba(255,255,255,0.15)';
  rr(g, w / 2 - 120, h / 2 + 86, 240, 8, 4);
  g.fill();
  const bar = g.createLinearGradient(w / 2 - 120, 0, w / 2 + 120, 0);
  bar.addColorStop(0, '#16B5AA');
  bar.addColorStop(1, '#FF704B');
  g.fillStyle = bar;
  rr(g, w / 2 - 120, h / 2 + 86, 172, 8, 4);
  g.fill();
  g.textAlign = 'left';
};

const drawLogoScreen = (g, w, h, refresh) => {
  const render = (img) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#F1FAF9');
    bg.addColorStop(1, '#E2F4F2');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);

    g.fillStyle = 'rgba(22, 181, 170, 0.14)';
    g.beginPath();
    g.arc(w - 70, 60, 110, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255, 112, 75, 0.10)';
    g.beginPath();
    g.arc(70, h - 50, 95, 0, TAU);
    g.fill();

    g.fillStyle = 'rgba(255, 255, 255, 0.94)';
    rr(g, 76, 46, w - 152, h - 92, 24);
    g.fill();
    g.strokeStyle = '#CEEBE9';
    g.lineWidth = 3;
    g.stroke();

    if (img) {
      const targetH = 104;
      const targetW = (img.width / img.height) * targetH;
      g.drawImage(img, (w - targetW) / 2, 76, targetW, targetH);
    }

    g.textAlign = 'center';
    g.fillStyle = '#103D4B';
    g.font = '800 36px sans-serif';
    g.fillText('LearningHub', w / 2, 226);

    g.fillStyle = '#078F91';
    g.font = '700 15px sans-serif';
    g.fillText('ECO FRIENDLY TECH SOLUTIONS', w / 2, 258);

    const bar = g.createLinearGradient(w / 2 - 90, 0, w / 2 + 90, 0);
    bar.addColorStop(0, '#078F91');
    bar.addColorStop(0.65, '#16B5AA');
    bar.addColorStop(1, '#FF704B');
    g.fillStyle = bar;
    rr(g, w / 2 - 90, 282, 180, 7, 3.5);
    g.fill();
    g.textAlign = 'left';
  };

  render(null);
  const img = new Image();
  img.onload = () => {
    render(img);
    refresh();
  };
  img.src = logoImg;
};

const drawDash = (g, w, h, refresh) => {
  g.fillStyle = '#F1FAF9';
  g.fillRect(0, 0, w, h);
  const img = new Image();
  img.onload = () => {
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, h);
    refresh();
  };
  img.src = dashPreviewImg;
};

const drawLidBack = (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, '#E4EAEF');
  gr.addColorStop(0.5, '#D2DBE0');
  gr.addColorStop(1, '#C5D0D6');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h / 2 + 6);
  g.fillStyle = '#9BA8B0';
  g.beginPath();
  g.moveTo(0, -28);
  g.bezierCurveTo(16, -34, 34, -22, 32, -2);
  g.bezierCurveTo(31, 18, 18, 36, 6, 36);
  g.bezierCurveTo(2, 36, -2, 33, -6, 36);
  g.bezierCurveTo(-18, 36, -32, 16, -32, -4);
  g.bezierCurveTo(-32, -24, -14, -34, 0, -28);
  g.fill();
  g.fillStyle = '#D2DBE0';
  g.beginPath();
  g.arc(31, -6, 13, 0, TAU);
  g.fill();
  g.fillStyle = '#9BA8B0';
  g.beginPath();
  g.ellipse(6, -42, 11, 5, -0.65, 0, TAU);
  g.fill();
  g.restore();
};

const drawKeyboard = (g, w, h) => {
  g.fillStyle = '#1B2329';
  rr(g, 0, 0, w, h, 14);
  g.fill();
  g.fillStyle = '#0F1519';
  for (let row = 0; row < 5; row++) {
    const cols = row === 4 ? 8 : 13;
    const kw = (w - 28 - (cols - 1) * 5) / cols;
    const kh = (h - 24 - 4 * 5) / 5;
    for (let col = 0; col < cols; col++) {
      const x = 14 + col * (kw + 5);
      const y = 12 + row * (kh + 5);
      rr(g, x, y, kw, kh, 3);
      g.fill();
    }
  }
};

function Scene({ scrollProgressRef }) {
  const root = useRef();
  const laptop = useRef();
  const lid = useRef();
  const wallMat = useRef();
  const chromeMat = useRef();
  const enterMat = useRef();
  const logoMat = useRef();
  const dashMat = useRef();
  const ring = useRef();
  const ringTrack = useRef();
  const pts = useRef();

  const wallTex = useTex(drawWallpaper, 1200, 760);
  const chromeTex = useTex(drawChrome, 1200, 760);
  const enterTex = useTex(drawEntering, 600, 380);
  const logoTex = useTex(drawLogoScreen, 600, 380);
  const dash = useTex(drawDash, 1600, 1000);
  const lidBackTex = useTex(drawLidBack, 512, 340);
  const kbTex = useTex(drawKeyboard, 480, 180);
  const dot = useTex((g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, 64, 64);
  const shadow = useTex((g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(16,61,75,0.4)');
    gr.addColorStop(1, 'rgba(16,61,75,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, 128, 128);

  const N = 46;
  const seeds = useMemo(
    () =>
      Array.from({ length: N }, (_, i) => ({
        x: (((i * 37) % 100) / 100) * 9 - 4.5,
        y: ((i * 53) % 100) / 100,
        z: (((i * 71) % 100) / 100) * 4 - 3,
      })),
    []
  );
  const posAttr = useMemo(() => new Float32Array(N * 3), []);

  useFrame(({ clock, pointer, viewport }) => {
    const e = clock.elapsedTime;
    const p = (e % 2) / 2;
    const sp = clamp(scrollProgressRef?.current ?? 0);

    // Responsive scale so the 3D Apple MacBook never clips on narrow mobile viewports
    const fitScale = Math.min(1, Math.max(0.68, viewport.aspect / 1.18));
    root.current.scale.setScalar(fitScale);

    // Mouse parallax
    root.current.rotation.y += (pointer.x * 0.25 - root.current.rotation.y) * 0.06;
    root.current.rotation.x += (-pointer.y * 0.12 - root.current.rotation.x) * 0.06;

    // 1) Laptop starts closed (Math.PI / 2) and opens (0 -> 0.22)
    const openFactor = ease(sp / 0.22);
    laptop.current.position.y = -0.35 - 0.35 * openFactor + 0.04 * Math.sin(TAU * p);
    laptop.current.rotation.y = 0.25 * (1 - openFactor) - 0.18 + 0.04 * Math.sin(TAU * p);
    lid.current.rotation.x = Math.PI / 2 - (Math.PI / 2 + 0.2) * openFactor;

    // 2) Five-stage screen sequence driven by scroll:
    //    Wallpaper -> Chrome Search -> Entering LearningHub -> LearningHub Logo -> Dashboard
    const s1 = ease((sp - 0.22) / 0.12);
    const s2 = ease((sp - 0.42) / 0.12);
    const s3 = ease((sp - 0.60) / 0.12);
    const s4 = ease((sp - 0.78) / 0.12);

    wallMat.current.opacity = 1 - s1;
    chromeMat.current.opacity = s1 * (1 - s2);
    enterMat.current.opacity = s2 * (1 - s3);
    logoMat.current.opacity = s3 * (1 - s4);
    dashMat.current.opacity = s4;

    // Ring grows in as laptop opens
    ring.current.scale.setScalar(0.78 + 0.22 * openFactor);
    ring.current.material.opacity = 0.25 + 0.65 * openFactor;
    ring.current.rotation.z = TAU * p;
    ringTrack.current.material.opacity = 0.18 + 0.2 * openFactor;

    // Particles upward drift
    const arr = pts.current.geometry.attributes.position.array;
    seeds.forEach((s, i) => {
      const f = (s.y + p) % 1;
      arr[i * 3] = s.x + 0.15 * Math.sin(TAU * (p + s.y));
      arr[i * 3 + 1] = f * 5 - 2.2;
      arr[i * 3 + 2] = s.z;
    });
    pts.current.geometry.attributes.position.needsUpdate = true;
  });

  return (
    <group ref={root}>
      <ambientLight intensity={0.9} />
      <directionalLight position={[4, 6, 5]} intensity={1.4} color="#ffffff" />
      <pointLight position={[-4, 1, 3]} intensity={18} color="#16B5AA" />
      <pointLight position={[4, -1, 2]} intensity={10} color="#FF704B" />

      <mesh rotation-x={-Math.PI / 2} position={[0, -1.25, 0]}>
        <planeGeometry args={[6.4, 4.2]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} />
      </mesh>

      <mesh ref={ringTrack} position={[0, 0.22, -1.6]}>
        <torusGeometry args={[2.52, 0.022, 12, 96]} />
        <meshBasicMaterial color="#16B5AA" transparent opacity={0.2} />
      </mesh>
      <mesh ref={ring} position={[0, 0.22, -1.6]}>
        <torusGeometry args={[2.52, 0.048, 16, 96, TAU * 0.28]} />
        <meshBasicMaterial color="#FF704B" transparent opacity={0.28} />
      </mesh>

      <group ref={laptop} position={[0, -0.35, 0]} scale={1.06}>
        {/* MacBook silver unibody base */}
        <mesh position={[0, 0.035, 0]}>
          <boxGeometry args={[3.45, 0.068, 2.25]} />
          <meshStandardMaterial color="#DCE3E8" metalness={0.78} roughness={0.22} />
        </mesh>
        {/* Recessed keyboard */}
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.072, -0.18]}>
          <planeGeometry args={[2.86, 1.05]} />
          <meshBasicMaterial map={kbTex} toneMapped={false} />
        </mesh>
        {/* Glass Force Touch trackpad */}
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.071, 0.66]}>
          <planeGeometry args={[1.18, 0.68]} />
          <meshStandardMaterial color="#C8D2D8" metalness={0.45} roughness={0.25} />
        </mesh>
        {/* Dark clutch hinge */}
        <mesh position={[0, 0.068, -1.08]}>
          <boxGeometry args={[2.7, 0.045, 0.09]} />
          <meshStandardMaterial color="#1B2329" metalness={0.5} roughness={0.4} />
        </mesh>

        {/* MacBook display lid */}
        <group ref={lid} position={[0, 0.068, -1.1]} rotation-x={Math.PI / 2}>
          <mesh position={[0, 1.1, 0]}>
            <boxGeometry args={[3.45, 2.2, 0.046]} />
            <meshStandardMaterial color="#DCE3E8" metalness={0.78} roughness={0.22} />
          </mesh>
          <mesh rotation-y={Math.PI} position={[0, 1.1, -0.025]}>
            <planeGeometry args={[3.43, 2.18]} />
            <meshBasicMaterial map={lidBackTex} toneMapped={false} />
          </mesh>
          <mesh position={[0, 1.1, 0.024]}>
            <planeGeometry args={[3.34, 2.1]} />
            <meshBasicMaterial color="#0D1117" />
          </mesh>
          {/* Screen 1: Desktop Wallpaper */}
          <mesh position={[0, 1.09, 0.026]}>
            <planeGeometry args={[3.18, 1.96]} />
            <meshBasicMaterial ref={wallMat} map={wallTex} transparent opacity={1} depthWrite={false} toneMapped={false} />
          </mesh>
          {/* Screen 2: Google Search in Chrome */}
          <mesh position={[0, 1.09, 0.027]}>
            <planeGeometry args={[3.18, 1.96]} />
            <meshBasicMaterial ref={chromeMat} map={chromeTex} transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
          {/* Screen 3: Entering LearningHub */}
          <mesh position={[0, 1.09, 0.028]}>
            <planeGeometry args={[3.18, 1.96]} />
            <meshBasicMaterial ref={enterMat} map={enterTex} transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
          {/* Screen 4: LearningHub + Eco Friendly Tech Logo */}
          <mesh position={[0, 1.09, 0.029]}>
            <planeGeometry args={[3.18, 1.96]} />
            <meshBasicMaterial ref={logoMat} map={logoTex} transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
          {/* Screen 5: Student Dashboard */}
          <mesh position={[0, 1.09, 0.03]}>
            <planeGeometry args={[3.18, 1.96]} />
            <meshBasicMaterial ref={dashMat} map={dash} transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
          {/* MacBook camera notch */}
          <mesh position={[0, 2.04, 0.032]}>
            <boxGeometry args={[0.36, 0.065, 0.004]} />
            <meshBasicMaterial color="#0D1117" />
          </mesh>
        </group>
      </group>

      <points ref={pts}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" array={posAttr} count={N} itemSize={3} />
        </bufferGeometry>
        <pointsMaterial map={dot} size={0.16} color="#16B5AA" transparent opacity={0.8} depthWrite={false} sizeAttenuation />
      </points>
    </group>
  );
}

export default function HeroScene3D({ scrollProgressRef }) {
  const wrap = useRef(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = wrap.current;
    if (!el || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={wrap}
      className="relative mx-auto h-[240px] w-full max-w-[640px] sm:h-[380px] lg:h-[520px]"
      role="img"
      aria-label="Interactive 3D MacBook that opens on scroll through desktop wallpaper, Chrome search, Entering LearningHub, LearningHub logo, and Student Dashboard"
    >
      <Canvas
        dpr={[1, 1.75]}
        frameloop={visible ? 'always' : 'never'}
        camera={{ position: [0, 0.6, 7.2], fov: 38 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      >
        <Scene scrollProgressRef={scrollProgressRef} />
      </Canvas>
    </div>
  );
}
