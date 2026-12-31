import { useEffect, useMemo, useRef, useState } from 'react';
import { BOTTLE_HOLD_CONFIG, assetUrl, type PlayMode } from '../../config/gameConfig';
import type { RoundState } from '../../engine/probabilityEngine';

interface BottleGameProps {
  round: RoundState;
  mode: PlayMode;
  blindMode: boolean;
  isResolving: boolean;
  onTriggerTapWithSuspense: (isGreed: boolean) => void;
  onTriggerHoldBaseInstant: () => boolean;
  onTriggerHoldTick: () => boolean;
  onPassTurn: () => void;
}

export function BottleGame({
  round,
  mode,
  blindMode,
  isResolving,
  onTriggerTapWithSuspense,
  onTriggerHoldBaseInstant,
  onTriggerHoldTick,
  onPassTurn,
}: BottleGameProps) {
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

  const steamWisps = useMemo(
    () =>
      Array.from({ length: 12 }, (_, idx) => ({
        id: idx,
        left: `${36 + ((idx * 19) % 28)}%`,
        size: `${5 + (idx % 4) * 2.5}px`,
        delay: `${(idx * 0.17) % 1.3}s`,
      })),
    []
  );

  const startHold = () => {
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

  const endHold = () => {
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
  const meterRatio = blindMode ? Math.min(0.95, 0.12 + round.step * 0.1) : prob;
  // Brass gauge needle angle from -78deg (calm) to +78deg (redline)
  const needleAngle = -78 + meterRatio * 156;
  const corkLiftPx = Math.round(meterRatio * 14 + (isHolding ? 6 : 0));
  const bubbleDur = Math.max(0.36, 1.45 - prob * 0.95 - (isHolding ? 0.35 : 0));

  return (
    <>
      <div className="playfield">
        {/* Bespoke Arcade Brass Pressure Gauge above Bottle */}
        <div className={`pressure-gauge-hud ${prob >= 0.55 || isHolding ? 'redline' : ''}`}>
          <svg viewBox="0 0 220 92" className="gauge-svg" aria-hidden="true">
            <defs>
              <linearGradient id="gaugeArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#7cb077" />
                <stop offset="45%" stopColor="#f2b84b" />
                <stop offset="78%" stopColor="#f0672c" />
                <stop offset="100%" stopColor="#ff291a" />
              </linearGradient>
            </defs>
            <path
              d="M 24 82 A 86 86 0 0 1 196 82"
              fill="none"
              stroke="rgba(16, 10, 7, 0.85)"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <path
              d="M 24 82 A 86 86 0 0 1 196 82"
              fill="none"
              stroke="url(#gaugeArcGrad)"
              strokeWidth="9"
              strokeLinecap="round"
              opacity="0.92"
            />
            {/* Tick marks */}
            {[-72, -36, 0, 36, 72].map((deg) => (
              <line
                key={deg}
                x1="110"
                y1="6"
                x2="110"
                y2="16"
                stroke="#fff2d4"
                strokeWidth="2.5"
                transform={`rotate(${deg} 110 82)`}
                opacity="0.85"
              />
            ))}
            {/* Jittering Physical Needle */}
            <g
              className={isHolding || prob >= 0.55 ? 'needle-jitter' : ''}
              style={{
                transformOrigin: '110px 82px',
                transform: `rotate(${needleAngle}deg)`,
                transition: 'transform 0.24s cubic-bezier(0.22, 1.35, 0.36, 1)',
              }}
            >
              <polygon points="106,82 114,82 110,16" fill="#ff4226" stroke="#180d08" strokeWidth="1.5" />
              <circle cx="110" cy="82" r="9" fill="#e9a944" stroke="#1a0f09" strokeWidth="3" />
            </g>
          </svg>
          <span className="gauge-tag">
            {isHolding ? '⚡ 极限憋压中!!' : prob >= 0.55 ? '⚠ 红区爆压' : '气压表'}
          </span>
        </div>

        <div
          className={`bottle-arena ${isResolving ? 'prop-suspense' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            startHold();
          }}
          onPointerUp={endHold}
          onPointerCancel={endHold}
          onPointerLeave={endHold}
          onContextMenu={(e) => e.preventDefault()}
          role="button"
          aria-label="高压清酒瓶充压"
        >
          <div className="bottle-bubbles" aria-hidden="true">
            {steamWisps.map((b) => (
              <span
                key={b.id}
                className="bubble-dot"
                style={
                  {
                    left: b.left,
                    width: b.size,
                    height: b.size,
                    animationDelay: b.delay,
                    '--dur': `${bubbleDur}s`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          <div
            className={`bottle-wrap ${
              isHolding || isResolving ? 'charging' : prob >= 0.42 ? 'hot-tremble' : ''
            }`}
            style={{
              transform: `translateY(-${Math.round(corkLiftPx * 0.35)}px) scale(${1 + prob * 0.08 + (isHolding ? 0.04 : 0)})`,
            }}
          >
            <img
              src={assetUrl('assets/sake-bottle.webp')}
              alt="高压清酒瓶"
              className="bottle-img"
              draggable={false}
            />
          </div>

          {isHolding && holdStage === 'greed' && (
            <div className="hold-comic-stamp">🔥 憋压 +{holdTicks}!! 松手甩锅!!</div>
          )}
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
              交棒!
            </button>
            <button
              type="button"
              className="arcade-btn arcade-btn-greed"
              disabled={isResolving}
              onPointerDown={(e) => {
                e.preventDefault();
                startHold();
              }}
              onPointerUp={endHold}
              onPointerCancel={endHold}
              onPointerLeave={endHold}
              onContextMenu={(e) => e.preventDefault()}
            >
              再憋一把!!
            </button>
          </>
        ) : (
          <button
            type="button"
            className={`arcade-btn arcade-btn-main ${isHolding ? 'holding' : ''}`}
            disabled={isResolving}
            onPointerDown={(e) => {
              e.preventDefault();
              startHold();
            }}
            onPointerUp={endHold}
            onPointerCancel={endHold}
            onPointerLeave={endHold}
            onContextMenu={(e) => e.preventDefault()}
          >
            {isHolding
              ? holdStage === 'greed'
                ? '松手甩锅!!'
                : '注压中...'
              : isResolving
                ? '屏息!!'
                : mode === 'dare'
                  ? '按住充压!!'
                  : '打气!!'}
          </button>
        )}
      </div>
    </>
  );
}
