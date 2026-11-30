import { useEffect, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, Code2, Radio } from 'lucide-react';
import logoImg from '../../assets/logo.png';

// Pure WebGL wireframe geometric lattice in Teal (#2DB5A8) and Coral (#F47768)
function initHeroLatticeWebGL(canvas, tiltRef, reducedMotion) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!gl) return null;

  const vsSource = `
    attribute vec3 aPos;
    attribute vec3 aColor;
    uniform float uTime;
    uniform vec2 uTilt;
    varying vec3 vColor;
    void main() {
      float ay = uTime * 0.22 + uTilt.x * 0.45;
      float ax = sin(uTime * 0.3) * 0.16 + uTilt.y * 0.35;
      float cy = cos(ay), sy = sin(ay);
      float cx = cos(ax), sx = sin(ax);
      vec3 p = vec3(
        aPos.x * cy - aPos.z * sy,
        aPos.y,
        aPos.x * sy + aPos.z * cy
      );
      vec3 p2 = vec3(
        p.x,
        p.y * cx - p.z * sx,
        p.y * sx + p.z * cx
      );
      float z = p2.z + 3.8;
      gl_Position = vec4(p2.x * 1.45 / z, p2.y * 1.45 / z, 0.0, 1.0);
      gl_PointSize = 5.0;
      vColor = aColor;
    }
  `;

  const fsSource = `
    precision mediump float;
    uniform float uAlpha;
    varying vec3 vColor;
    void main() {
      gl_FragColor = vec4(vColor, uAlpha);
    }
  `;

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) return null;

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

  // Build octahedron + outer isometric ring vertices
  const verts = [
    [0, 1.15, 0],
    [1.15, 0, 0],
    [0, 0, 1.15],
    [-1.15, 0, 0],
    [0, 0, -1.15],
    [0, -1.15, 0],
    [1.55, 0.72, -0.4],
    [-1.55, -0.68, 0.45],
  ];

  const edgePairs = [
    [0, 1], [0, 2], [0, 3], [0, 4],
    [5, 1], [5, 2], [5, 3], [5, 4],
    [1, 2], [2, 3], [3, 4], [4, 1],
    [1, 6], [0, 6], [3, 7], [5, 7],
  ];

  const teal = [24 / 255, 169 / 255, 167 / 255];
  const coral = [244 / 255, 119 / 255, 104 / 255];

  const lineData = [];
  edgePairs.forEach(([a, b], idx) => {
    const col = idx >= 12 ? coral : teal;
    lineData.push(...verts[a], ...col, ...verts[b], ...col);
  });

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineData), gl.STATIC_DRAW);

  const aPos = gl.getAttribLocation(prog, 'aPos');
  const aColor = gl.getAttribLocation(prog, 'aColor');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uTilt = gl.getUniformLocation(prog, 'uTilt');
  const uAlpha = gl.getUniformLocation(prog, 'uAlpha');

  let rafId = 0;
  const start = performance.now();

  const render = (now) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(canvas.clientWidth * dpr);
    const h = Math.floor(canvas.clientHeight * dpr);
    if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(aColor);
    gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 24, 12);

    const t = reducedMotion ? 0.5 : (now - start) / 1000;
    gl.uniform1f(uTime, t);
    gl.uniform2f(uTilt, tiltRef.current.x, tiltRef.current.y);
    gl.uniform1f(uAlpha, 0.24);
    gl.drawArrays(gl.LINES, 0, edgePairs.length * 2);

    gl.uniform1f(uAlpha, 0.42);
    gl.drawArrays(gl.POINTS, 0, edgePairs.length * 2);

    if (!reducedMotion) {
      rafId = requestAnimationFrame(render);
    }
  };

  rafId = requestAnimationFrame(render);
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(prog);
  };
}

