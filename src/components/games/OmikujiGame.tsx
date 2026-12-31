import { useEffect, useRef, useState } from 'react';
import { assetUrl, type PlayMode } from '../../config/gameConfig';
import { audioHaptics } from '../../engine/audioHaptics';
import {
  canAddPhysicalHazard,
  type DiscretePoolState,
} from '../../engine/discretePoolEngine';

interface OmikujiGameProps {
  pool: DiscretePoolState;
  mode: PlayMode;
  blindMode: boolean;
  roundSerial: number;
  onCommitStick: (slotIndex: number, isGreed: boolean) => boolean;
  onSabotageInsertRed: () => void;
  onPassTurn: () => void;
}

export function OmikujiGame({
  pool,
  mode,
  blindMode,
  roundSerial,
  onCommitStick,
  onSabotageInsertRed,
  onPassTurn,
}: OmikujiGameProps) {
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [pullProgress, setPullProgress] = useState(0); // 0..1
  const [revealingIdx, setRevealingIdx] = useState<number | null>(null);
  const [revealedType, setRevealedType] = useState<'safe' | 'boom' | null>(null);
  const [shakerRattle, setShakerRattle] = useState(false);

  const dragStartYRef = useRef<number | null>(null);
  const lastSoundStepRef = useRef(0);
  const autoRafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const cleanup = () => {
    if (autoRafRef.current !== null) {
      cancelAnimationFrame(autoRafRef.current);
      autoRafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    cleanup();
    setDraggingIdx(null);
    setPullProgress(0);
    setRevealingIdx(null);
    setRevealedType(null);
    setShakerRattle(false);
    return () => cleanup();
  }, [roundSerial]);

  const busy = revealingIdx !== null || shakerRattle;

  const finalizeDraw = (slotIdx: number) => {
    const isGreed = mode === 'dare' && pool.phase === 'awaiting_pass';
    const slotStatus = pool.slots[slotIdx];
    const isBoom = slotStatus === 'intact_boom';

    setDraggingIdx(null);
    setRevealingIdx(slotIdx);
    setPullProgress(1);
    setRevealedType(isBoom ? 'boom' : 'safe');
    audioHaptics.playBambooReveal(isBoom);

    timerRef.current = window.setTimeout(() => {
      onCommitStick(slotIdx, isGreed);
      if (!isBoom) {
        setRevealingIdx(null);
        setRevealedType(null);
        setPullProgress(0);
      }
    }, isBoom ? 480 : 420);
  };

  /** Smooth slow-reveal auto-pull when player taps a stick or hits CTA button */
  const autoSlowDraw = (slotIdx: number) => {
    if (busy || pool.phase === 'boom') return;
    const status = pool.slots[slotIdx];
    if (status !== 'intact_safe' && status !== 'intact_boom') return;

    cleanup();
    setDraggingIdx(slotIdx);
    setPullProgress(0);
    lastSoundStepRef.current = 0;

    const totalMs = pool.currentProbability >= 0.35 ? 620 : 440;
    const start = performance.now();

    const step = (now: number) => {
      const rawT = Math.min(1, (now - start) / totalMs);
      // Ease-out slowing down dramatically during the last 25% suspense tip reveal!
      const eased = rawT < 0.7 ? (rawT / 0.7) * 0.74 : 0.74 + ((rawT - 0.7) / 0.3) * 0.26;
      setPullProgress(eased);

      const soundBucket = Math.floor(eased * 6);
      if (soundBucket > lastSoundStepRef.current) {
        lastSoundStepRef.current = soundBucket;
        audioHaptics.playBambooSlide(eased);
      }

      if (rawT < 1) {
        autoRafRef.current = requestAnimationFrame(step);
      } else {
        autoRafRef.current = null;
        finalizeDraw(slotIdx);
      }
    };

    autoRafRef.current = requestAnimationFrame(step);
  };

  const handleStickPointerDown = (slotIdx: number, e: React.PointerEvent) => {
    if (busy || pool.phase === 'boom') return;
    const status = pool.slots[slotIdx];
    if (status !== 'intact_safe' && status !== 'intact_boom') return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDraggingIdx(slotIdx);
    setPullProgress(0.06);
    dragStartYRef.current = e.clientY;
    lastSoundStepRef.current = 0;
    audioHaptics.playBambooSlide(0.1);
  };

  const handleStickPointerMove = (slotIdx: number, e: React.PointerEvent) => {
    if (draggingIdx !== slotIdx || dragStartYRef.current === null || busy) return;
    const dy = dragStartYRef.current - e.clientY; // positive when dragging UP
    const raw = Math.max(0, Math.min(1, dy / 140));
    // Tactile resistance in the last 22% so players feel the suspense right before tip reveal!
    const p = raw < 0.72 ? raw : 0.72 + (raw - 0.72) * 0.85;
    setPullProgress(Math.min(1, p));

    const soundBucket = Math.floor(p * 7);
    if (soundBucket > lastSoundStepRef.current) {
      lastSoundStepRef.current = soundBucket;
      audioHaptics.playBambooSlide(p);
      if (p > 0.7) audioHaptics.vibrate(10);
    }

    if (p >= 0.92) {
      dragStartYRef.current = null;
      finalizeDraw(slotIdx);
    }
  };

  const handleStickPointerUp = (slotIdx: number) => {
    if (draggingIdx !== slotIdx || dragStartYRef.current === null) return;
    dragStartYRef.current = null;
    if (pullProgress < 0.14) {
      // Quick tap -> smooth suspenseful auto-draw!
      autoSlowDraw(slotIdx);
    } else if (pullProgress >= 0.72) {
      // Released near the top -> complete the dramatic draw!
      finalizeDraw(slotIdx);
    } else {
      // Slid back down into shaker!
      setDraggingIdx(null);
      setPullProgress(0);
    }
  };

  const drawRandomIntactStick = () => {
    const intact = pool.slots
      .map((s, idx) => (s === 'intact_safe' || s === 'intact_boom' ? idx : -1))
      .filter((idx) => idx >= 0);
    if (intact.length === 0) return;
    autoSlowDraw(intact[Math.floor(Math.random() * intact.length)]);
  };

  const handleSabotageRedStick = () => {
    if (busy || !canAddPhysicalHazard(pool)) return;
    setShakerRattle(true);
    audioHaptics.playBambooSlide(0.9);
    audioHaptics.vibrate([22, 40, 22, 40, 30]);
    timerRef.current = window.setTimeout(() => {
      onSabotageInsertRed();
      setShakerRattle(false);
    }, 460);
  };

  const intactIndices = pool.slots
    .map((s, i) => (s === 'intact_safe' || s === 'intact_boom' ? i : -1))
    .filter((i) => i >= 0);

  const canSabotage = mode === 'dare' && pool.phase === 'awaiting_pass' && canAddPhysicalHazard(pool);

  return (
    <>
      <div className="playfield">
        <div className="omikuji-arena">
          {/* Interactive Fan of Real Remaining Bamboo Sticks protruding from Shaker Mouth */}
          <div className="sticks-fan" aria-label="御神签竹签">
            {pool.slots.map((status, slotIdx) => {
              const isUsed = status === 'used_safe' || status === 'used_boom';
              const isRevealing = revealingIdx === slotIdx;
              if (isUsed && !isRevealing) return null;

              const posInFan = intactIndices.indexOf(slotIdx);
              const fanCount = Math.max(1, intactIndices.length);
              const spread = fanCount === 1 ? 0 : (posInFan / (fanCount - 1) - 0.5) * 2; // -1..1
              const fanAngle = spread * Math.min(26, fanCount * 3.8);
              const fanOffsetX = spread * Math.min(54, fanCount * 8.5);

              const isActive = draggingIdx === slotIdx || isRevealing;
              const liftPx = isActive ? Math.round(pullProgress * 158) : 0;
              const tipVisible = isRevealing || (isActive && pullProgress > 0.78);
              const isCrimsonTip =
                (isRevealing && revealedType === 'boom') ||
                (isActive && pullProgress > 0.9 && status === 'intact_boom');

              return (
                <div
                  key={slotIdx}
                  className={`bamboo-stick ${isActive ? 'pulling' : ''} ${
                    isActive && pullProgress > 0.65 ? 'tremble' : ''
                  } ${isRevealing ? (revealedType === 'boom' ? 'revealed-boom' : 'revealed-safe') : ''}`}
                  style={{
                    transform: isActive
                      ? `translateX(${fanOffsetX * 0.25}px) translateY(${-liftPx}px) rotate(0deg) scale(1.08)`
                      : `translateX(${fanOffsetX}px) rotate(${fanAngle}deg)`,
                    zIndex: isActive ? 20 : 6 + posInFan,
                  }}
                  onPointerDown={(e) => handleStickPointerDown(slotIdx, e)}
                  onPointerMove={(e) => handleStickPointerMove(slotIdx, e)}
                  onPointerUp={() => handleStickPointerUp(slotIdx)}
                  onPointerCancel={() => {
                    setDraggingIdx(null);
                    setPullProgress(0);
                  }}
                  role="button"
                  aria-label={`第 ${slotIdx + 1} 根竹签，向上拖动抽出`}
                >
                  <div className="bamboo-head-notch" />
                  <div className="bamboo-shaft">
                    <span className="bamboo-node" />
                  </div>
                  <div
                    className={`bamboo-tip ${
                      tipVisible
                        ? isCrimsonTip
                          ? 'tip-crimson'
                          : 'tip-safe'
                        : 'tip-hidden'
                    }`}
                  >
                    {tipVisible && (isCrimsonTip ? '飲' : '安')}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Handcrafted Nano Banana Hexagonal Omikuji Shaker Box */}
          <div className={`omikuji-box-wrap ${shakerRattle ? 'rattle-shake' : ''}`}>
            <img
              src={assetUrl('assets/omikuji-shaker.webp')}
              alt="复古木质御神签筒"
              className="omikuji-box-img"
              draggable={false}
            />
          </div>

          {/* Physical Remaining Stick Counter */}
          <div className="omikuji-counter-pill">
            {draggingIdx !== null && pullProgress > 0.55
              ? '⚠ 屏息！签尾即将露出!!'
              : blindMode
                ? `筒内剩 ${pool.intactCount} 签 · 向上慢拉抽签`
                : `藏 ${pool.liveCount} 支红签 / 筒内剩 ${pool.intactCount} 签`}
          </div>
        </div>
      </div>

      <div className="arcade-action-zone">
        {mode === 'dare' && pool.phase === 'awaiting_pass' ? (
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
              onClick={drawRandomIntactStick}
            >
              再抽一签!!
            </button>
            {canSabotage && (
              <button
                type="button"
                className="arcade-btn arcade-btn-sabotage compact"
                disabled={busy}
                onClick={handleSabotageRedStick}
              >
                +1红签洗筒!
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="arcade-btn arcade-btn-main"
            disabled={busy}
            onClick={drawRandomIntactStick}
          >
            {busy ? '签尾揭晓中!!' : '上拉抽签 / 盲抽一根!!'}
          </button>
        )}
      </div>
    </>
  );
}
