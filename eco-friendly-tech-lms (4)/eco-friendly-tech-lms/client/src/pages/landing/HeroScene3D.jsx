import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Real-time 3D hero (React Three Fiber). Timeline = 2.0 s.
 *   0.0–0.5  laptop rises + rotates in, lid opens, dashboard revealed
 *   0.5–1.0  three cards (course / progress / certificate) + code editor glide out
 *   1.0–1.5  graduation cap spins in, book floats up, progress ring draws around dashboard
 *   1.5–2.0  everything settles
 * After the intro every idle motion uses integer harmonics of the 2 s period, so the loop is seamless.
 */
const TAU = Math.PI * 2;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 3;
const seg = (t, a, b) => ease((t - a) / (b - a));

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
function useTex(draw, w, h) {
  return useMemo(() => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }, []); // eslint-disable-line
}
const drawDash = (g, w, h) => {
  g.fillStyle = '#F1FAF9'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#103D4B'; rr(g, 14, 14, 110, h - 28, 14); g.fill();
  ['#16B5AA', '#ffffff55', '#ffffff55', '#ffffff55', '#ffffff55'].forEach((c, i) => { g.fillStyle = c; rr(g, 34, 60 + i * 44, 70, 12, 6); g.fill(); });
  g.fillStyle = '#103D4B'; g.font = '700 26px sans-serif'; g.fillText('Welcome back', 150, 50);
  [['Courses', '3', '#078F91'], ['Lessons', '18', '#FF704B'], ['Quiz avg', '86%', '#704181']].forEach(([l, v, c], i) => {
    const x = 150 + i * 150; g.fillStyle = '#fff'; rr(g, x, 72, 136, 76, 12); g.fill(); g.fillStyle = c; rr(g, x + 14, 86, 30, 6, 3); g.fill();
    g.fillStyle = '#667984'; g.font = '14px sans-serif'; g.fillText(l, x + 14, 112); g.fillStyle = '#103D4B'; g.font = '700 24px sans-serif'; g.fillText(v, x + 14, 138);
  });
  g.fillStyle = '#fff'; rr(g, 150, 164, 436, h - 178, 12); g.fill();
  [40, 62, 48, 78, 58, 92, 70, 84].forEach((v, i) => { const bh = (h - 220) * v / 100; const gr = g.createLinearGradient(0, h - 30 - bh, 0, h - 30); gr.addColorStop(0, '#52BAB5'); gr.addColorStop(1, '#078F91'); g.fillStyle = gr; rr(g, 176 + i * 52, h - 34 - bh, 32, bh, 6); g.fill(); });
};
const card = (g, w, h) => { g.fillStyle = 'rgba(255,255,255,0.96)'; rr(g, 0, 0, w, h, 28); g.fill(); g.strokeStyle = '#CEEBE9'; g.lineWidth = 3; g.stroke(); };
const drawCourse = (g, w, h) => {
  card(g, w, h); const gr = g.createLinearGradient(0, 0, w, 150); gr.addColorStop(0, '#103D4B'); gr.addColorStop(1, '#078F91');
  g.fillStyle = gr; rr(g, 16, 16, w - 32, 150, 18); g.fill();
  g.fillStyle = '#16B5AA'; g.font = '700 44px monospace'; g.fillText('</>', 40, 108);
  g.fillStyle = '#103D4B'; g.font = '700 28px sans-serif'; g.fillText('Full Stack Development', 28, 214);
  g.fillStyle = '#667984'; g.font = '22px sans-serif'; g.fillText('★ 4.6   ·   72% complete', 28, 250);
  g.fillStyle = '#DFECEB'; rr(g, 28, 274, w - 56, 12, 6); g.fill(); g.fillStyle = '#16B5AA'; rr(g, 28, 274, (w - 56) * 0.72, 12, 6); g.fill();
};
const drawProgress = (g, w, h) => {
  card(g, w, h); const cx = 110, cy = h / 2, r = 62;
  g.lineWidth = 16; g.lineCap = 'round'; g.strokeStyle = '#DFECEB'; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
  g.strokeStyle = '#16B5AA'; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * 0.72); g.stroke();
  g.fillStyle = '#103D4B'; g.font = '700 34px sans-serif'; g.textAlign = 'center'; g.fillText('72%', cx, cy + 12); g.textAlign = 'left';
  g.font = '700 26px sans-serif'; g.fillText('Learning progress', 210, cy - 6); g.fillStyle = '#667984'; g.font = '22px sans-serif'; g.fillText('18 done · 7 remaining', 210, cy + 28);
};
const drawCert = (g, w, h) => {
  card(g, w, h); g.strokeStyle = '#16B5AA'; g.lineWidth = 4; rr(g, 18, 18, w - 36, h - 36, 16); g.stroke();
  g.textAlign = 'center'; g.fillStyle = '#087B80'; g.font = '700 20px sans-serif'; g.fillText('CERTIFICATE OF COMPLETION', w / 2, 70);
  g.fillStyle = '#103D4B'; g.font = '700 38px sans-serif'; g.fillText('Your Name', w / 2, 128); g.fillStyle = '#667984'; g.font = '20px sans-serif'; g.fillText('Sample preview', w / 2, 168);
  g.fillStyle = '#FF704B'; g.beginPath(); g.arc(w / 2, h - 52, 26, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.font = '700 26px sans-serif'; g.fillText('★', w / 2, h - 43); g.textAlign = 'left';
};
const drawCode = (g, w, h) => {
  g.fillStyle = '#0B2A34'; rr(g, 0, 0, w, h, 24); g.fill();
  ['#FF704B', '#F5C242', '#16B5AA'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(30 + i * 26, 30, 8, 0, TAU); g.fill(); });
  g.font = '22px monospace';
  [['const', '#FF704B', ' app', '#fff', ' = express()', '#5FD3C6'], ['app.get', '#5FD3C6', '("/courses")', '#fff', '', ''], ['  res.json', '#9DD7D4', '(list)', '#fff', '', ''], ['app.listen', '#5FD3C6', '(5000)', '#fff', '', '']].forEach((row, i) => {
    let x = 28; for (let k = 0; k < row.length; k += 2) { g.fillStyle = row[k + 1]; g.fillText(row[k], x, 84 + i * 36); x += g.measureText(row[k]).width; }
  });
};