export default function HeroTech3D() {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const tiltRef = useRef({ x: 0, y: 0 });
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const cleanupWebGL = initHeroLatticeWebGL(canvas, tiltRef, reducedMotion);
    return () => {
      if (cleanupWebGL) cleanupWebGL();
    };
  }, []);

  const handlePointerMove = (e) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    const clampedX = Math.max(-1, Math.min(1, nx));
    const clampedY = Math.max(-1, Math.min(1, ny));
    tiltRef.current = { x: clampedX, y: clampedY };
    setTilt({ x: clampedX, y: clampedY });
  };

  const handlePointerLeave = () => {
    tiltRef.current = { x: 0, y: 0 };
    setTilt({ x: 0, y: 0 });
  };

  const rotY = -5 + tilt.x * 6;
  const rotX = 4 - tilt.y * 5;

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative mx-auto w-full max-w-[540px] py-4 select-none"
      style={{ perspective: '1200px' }}
    >
      {/* Subtle geometric WebGL wireframe backdrop */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 h-[calc(100%+2rem)] w-[calc(100%+2rem)]"
      />

      {/* Interactive 3D Workstation Frame */}
      <div
        className="relative transition-transform duration-300 ease-out"
        style={{
          transformStyle: 'preserve-3d',
          transform: `rotateX(${rotX}deg) rotateY(${rotY}deg)`,
        }}
      >
        {/* Main LMS Platform Showcase Card */}
        <div className="relative rounded-2xl border border-[#DCEAEA] bg-white p-5 shadow-[0_24px_48px_-16px_rgba(23,43,53,0.12)] sm:p-6">
          {/* Top Window Bar */}
          <div className="mb-5 flex items-center justify-between border-b border-[#EDF3F3] pb-4">
            <div className="flex items-center gap-3">
              <img
                src={logoImg}
                alt="ECO FRIENDLY TECH SOLUTIONS Logo"
                className="h-9 w-auto object-contain"
              />
              <div className="border-l border-[#E2ECEC] pl-3">
                <p className="text-xs font-bold tracking-wide text-[#172B35]">
                  LearningHub LMS
                </p>
                <p className="text-[11px] text-[#687780]">
                  Interactive Student Workspace
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0ED] px-2.5 py-1 text-[11px] font-semibold text-[#F47768]">
              <Radio className="h-3 w-3" />
              Live Classes
            </span>
          </div>

          {/* Learning Progress & Active Track */}
          <div className="rounded-xl border border-[#E5F2F2] bg-[#F7FAFA] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-md bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0A646C] border border-[#D8EBEB]">
                  Project-Based Track
                </span>
                <h3 className="mt-2 font-display text-base font-bold text-[#172B35]">
                  MERN Stack & Full Stack Labs
                </h3>
                <p className="mt-0.5 text-xs text-[#687780]">
                  Guided sessions, practical coding milestones & mentor feedback
                </p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2DB5A8] text-white">
                <Code2 className="h-5 w-5" />
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#687780]">
                <span>Real-World Project Milestones</span>
                <span className="font-semibold text-[#0A646C]">Hands-On Labs</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E3EEEE]">
                <div className="h-full w-4/5 rounded-full bg-[#2DB5A8]" />
              </div>
            </div>
          </div>

          {/* Bottom 2-column feature tiles inside display */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#EDF3F3] bg-white p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#172B35]">
                <BookOpen className="h-4 w-4 text-[#2DB5A8]" />
                12 Tech Domains
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#687780]">
                Full Stack, Data Science, QA, Security & more
              </p>
            </div>
            <div className="rounded-xl border border-[#EDF3F3] bg-white p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#172B35]">
                <CheckCircle2 className="h-4 w-4 text-[#F47768]" />
                Placement Ready
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#687780]">
                ATS resumes, mock interviews & drive prep
              </p>
            </div>
          </div>
        </div>

        {/* Sleek 3D Lower Chassis Lip */}
        <div
          aria-hidden="true"
          className="mx-auto h-3 w-[88%] rounded-b-xl border border-t-0 border-[#D8E6E6] bg-[#EAF2F2]"
          style={{ transform: 'translateZ(-12px)' }}
        />

        {/* Floating Depth Card 1: Teal Accent */}
        <div
          className="hidden sm:flex items-center gap-2.5 rounded-xl border border-[#D4EAEA] bg-white px-3.5 py-2.5 shadow-[0_14px_28px_-10px_rgba(23,43,53,0.12)] absolute -right-4 top-8"
          style={{ transform: 'translateZ(36px)' }}
        >
          <span className="h-2.5 w-2.5 rounded-full bg-[#2DB5A8]" />
          <div>
            <p className="text-xs font-bold text-[#172B35]">Expert Mentorship</p>
            <p className="text-[11px] text-[#687780]">Guided Code & Project Reviews</p>
          </div>
        </div>

        {/* Floating Depth Card 2: Coral Accent */}
        <div
          className="hidden sm:flex items-center gap-2.5 rounded-xl border border-[#FCE0DB] bg-[#FFF0ED] px-3.5 py-2.5 shadow-[0_14px_28px_-10px_rgba(244,119,104,0.18)] absolute -left-5 bottom-8"
          style={{ transform: 'translateZ(42px)' }}
        >
          <span className="h-2.5 w-2.5 rounded-full bg-[#F47768]" />
          <div>
            <p className="text-xs font-bold text-[#172B35]">1,000+ Learners</p>
            <p className="text-[11px] text-[#687780]">100% Placement Assistance</p>
          </div>
        </div>
      </div>
    </div>
  );
}
