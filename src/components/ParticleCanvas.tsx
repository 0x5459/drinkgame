import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export type BurstKind = 'safe' | 'greed' | 'foam' | 'muzzle' | 'cooldown' | 'boom';

export interface ParticleCanvasHandle {
  burst: (kind: BurstKind, normX?: number, normY?: number) => void;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  shape: 'dot' | 'spark' | 'confetti' | 'ring';
  rot: number;
  vrot: number;
  gravity: number;
}

const POOL_SIZE = 160;

const PALETTES: Record<BurstKind, string[]> = {
  safe: ['#ffd57a', '#fff3cf', '#8ad684', '#f2a944'],
  greed: ['#ff6830', '#ffb84d', '#ff3420', '#fff0b8'],
  foam: ['#fff7df', '#ffd98a', '#f2a944', '#ffffff'],
  muzzle: ['#fff4c4', '#ffd066', '#ff7733', '#ff3b22'],
  cooldown: ['#9ee8f7', '#ffffff', '#63c5da', '#d6f8ff'],
  boom: ['#ff3b22', '#ffd166', '#fff5d6', '#ff7a2e', '#d92818'],
};

interface ParticleCanvasProps {
  heatLevel: 0 | 1 | 2; // 0 calm, 1 warm, 2 FEVER
}

export const ParticleCanvas = forwardRef<ParticleCanvasHandle, ParticleCanvasProps>(
  function ParticleCanvas({ heatLevel }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const heatRef = useRef(heatLevel);
    heatRef.current = heatLevel;

    const poolRef = useRef<Particle[]>([]);
    const sizeRef = useRef({ w: 390, h: 844 });

    if (poolRef.current.length === 0) {
      for (let i = 0; i < POOL_SIZE; i++) {
        poolRef.current.push({
          active: false,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          size: 4,
          life: 0,
          maxLife: 1,
          color: '#ffd57a',
          shape: 'dot',
          rot: 0,
          vrot: 0,
          gravity: 0,
        });
      }
    }

    const spawnOne = (init: Omit<Particle, 'active' | 'life'>) => {
      const pool = poolRef.current;
      for (let i = 0; i < pool.length; i++) {
        if (!pool[i].active) {
          pool[i] = { ...init, active: true, life: 0 };
          return;
        }
      }
    };

    useImperativeHandle(ref, () => ({
      burst(kind: BurstKind, normX = 0.5, normY = 0.5) {
        const { w, h } = sizeRef.current;
        const cx = w * normX;
        const cy = h * normY;
        const colors = PALETTES[kind];

        // Expanding kinetic shockwave ring
        spawnOne({
          x: cx,
          y: cy,
          vx: 0,
          vy: 0,
          size: kind === 'boom' ? 18 : 12,
          maxLife: kind === 'boom' ? 0.52 : 0.34,
          color: colors[0],
          shape: 'ring',
          rot: 0,
          vrot: 0,
          gravity: 0,
        });

        const count =
          kind === 'boom' ? 68 : kind === 'greed' ? 30 : kind === 'foam' ? 26 : 22;

        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speedBase =
            kind === 'boom'
              ? 160 + Math.random() * 420
              : kind === 'muzzle'
                ? 140 + Math.random() * 320
                : 90 + Math.random() * 240;

          const shape: Particle['shape'] =
            kind === 'foam'
              ? 'dot'
              : i % 3 === 0
                ? 'confetti'
                : i % 2 === 0
                  ? 'spark'
                  : 'dot';

          spawnOne({
            x: cx + (Math.random() - 0.5) * 18,
            y: cy + (Math.random() - 0.5) * 18,
            vx: Math.cos(angle) * speedBase,
            vy: Math.sin(angle) * speedBase - (kind === 'foam' || kind === 'boom' ? 110 : 40),
            size:
              shape === 'confetti'
                ? 6 + Math.random() * 6
                : shape === 'spark'
                  ? 3 + Math.random() * 4
                  : 3 + Math.random() * 5,
            maxLife: kind === 'boom' ? 0.65 + Math.random() * 0.55 : 0.42 + Math.random() * 0.38,
            color: colors[i % colors.length],
            shape,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 12,
            gravity: kind === 'cooldown' ? -80 : kind === 'foam' ? 240 : 340,
          });
        }
      },
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const resize = () => {
        const parent = canvas.parentElement;
        const w = parent ? parent.clientWidth : window.innerWidth;
        const h = parent ? parent.clientHeight : window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        sizeRef.current = { w, h };
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      resize();
      window.addEventListener('resize', resize);

      let rafId = 0;
      let lastTime = performance.now();
      let ambientTimer = 0;

      const loop = (now: number) => {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        const { w, h } = sizeRef.current;

        // Ambient floating festival embers scaled by heatLevel
        ambientTimer += dt;
        const spawnEvery = heatRef.current === 2 ? 0.055 : heatRef.current === 1 ? 0.14 : 0.32;
        if (ambientTimer >= spawnEvery) {
          ambientTimer = 0;
          const isFever = heatRef.current === 2;
          spawnOne({
            x: Math.random() * w,
            y: h + 6,
            vx: (Math.random() - 0.5) * (isFever ? 65 : 22),
            vy: -(isFever ? 120 + Math.random() * 140 : 35 + Math.random() * 45),
            size: isFever ? 2.5 + Math.random() * 3.5 : 1.8 + Math.random() * 2.4,
            maxLife: isFever ? 1.6 + Math.random() * 1.1 : 2.8 + Math.random() * 1.8,
            color: isFever
              ? Math.random() > 0.35
                ? '#ff5a2c'
                : '#ffd36e'
              : '#f5b95b',
            shape: isFever ? 'spark' : 'dot',
            rot: 0,
            vrot: 0,
            gravity: -18,
          });
        }

        ctx.clearRect(0, 0, w, h);
        const pool = poolRef.current;

        for (let i = 0; i < pool.length; i++) {
          const p = pool[i];
          if (!p.active) continue;
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
            continue;
          }

          const t = p.life / p.maxLife;
          const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;

          if (p.shape === 'ring') {
            const radius = p.size + t * 185;
            ctx.save();
            ctx.globalAlpha = Math.max(0, alpha * 0.78);
            ctx.strokeStyle = p.color;
            ctx.lineWidth = Math.max(1.5, (1 - t) * 8);
            ctx.beginPath();
            ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            continue;
          }

          p.vy += p.gravity * dt;
          p.vx *= 0.985;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vrot * dt;

          ctx.save();
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.fillStyle = p.color;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);

          if (p.shape === 'confetti') {
            ctx.fillRect(-p.size * 0.65, -p.size * 0.3, p.size * 1.3, p.size * 0.6);
          } else if (p.shape === 'spark') {
            ctx.beginPath();
            ctx.moveTo(0, -p.size * 1.5);
            ctx.lineTo(p.size * 0.55, 0);
            ctx.lineTo(0, p.size * 1.5);
            ctx.lineTo(-p.size * 0.55, 0);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.restore();
        }

        rafId = requestAnimationFrame(loop);
      };

      rafId = requestAnimationFrame(loop);
      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
      };
    }, []);

    return <canvas ref={canvasRef} className="particle-canvas" aria-hidden="true" />;
  }
);
