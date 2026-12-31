import { useEffect, useRef, useState } from 'react';
import { assetUrl, type PlayMode } from '../../config/gameConfig';
import { audioHaptics } from '../../engine/audioHaptics';
import {
  canAddPhysicalHazard,
  getNextRevolverChamber,
  type DiscretePoolState,
} from '../../engine/discretePoolEngine';

interface RevolverGameProps {
  pool: DiscretePoolState;
  mode: PlayMode;
  blindMode: boolean;
  roundSerial: number;
  onFinishSpin: () => void;
  onCommitShot: (slotIndex: number, isGreed: boolean) => boolean;
  onSabotageAddBullet: () => void;
  onPassTurn: () => void;
  onMuzzleSpark: (isBoom: boolean) => void;
}

type MechPhase = 'idle' | 'spinning' | 'indexing' | 'cocking' | 'striking' | 'loading';

// 6 physical chambers in image coordinates (counter-clockwise so +60deg CW wheel rotation advances slot 0 -> 1 -> 2 -> 3 -> 4 -> 5 into exact 12 o'clock!)
const SLOT_IMAGE_COORDS = [0, 1, 2, 3, 4, 5].map((slotIdx) => {
  const deg = (240 - slotIdx * 60 + 360) % 360;
  const rad = (deg * Math.PI) / 180;
  return {
    slotIdx,
    left: `${50 + Math.cos(rad) * 29.2}%`,
    top: `${50 + Math.sin(rad) * 29.2}%`,
  };
});

