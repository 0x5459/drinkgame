import { useEffect, useRef, useState } from 'react';
import { BOTTLE_HOLD_CONFIG, type PlayMode } from '../../config/gameConfig';
import type { RoundState } from '../../engine/probabilityEngine';

interface PourGameProps {
  round: RoundState;
  mode: PlayMode;
  blindMode: boolean;
  isResolving: boolean;
  roundSerial: number;
  onTriggerTapWithSuspense: (isGreed: boolean) => void;
  onTriggerHoldBaseInstant: () => boolean;
  onTriggerHoldTick: () => boolean;
  onPassTurn: () => void;
}

interface SpillDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

export function PourGame({
  round,
  mode,
  blindMode,
  isResolving,
  roundSerial,
  onTriggerTapWithSuspense,
  onTriggerHoldBaseInstant,
  onTriggerHoldTick,
  onPassTurn,
}: PourGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isHolding, setIsHolding] = useState(false);
  const [holdStage, setHoldStage] = useState<'idle' | 'base' | 'greed'>('idle');
  const [holdTicks, setHoldTicks] = useState(0);

  const baseTimerRef = useRef<number | null>(null);
  const tickIntervalRef = useRef<number | null>(null);
  const didLongHoldRef = useRef(false);
  const holdingRef = useRef(false);
  const ticksRef = useRef(0);
  const lastReleaseMsRef = useRef(0);
  const phaseRef = useRef(round.phase);
  phaseRef.current = round.phase;

  // Live animation refs read by the 60fps fluid Canvas loop
  const targetProbRef = useRef(round.currentProbability);
  targetProbRef.current = round.currentProbability;
  const pouringVisualRef = useRef(false);
  pouringVisualRef.current = isHolding || isResolving;
  const boomedRef = useRef(round.phase === 'boom');
  boomedRef.current = round.phase === 'boom';
  const blindRef = useRef(blindMode);
  blindRef.current = blindMode;
  const stepRef = useRef(round.step);
  stepRef.current = round.step;

  const stopHoldTimers = () => {
    if (baseTimerRef.current !== null) {
      window.clearTimeout(baseTimerRef.current);
      baseTimerRef.current = null;
    }
    if (tickIntervalRef.current !== null) {
      window.clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
    holdingRef.current = false;
    setIsHolding(false);
    setHoldStage('idle');
    setHoldTicks(0);
    ticksRef.current = 0;
  };

  useEffect(() => {
    if (round.phase === 'boom') stopHoldTimers();
  }, [round.phase]);

  useEffect(() => () => stopHoldTimers(), []);

  // =========================================================================
  // 60FPS CANVAS FLUID & SURFACE-TENSION MENISCUS SIMULATION
  // =========================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 320;
    const H = 330;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Glass geometry
    const rimY = 148;
    const botY = 278;
    const glassTopHalf = 66;
    const glassBotHalf = 52;
    const cx = 148;

    let displayLevel = 0.62; // 0..1 inside glass, >1 bulges meniscus dome above rim!
    let carafeTilt = 0; // 0 idle -> 1 pouring
    let waveAmp = 0;
    let overflowProgress = 0;
    const drops: SpillDrop[] = [];

    let rafId = 0;
    let lastT = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const tSec = now / 1000;

      const isPouring = pouringVisualRef.current && !boomedRef.current;
      const isBoom = boomedRef.current;
      const visualProb = blindRef.current
        ? Math.min(0.92, 0.12 + stepRef.current * 0.12)
        : targetProbRef.current;

      // Map probability cleanly into visible physical fullness:
      // 0..0.18 -> 0.72..0.98 (filling right up to the glass rim)
      // 0.18..0.99 -> 1.00..1.26 (glistening convex surface-tension dome bulging ABOVE rim!)
      const desiredLevel =
        visualProb < 0.18
          ? 0.72 + (visualProb / 0.18) * 0.26
          : 0.99 + Math.min(1, (visualProb - 0.18) / 0.78) * 0.27;

      const targetLevel = isBoom
        ? 1.04
        : desiredLevel + (isPouring ? 0.045 : 0);

      displayLevel += (targetLevel - displayLevel) * Math.min(1, dt * 6.5);
      carafeTilt += ((isPouring ? 1 : 0) - carafeTilt) * Math.min(1, dt * 11);

      if (isPouring) {
        waveAmp = Math.min(7.5, waveAmp + dt * 26);
      } else {
        waveAmp *= Math.pow(0.08, dt);
      }

      if (isBoom) {
        overflowProgress = Math.min(1, overflowProgress + dt * 3.8);
        if (Math.random() < 0.75) {
          const side = Math.random() > 0.5 ? 1 : -1;
          drops.push({
            x: cx + side * (glassTopHalf + 2),
            y: rimY + 2,
            vx: side * (16 + Math.random() * 44),
            vy: -12 + Math.random() * 25,
            r: 3.5 + Math.random() * 4.5,
            alpha: 1,
          });
        }
      } else {
        overflowProgress = 0;
      }

      ctx.clearRect(0, 0, W, H);

      // 1. Cedar Wood Masu Saucer Base (bottom)
      ctx.save();
      ctx.fillStyle = '#5c3318';
      ctx.strokeStyle = '#140a06';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cx - 86, botY - 12, 172, 34, 6);
      ctx.fill();
      ctx.stroke();

      // Inner masu highlight rim
      ctx.fillStyle = '#8f5527';
      ctx.fillRect(cx - 80, botY - 9, 160, 7);
      // Pooled spill puddle inside masu if boomed
      if (overflowProgress > 0.15) {
        ctx.fillStyle = `rgba(244, 178, 56, ${Math.min(0.88, overflowProgress * 0.9)})`;
        ctx.fillRect(cx - 78, botY - 5, 156, 12);
      }
      ctx.restore();

      // 2. Back wall of Clear Glass Cup
      const glassPath = () => {
        ctx.beginPath();
        ctx.moveTo(cx - glassTopHalf, rimY);
        ctx.lineTo(cx - glassBotHalf, botY);
        ctx.quadraticCurveTo(cx, botY + 10, cx + glassBotHalf, botY);
        ctx.lineTo(cx + glassTopHalf, rimY);
        ctx.closePath();
      };

      ctx.save();
      glassPath();
      ctx.fillStyle = 'rgba(255, 240, 210, 0.08)';
      ctx.fill();
      ctx.restore();

      // 3. Golden Amber Sake Liquid inside glass (clipped cleanly to glass shape)
      const fillFrac = Math.min(1, displayLevel);
      const surfaceY = botY - 8 - fillFrac * (botY - 8 - rimY);
      const meniscusBulge = Math.max(0, (displayLevel - 0.98) * 92); // up to ~25px dome above rim!
      const dangerRedMix = Math.max(0, Math.min(1, (visualProb - 0.45) / 0.45));

      ctx.save();
      glassPath();
      ctx.clip();

      const liqGrad = ctx.createLinearGradient(cx, surfaceY, cx, botY);
      liqGrad.addColorStop(0, dangerRedMix > 0.4 ? '#ffbe4d' : '#ffe082');
      liqGrad.addColorStop(0.45, dangerRedMix > 0.5 ? '#e87c24' : '#e8a234');
      liqGrad.addColorStop(1, '#9c4c12');
      ctx.fillStyle = liqGrad;

      ctx.beginPath();
      ctx.moveTo(cx - glassTopHalf - 4, botY + 14);
      ctx.lineTo(cx - glassTopHalf - 4, surfaceY);
      for (let x = cx - glassTopHalf; x <= cx + glassTopHalf; x += 6) {
        const nx = (x - cx) / glassTopHalf;
        const ripple =
          Math.sin(nx * 6 + tSec * 12) * waveAmp * (1 - nx * nx * 0.4) +
          Math.cos(nx * 10 - tSec * 9) * (waveAmp * 0.35);
        ctx.lineTo(x, surfaceY + ripple);
      }
      ctx.lineTo(cx + glassTopHalf + 4, botY + 14);
      ctx.closePath();
      ctx.fill();

      // Rising micro bubbles inside sake
      ctx.fillStyle = 'rgba(255, 250, 224, 0.55)';
      for (let i = 0; i < 8; i++) {
        const bx = cx - 42 + ((i * 29) % 84);
        const by = botY - 12 - (((tSec * (32 + i * 7) + i * 23) % Math.max(20, botY - surfaceY - 14)));
        ctx.beginPath();
        ctx.arc(bx, by, 1.8 + (i % 3) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 4. SURFACE TENSION MENISCUS DOME (Bulging visibly ABOVE the glass rim!)
      if (meniscusBulge > 0.8 && !isBoom) {
        const quiver =
          Math.sin(tSec * (14 + visualProb * 24)) * (0.6 + visualProb * 2.2) +
          (isPouring ? Math.cos(tSec * 28) * 1.8 : 0);
        const domeTopY = rimY - meniscusBulge + quiver;

        ctx.save();
        const domeGrad = ctx.createRadialGradient(
          cx - 12,
          domeTopY + meniscusBulge * 0.35,
          6,
          cx,
          rimY,
          glassTopHalf + 6
        );
        domeGrad.addColorStop(0, '#fff7cc');
        domeGrad.addColorStop(0.55, '#f5b842');
        domeGrad.addColorStop(1, '#cf6f18');

        ctx.fillStyle = domeGrad;
        ctx.beginPath();
        ctx.moveTo(cx - glassTopHalf + 2, rimY + 1);
        ctx.bezierCurveTo(
          cx - glassTopHalf + 4,
          domeTopY - 2,
          cx + glassTopHalf - 4,
          domeTopY - 2,
          cx + glassTopHalf - 2,
          rimY + 1
        );
        ctx.closePath();
        ctx.fill();

        // Glistening glass-like specular shine on the trembling convex liquid dome!
        ctx.strokeStyle = 'rgba(255, 252, 232, 0.88)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - glassTopHalf * 0.52, domeTopY + meniscusBulge * 0.28);
        ctx.quadraticCurveTo(
          cx - 6,
          domeTopY + 2,
          cx + glassTopHalf * 0.36,
          domeTopY + meniscusBulge * 0.24
        );
        ctx.stroke();

        // High-danger trembling overhang beads right at the razor rim edge!
        if (visualProb >= 0.45) {
          const beadPulse = 3.2 + Math.sin(tSec * 18) * 1.1;
          ctx.fillStyle = '#ffd978';
          ctx.beginPath();
          ctx.arc(cx - glassTopHalf + 1, rimY + 2, beadPulse, 0, Math.PI * 2);
          ctx.arc(cx + glassTopHalf - 1, rimY + 3, beadPulse * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. OVERFLOWING WATERFALL STREAMS WHEN SURFACE TENSION BREAKS (Boom!)
      if (isBoom && overflowProgress > 0) {
        const spillLen = overflowProgress * (botY - rimY + 4);
        ctx.save();
        ctx.fillStyle = '#f5b33d';
        ctx.strokeStyle = '#fff1b8';
        ctx.lineWidth = 2;

        // Left & right cascading spill sheets running down the outside glass walls
        [-1, 1].forEach((side) => {
          const rimX = cx + side * (glassTopHalf - 1);
          const botX = cx + side * (glassBotHalf + 8);
          const curY = rimY + spillLen;
          ctx.beginPath();
          ctx.moveTo(rimX, rimY - 3);
          ctx.quadraticCurveTo(rimX + side * 14, rimY + 12, botX, curY);
          ctx.lineTo(botX - side * 11, curY);
          ctx.quadraticCurveTo(rimX + side * 3, rimY + 16, rimX - side * 6, rimY + 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });
        ctx.restore();
      }

      // 6. Glass Rim Outline & Vertical Glass Reflections (drawn on top of liquid!)
      ctx.save();
      glassPath();
      ctx.strokeStyle = 'rgba(255, 245, 224, 0.72)';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Thick clear glass base
      ctx.beginPath();
      ctx.moveTo(cx - glassBotHalf + 5, botY - 8);
      ctx.quadraticCurveTo(cx, botY - 2, cx + glassBotHalf - 5, botY - 8);
      ctx.strokeStyle = 'rgba(255, 248, 228, 0.45)';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Left specular glass streak
      ctx.beginPath();
      ctx.moveTo(cx - glassTopHalf + 14, rimY + 12);
      ctx.lineTo(cx - glassBotHalf + 12, botY - 18);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();

      // 7. Pouring Golden Stream from Tokkuri Spout into Glass!
      const spoutX = cx + 82 - carafeTilt * 36;
      const spoutY = 58 + carafeTilt * 24;
      if (carafeTilt > 0.28 && !isBoom) {
        const streamAlpha = Math.min(1, (carafeTilt - 0.28) / 0.5);
        ctx.save();
        ctx.globalAlpha = streamAlpha;
        const streamGrad = ctx.createLinearGradient(spoutX, spoutY, cx + 6, surfaceY);
        streamGrad.addColorStop(0, '#fff4bf');
        streamGrad.addColorStop(0.5, '#f4b53f');
        streamGrad.addColorStop(1, '#ffe48f');

        ctx.strokeStyle = streamGrad;
        ctx.lineWidth = 7 + Math.sin(tSec * 24) * 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(spoutX, spoutY);
        ctx.quadraticCurveTo(spoutX - 18, spoutY + 42, cx + 6, Math.min(rimY, surfaceY + 4));
        ctx.stroke();

        // Tiny splash pearls at impact point
        ctx.fillStyle = '#fff5cc';
        for (let i = 0; i < 3; i++) {
          const sx = cx + 6 + Math.sin(tSec * 19 + i * 2.1) * 14;
          const sy = Math.min(rimY - meniscusBulge, surfaceY) - 4 - Math.abs(Math.cos(tSec * 16 + i)) * 12;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 8. Vintage Ceramic Tokkuri Sake Carafe (Tilting smoothly at top-right!)
      ctx.save();
      ctx.translate(cx + 104, 62);
      ctx.rotate((-24 - carafeTilt * 44) * (Math.PI / 180));

      // Carafe body
      const potGrad = ctx.createLinearGradient(-22, -26, 22, 46);
      potGrad.addColorStop(0, '#ede0c8');
      potGrad.addColorStop(0.45, '#b89468');
      potGrad.addColorStop(1, '#4d3220');
      ctx.fillStyle = potGrad;
      ctx.strokeStyle = '#140a06';
      ctx.lineWidth = 3;

      ctx.beginPath();
      ctx.moveTo(-11, -34);
      ctx.lineTo(11, -34);
      ctx.lineTo(8, -14);
      ctx.bezierCurveTo(28, 0, 30, 34, 16, 48);
      ctx.lineTo(-16, 48);
      ctx.bezierCurveTo(-30, 34, -28, 0, -8, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Vermilion izakaya ceramic glaze band around belly
      ctx.fillStyle = '#c93820';
      ctx.fillRect(-20, 14, 40, 10);
      ctx.strokeStyle = '#140a06';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-20, 14, 40, 10);
      ctx.restore();

      // 9. Update & render flying overflow droplets
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.vy += 420 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.alpha -= dt * 1.1;
        if (d.alpha <= 0 || d.y > H) {
          drops.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = d.alpha;
        ctx.fillStyle = '#ffd56b';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [roundSerial]);

  // =========================================================================
  // TOUCH / HOLD INTERACTION (Tap for Fate, Press-and-Hold or Tap for Dare)
  // =========================================================================
  const startPour = () => {
    if (round.phase === 'boom' || isResolving) return;
    if (mode === 'fate') {
      onTriggerTapWithSuspense(false);
      return;
    }

    stopHoldTimers();
    holdingRef.current = true;
    didLongHoldRef.current = false;
    setIsHolding(true);

    const alreadyDidBase = phaseRef.current === 'awaiting_pass';
    setHoldStage(alreadyDidBase ? 'greed' : 'base');

    const startGreedLoop = () => {
      if (!holdingRef.current || phaseRef.current === 'boom') return;
      setHoldStage('greed');
      didLongHoldRef.current = true;
      tickIntervalRef.current = window.setInterval(() => {
        if (!holdingRef.current || phaseRef.current === 'boom') {
          stopHoldTimers();
          return;
        }
        if (ticksRef.current >= BOTTLE_HOLD_CONFIG.maxHoldTicks) {
          stopHoldTimers();
          return;
        }
        ticksRef.current += 1;
        setHoldTicks(ticksRef.current);
        const boomed = onTriggerHoldTick();
        if (boomed) stopHoldTimers();
      }, BOTTLE_HOLD_CONFIG.tickIntervalMs);
    };

    if (alreadyDidBase) {
      baseTimerRef.current = window.setTimeout(() => {
        if (!holdingRef.current) return;
        didLongHoldRef.current = true;
        ticksRef.current = 1;
        setHoldTicks(1);
        const boomed = onTriggerHoldTick();
        if (boomed) {
          stopHoldTimers();
          return;
        }
        startGreedLoop();
      }, 210);
    } else {
      baseTimerRef.current = window.setTimeout(() => {
        if (!holdingRef.current) return;
        didLongHoldRef.current = true;
        const boomed = onTriggerHoldBaseInstant();
        if (boomed) {
          stopHoldTimers();
          return;
        }
        startGreedLoop();
      }, BOTTLE_HOLD_CONFIG.baseHoldMs);
    }
  };

  const endPour = () => {
    if (!holdingRef.current) return;
    const wasLongHold = didLongHoldRef.current;
    const currentPhase = phaseRef.current;
    lastReleaseMsRef.current = performance.now();
    stopHoldTimers();

    if (wasLongHold) return;

    if (currentPhase === 'ready') {
      onTriggerTapWithSuspense(false);
    } else if (currentPhase === 'awaiting_pass') {
      onTriggerTapWithSuspense(true);
    }
  };

  const handleSafePass = () => {
    if (performance.now() - lastReleaseMsRef.current < 240 || isResolving) return;
    onPassTurn();
  };

  const prob = round.currentProbability;
  const meniscusHint =
    isHolding && holdStage === 'greed'
      ? `🔥 狂倒 +${holdTicks} 股!! 松手止流!!`
      : prob >= 0.5
        ? '⚠ 液面已高出杯口 · 随时决堤!!'
        : prob >= 0.22
          ? '表面张力鼓起 · 颤颤巍巍!!'
          : '谁倒漏出来谁干杯';

  return (
    <>
      <div className="playfield">
        <div
          className="pour-arena"
          onPointerDown={(e) => {
            e.preventDefault();
            startPour();
          }}
          onPointerUp={endPour}
          onPointerCancel={endPour}
          onPointerLeave={endPour}
          onContextMenu={(e) => e.preventDefault()}
          role="button"
          aria-label="按住往酒杯倒酒"
        >
          <canvas ref={canvasRef} className="pour-canvas" />

          <div className={`omikuji-counter-pill ${prob >= 0.5 || isHolding ? 'hot-pill' : ''}`}>
            {meniscusHint}
          </div>
        </div>
      </div>

      <div className="arcade-action-zone">
        {mode === 'dare' && round.phase === 'awaiting_pass' && !isHolding ? (
          <>
            <button
              type="button"
              className="arcade-btn arcade-btn-pass"
              disabled={isResolving}
              onClick={handleSafePass}
            >
              停壶交棒!
            </button>
            <button
              type="button"
              className="arcade-btn arcade-btn-greed"
              disabled={isResolving}
              onPointerDown={(e) => {
                e.preventDefault();
                startPour();
              }}
              onPointerUp={endPour}
              onPointerCancel={endPour}
              onPointerLeave={endPour}
              onContextMenu={(e) => e.preventDefault()}
            >
              再倒一点!!
            </button>
          </>
        ) : (
          <button
            type="button"
            className={`arcade-btn arcade-btn-main ${isHolding ? 'holding' : ''}`}
            disabled={isResolving}
            onPointerDown={(e) => {
              e.preventDefault();
              startPour();
            }}
            onPointerUp={endPour}
            onPointerCancel={endPour}
            onPointerLeave={endPour}
            onContextMenu={(e) => e.preventDefault()}
          >
            {isHolding
              ? holdStage === 'greed'
                ? '松手止流!!'
                : '倾倒中...'
              : isResolving
                ? '稳住别漏!!'
                : mode === 'dare'
                  ? '按住倒酒!!'
                  : '倒一口!!'}
          </button>
        )}
      </div>
    </>
  );
}