function Plane({ tex, w, h, pos, rotY, delay, opacityRef }) {
  const g = useRef(); const m = useRef();
  useFrame(({ clock }) => {
    const e = clock.elapsedTime; const p = (e % 2) / 2; const k = seg(Math.min(e, 2), delay, delay + 0.5);
    g.current.position.set(pos[0] * k, pos[1] * k + 0.09 * Math.sin(TAU * (p + delay)), pos[2] * k);
    g.current.scale.setScalar(0.55 + 0.45 * k); g.current.rotation.y = rotY * k + 0.04 * Math.sin(TAU * (p + delay));
    m.current.opacity = k;
  });
  return <group ref={g}><mesh><planeGeometry args={[w, h]} /><meshBasicMaterial ref={m} map={tex} transparent toneMapped={false} /></mesh></group>;
}

function Scene() {
  const root = useRef(), laptop = useRef(), lid = useRef(), cap = useRef(), book = useRef(), ring = useRef(), ringTrack = useRef(), pts = useRef();
  const dash = useTex(drawDash, 600, 380);
  const tCourse = useTex(drawCourse, 400, 320), tProg = useTex(drawProgress, 440, 200), tCert = useTex(drawCert, 400, 250), tCode = useTex(drawCode, 420, 200);
  const dot = useTex((g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, 64, 64);
  const shadow = useTex((g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(16,61,75,0.4)'); gr.addColorStop(1, 'rgba(16,61,75,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, 128, 128);

  const N = 46;
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => ({ x: ((i * 37) % 100) / 100 * 9 - 4.5, y: ((i * 53) % 100) / 100, z: ((i * 71) % 100) / 100 * 4 - 3 })), []);
  const posAttr = useMemo(() => new Float32Array(N * 3), []);

  useFrame(({ clock, pointer }) => {
    const e = clock.elapsedTime; const t = Math.min(e, 2); const p = (e % 2) / 2;
    // mouse parallax
    root.current.rotation.y += (pointer.x * 0.28 - root.current.rotation.y) * 0.06;
    root.current.rotation.x += (-pointer.y * 0.14 - root.current.rotation.x) * 0.06;
    // laptop
    const a = seg(t, 0, 0.5);
    laptop.current.position.y = -1.4 * (1 - a) + 0.07 * Math.sin(TAU * p);
    laptop.current.rotation.y = 0.7 * (1 - a) - 0.22 + 0.05 * Math.sin(TAU * p);
    lid.current.rotation.x = Math.PI / 2 - (Math.PI / 2 + 0.2) * seg(t, 0.1, 0.5);
    // cap
    const c = seg(t, 1, 1.5);
    cap.current.position.set(0.2 * c - 0.2, 2.7 * c + 0.12 * Math.sin(TAU * (p + 0.25)), 0.4);
    cap.current.rotation.y = TAU * (1 - c) + 0.6 * Math.sin(TAU * p); cap.current.scale.setScalar(c);
    // book
    book.current.position.y = -1.25 + 0.5 * seg(t, 1, 1.5) + 0.08 * Math.sin(TAU * (p + 0.5)); book.current.scale.setScalar(seg(t, 1, 1.4)); book.current.rotation.y = -0.5 + 0.1 * Math.sin(TAU * p);
    // ring
    const r = seg(t, 1, 1.5); ring.current.scale.setScalar(0.7 + 0.3 * r); ring.current.material.opacity = 0.9 * r; ring.current.rotation.z = TAU * p; ringTrack.current.material.opacity = 0.35 * r;
    // particles: periodic upward drift, fade at wrap
    const arr = pts.current.geometry.attributes.position.array;
    seeds.forEach((s, i) => { const f = (s.y + p) % 1; arr[i * 3] = s.x + 0.15 * Math.sin(TAU * (p + s.y)); arr[i * 3 + 1] = f * 5 - 2.2; arr[i * 3 + 2] = s.z; });
    pts.current.geometry.attributes.position.needsUpdate = true;
  });

  return (
    <group ref={root}>
      <ambientLight intensity={0.9} />
      <directionalLight position={[4, 6, 5]} intensity={1.4} color="#ffffff" />
      <pointLight position={[-4, 1, 3]} intensity={18} color="#16B5AA" />
      <pointLight position={[4, -1, 2]} intensity={10} color="#FF704B" />

      <mesh rotation-x={-Math.PI / 2} position={[0, -1.35, 0]}><planeGeometry args={[6, 4]} /><meshBasicMaterial map={shadow} transparent depthWrite={false} /></mesh>

      <mesh ref={ringTrack} position={[0, 0.55, -0.8]}><torusGeometry args={[2.35, 0.025, 12, 96]} /><meshBasicMaterial color="#16B5AA" transparent opacity={0} /></mesh>
      <mesh ref={ring} position={[0, 0.55, -0.8]}><torusGeometry args={[2.35, 0.07, 16, 96, TAU * 0.28]} /><meshBasicMaterial color="#FF704B" transparent opacity={0} /></mesh>

      <group ref={laptop} position={[0, -0.9, 0]} scale={0.95}>
        <mesh position={[0, 0.04, 0]}><boxGeometry args={[3.3, 0.09, 2.15]} /><meshStandardMaterial color="#cfdedd" metalness={0.6} roughness={0.35} /></mesh>
        <mesh position={[0, 0.095, 0.25]}><boxGeometry args={[2.9, 0.01, 1.2]} /><meshStandardMaterial color="#b9cdcc" roughness={0.6} /></mesh>
        <group ref={lid} position={[0, 0.08, -1.0]}>
          <mesh position={[0, 1.05, 0]}><boxGeometry args={[3.3, 2.1, 0.07]} /><meshStandardMaterial color="#0B2A34" metalness={0.5} roughness={0.4} /></mesh>
          <mesh position={[0, 1.05, 0.042]}><planeGeometry args={[3.08, 1.9]} /><meshBasicMaterial map={dash} toneMapped={false} /></mesh>
        </group>
      </group>

      <Plane tex={tCourse} w={1.5} h={1.2} pos={[-2.5, 0.9, 0.9]} rotY={0.4} delay={0.5} />
      <Plane tex={tProg} w={1.9} h={0.86} pos={[2.55, 1.3, 0.8]} rotY={-0.4} delay={0.62} />
      <Plane tex={tCert} w={1.6} h={1.0} pos={[2.35, -0.6, 1.1]} rotY={-0.3} delay={0.74} />
      <Plane tex={tCode} w={1.7} h={0.8} pos={[-2.45, -0.75, 1.0]} rotY={0.35} delay={0.86} />

      <group ref={cap}>
        <mesh position={[0, 0.18, 0]} rotation-y={Math.PI / 4}><boxGeometry args={[0.8, 0.05, 0.8]} /><meshStandardMaterial color="#103D4B" roughness={0.5} /></mesh>
        <mesh position={[0, 0.02, 0]}><cylinderGeometry args={[0.3, 0.34, 0.26, 24]} /><meshStandardMaterial color="#087B80" roughness={0.5} /></mesh>
        <mesh position={[0.36, 0.0, 0.36]}><cylinderGeometry args={[0.012, 0.012, 0.4, 8]} /><meshStandardMaterial color="#FF704B" /></mesh>
      </group>

      <group ref={book} position={[-0.2, -1.25, 1.4]}>
        <mesh><boxGeometry args={[1.0, 0.16, 0.7]} /><meshStandardMaterial color="#078F91" roughness={0.5} /></mesh>
        <mesh position={[0.02, 0.17, 0]} rotation-y={0.15}><boxGeometry args={[0.9, 0.16, 0.64]} /><meshStandardMaterial color="#FF704B" roughness={0.5} /></mesh>
        <mesh position={[0.5, 0.0, 0]}><boxGeometry args={[0.02, 0.14, 0.66]} /><meshStandardMaterial color="#ffffff" /></mesh>
      </group>

      <points ref={pts}>
        <bufferGeometry><bufferAttribute attach="attributes-position" array={posAttr} count={N} itemSize={3} /></bufferGeometry>
        <pointsMaterial map={dot} size={0.16} color="#16B5AA" transparent opacity={0.8} depthWrite={false} sizeAttenuation />
      </points>
    </group>
  );
}

export default function HeroScene3D() {
  const wrap = useRef(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = wrap.current; if (!el || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    io.observe(el); return () => io.disconnect();
  }, []);
  return (
    <div ref={wrap} className="relative mx-auto h-[520px] w-full max-w-[640px]" role="img" aria-label="Animated 3D laptop showing the LearningHub dashboard with floating course, progress and certificate cards">
      <Canvas dpr={[1, 1.75]} frameloop={visible ? 'always' : 'never'} camera={{ position: [0, 0.6, 7.2], fov: 38 }} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}>
        <Scene />
      </Canvas>
    </div>
  );
}