export function RevolverGame({
  pool,
  mode,
  blindMode,
  roundSerial,
  onFinishSpin,
  onCommitShot,
  onSabotageAddBullet,
  onPassTurn,
  onMuzzleSpark,
}: RevolverGameProps) {
  // At rotationDeg = 30 + activeSlotIndex * 60, activeSlotIndex sits strictly at 12 o'clock (270deg)!
  const [wheelDeg, setWheelDeg] = useState(30);
  const [useSmoothIndex, setUseSmoothIndex] = useState(false);
  const [mechPhase, setMechPhase] = useState<MechPhase>('idle');
  const [smokeAtTop, setSmokeAtTop] = useState(false);
  const [muzzleFlash, setMuzzleFlash] = useState(false);
  const [droppingShell, setDroppingShell] = useState(false);

  const wheelDegRef = useRef(30);
  wheelDegRef.current = wheelDeg;
  const rafRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const clearAllTimers = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    clearAllTimers();
    setMechPhase('idle');
    setUseSmoothIndex(false);
    setSmokeAtTop(false);
    setMuzzleFlash(false);
    setDroppingShell(false);
    const startDeg = 30 + pool.activeSlotIndex * 60;
    setWheelDeg(startDeg);
    wheelDegRef.current = startDeg;
    return () => clearAllTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundSerial]);

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  /**
   * 60fps physics inertial free-spin with real pawl clicks every 60° crossing,
   * smoothly decelerating and locking onto exact 60° mechanical detent!
   */
  const runPhysicsSpin = (initialImpulse = 1050, onLanded?: () => void) => {
    if (mechPhase !== 'idle' && mechPhase !== 'loading') return;
    clearAllTimers();
    setUseSmoothIndex(false);
    setMechPhase('spinning');

    // Compute exact deterministic target landing angle aligned to a 60° detent after spin
    const startAngle = wheelDegRef.current;
    let angle = startAngle;
    let omega = Math.max(720, Math.min(1850, initialImpulse)); // deg/sec
    let lastDetent = Math.floor((angle - 30) / 60);
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;

      angle += omega * dt;
      // Exponential viscous bearing friction
      omega *= Math.pow(0.14, dt);

      const currentDetent = Math.floor((angle - 30) / 60);
      if (currentDetent > lastDetent) {
        lastDetent = currentDetent;
        audioHaptics.playRevolverRatchetTick(omega / 1400);
      }

      wheelDegRef.current = angle;
      setWheelDeg(angle);

      if (omega > 42) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        // Snap cleanly to the next 60° detent matching the shuffled pool's activeSlotIndex
        rafRef.current = null;
        if (onLanded) onLanded();
        else onFinishSpin();

        const snapped = Math.round((angle - 30) / 60) * 60 + 30;
        setUseSmoothIndex(true);
        wheelDegRef.current = snapped;
        setWheelDeg(snapped);
        audioHaptics.playRevolverIndex();

        schedule(() => {
          setUseSmoothIndex(false);
          setMechPhase('idle');
        }, 170);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  };

  // Sync visual angle cleanly whenever pool.activeSlotIndex changes right after a spin
  useEffect(() => {
    if (mechPhase === 'idle' && !pool.needsSpin) {
      const desiredMod = (30 + pool.activeSlotIndex * 60) % 360;
      const curMod = ((wheelDegRef.current % 360) + 360) % 360;
      const diff = ((desiredMod - curMod + 540) % 360) - 180;
      if (Math.abs(diff) > 1) {
        const nextDeg = wheelDegRef.current + diff;
        wheelDegRef.current = nextDeg;
        setWheelDeg(nextDeg);
      }
    }
  }, [mechPhase, pool.activeSlotIndex, pool.needsSpin]);

  /**
   * True 4-Stage Double-Action Revolver Trigger Cycle:
   * 1) Index strictly +60° (exact next intact chamber) with mechanical pawl click
   * 2) Pull top brass hammer back under spring tension (duration scales with B/R!)
   * 3) Snap hammer down in 40ms onto 12 o'clock primer
   * 4) Reveal physical fired dent + smoke (empty) OR muzzle blast (live)
   */
  const pullTrigger = (isGreed: boolean) => {
    if (mechPhase !== 'idle' || pool.phase === 'boom') return;
    if (pool.needsSpin) {
      runPhysicsSpin(1150);
      return;
    }

    const { targetSlot, clockwiseSteps } = getNextRevolverChamber(pool);
    const deltaDeg = clockwiseSteps * 60;

    // Stage 1: Exact mechanical cylinder indexing (+60° per step)
    setMechPhase('indexing');
    setUseSmoothIndex(true);
    const nextAngle = wheelDegRef.current + deltaDeg;
    wheelDegRef.current = nextAngle;
    setWheelDeg(nextAngle);
    audioHaptics.playRevolverIndex();

    // Stage 2: Hammer cocks backward under rising suspense
    const cockDuration =
      pool.currentProbability >= 0.5
        ? 400
        : pool.currentProbability >= 0.3
          ? 290
          : 190;

    schedule(() => {
      setMechPhase('cocking');
      audioHaptics.playRevolverHammerCock();

      // Stage 3: Hammer snaps down hard onto firing pin!
      schedule(() => {
        setMechPhase('striking');
        schedule(() => {
          const boomed = onCommitShot(targetSlot, isGreed);
          onMuzzleSpark(boomed);
          if (boomed) {
            setMuzzleFlash(true);
            schedule(() => setMuzzleFlash(false), 380);
          } else {
            setSmokeAtTop(true);
            schedule(() => setSmokeAtTop(false), 900);
          }
          setMechPhase('idle');
          setUseSmoothIndex(false);
        }, 48);
      }, cockDuration);
    }, 175);
  };

  const handleLoadExtraBullet = () => {
    if (mechPhase !== 'idle' || !canAddPhysicalHazard(pool)) return;
    setMechPhase('loading');
    setDroppingShell(true);
    audioHaptics.playRevolverLoadShell();

    schedule(() => {
      setDroppingShell(false);
      runPhysicsSpin(1380, () => {
        onSabotageAddBullet();
      });
    }, 340);
  };

  const handleWheelPointerDown = (e: React.PointerEvent) => {
    swipeStartRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
  };

  const handleWheelPointerUp = (e: React.PointerEvent) => {
    if (!swipeStartRef.current) return;
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = e.clientY - swipeStartRef.current.y;
    const dist = Math.hypot(dx, dy);
    const dt = Math.max(40, performance.now() - swipeStartRef.current.time);
    swipeStartRef.current = null;

    if (mechPhase !== 'idle' || pool.phase === 'boom') return;

    // Swipe across cylinder -> manual inertial spin (allowed on initial spin!)
    if (pool.needsSpin) {
      const velocity = Math.min(1800, Math.max(850, (dist / dt) * 1400));
      runPhysicsSpin(velocity);
      return;
    }

    // Tap cylinder directly -> pull trigger
    if (dist < 24) {
      pullTrigger(mode === 'dare' && pool.phase === 'awaiting_pass');
    }
  };

  const busy = mechPhase !== 'idle';
  const canSabotage = mode === 'dare' && pool.phase === 'awaiting_pass' && canAddPhysicalHazard(pool);

  return (
    <>
      <div className="playfield">
        <div className="revolver-arena">
          <div
            className={`revolver-stage ${mechPhase === 'striking' ? 'revolver-recoil' : ''}`}
            onPointerDown={handleWheelPointerDown}
            onPointerUp={handleWheelPointerUp}
            role="button"
            aria-label="黄铜左轮弹仓"
          >
            {/* Physical Brushed-Brass Double-Action Hammer Assembly at 12 o'clock */}
            <div className={`revolver-hammer phase-${mechPhase}`} aria-hidden="true">
              <svg viewBox="0 0 64 56" className="hammer-svg">
                <defs>
                  <linearGradient id="brassHammer" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#ffe194" />
                    <stop offset="50%" stopColor="#c78a2b" />
                    <stop offset="100%" stopColor="#5e3a12" />
                  </linearGradient>
                </defs>
                {/* Hammer spur & striking beak */}
                <path
                  d="M22 6 C22 2, 42 2, 42 6 L45 20 L38 28 L35 46 L29 46 L26 28 L19 20 Z"
                  fill="url(#brassHammer)"
                  stroke="#120906"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                <circle cx="32" cy="18" r="4" fill="#1b100a" stroke="#ffd56b" strokeWidth="1.5" />
                <polygon points="28,45 36,45 32,54" fill="#ff4c29" stroke="#120906" strokeWidth="2" />
              </svg>
            </div>

            {/* Firing Pin Smoke / Muzzle Flash at exact 12 o'clock chamber */}
            {smokeAtTop && <div className="chamber-smoke-puff" aria-hidden="true" />}
            {muzzleFlash && <div className="chamber-muzzle-blast" aria-hidden="true" />}

            {/* Animated Dropping Brass Cartridge when adding a bullet */}
            {droppingShell && (
              <div className="shell-drop-fx" aria-hidden="true">
                <span className="shell-brass-body" />
              </div>
            )}

            <div className="revolver-bezel" aria-hidden="true" />

            <div
              className={`revolver-wheel ${useSmoothIndex ? 'smooth-detent' : ''}`}
              style={{ transform: `rotate(${wheelDeg}deg)` }}
            >
              <img
                src={assetUrl('assets/brass-revolver.webp')}
                alt="复古黄铜雕花左轮弹仓"
                className="revolver-img"
                draggable={false}
              />

              {/* Truthful Per-Chamber Physical Evidence rotating WITH the cylinder */}
              {SLOT_IMAGE_COORDS.map((c) => {
                const status = pool.slots[c.slotIdx];
                const isSpentSafe = status === 'used_safe';
                const isSpentBoom = status === 'used_boom';
                return (
                  <span
                    key={c.slotIdx}
                    className={`chamber-slot-marker ${
                      isSpentSafe ? 'spent-safe' : isSpentBoom ? 'spent-boom' : 'concealed'
                    }`}
                    style={{ left: c.left, top: c.top }}
                  >
                    {isSpentSafe && <span className="primer-dent" />}
                    {isSpentBoom && <span className="blast-scorch" />}
                  </span>
                );
              })}
            </div>

            {/* Initial Spin Invitation Overlay */}
            {pool.needsSpin && mechPhase === 'idle' && (
              <div className="spin-prompt-chip">↻ 划动转轮甩仓洗弹!</div>
            )}
          </div>

          {/* Truthful Physical Bullet Counter (Live Bullets vs Remaining Intact Chambers) */}
          <div className="ammo-rack" aria-label="物理弹仓实况">
            {Array.from({ length: pool.totalSlots }, (_, i) => {
              const isLiveIcon = i < pool.liveCount;
              const isSpentSlot = i >= pool.intactCount;
              return (
                <span
                  key={i}
                  className={`ammo-chip ${
                    isSpentSlot ? 'spent' : isLiveIcon ? 'live-brass' : 'unfired-empty'
                  }`}
                />
              );
            })}
            <span className="ammo-label">
              {blindMode
                ? `剩 ${pool.intactCount} 仓 · 弹数隐藏`
                : `藏 ${pool.liveCount} 弹 / 剩 ${pool.intactCount} 仓`}
            </span>
          </div>
        </div>
      </div>

      <div className="arcade-action-zone">
        {pool.needsSpin ? (
          <button
            type="button"
            className="arcade-btn arcade-btn-main"
            disabled={busy}
            onClick={() => runPhysicsSpin(1280)}
          >
            {mechPhase === 'spinning' ? '洗仓中...' : '甩轮洗仓!!'}
          </button>
        ) : mode === 'dare' && pool.phase === 'awaiting_pass' ? (
          <div className="dare-tri-row">
            <button
              type="button"
              className="arcade-btn arcade-btn-pass compact"
              disabled={busy}
              onClick={onPassTurn}
            >
              交棒!
            </button>
            <button
              type="button"
              className="arcade-btn arcade-btn-greed compact"
              disabled={busy}
              onClick={() => pullTrigger(true)}
            >
              连扣!!
            </button>
            {canSabotage && (
              <button
                type="button"
                className="arcade-btn arcade-btn-sabotage compact"
                disabled={busy}
                onClick={handleLoadExtraBullet}
              >
                +1弹洗仓!
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="arcade-btn arcade-btn-main"
            disabled={busy}
            onClick={() => pullTrigger(false)}
          >
            {mechPhase === 'indexing'
              ? '进位锁仓...'
              : mechPhase === 'cocking'
                ? '击锤拉满!!'
                : mechPhase === 'striking'
                  ? '击发!!'
                  : '扣动扳机!!'}
          </button>
        )}
      </div>
    </>
  );
}
