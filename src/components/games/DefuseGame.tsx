import { useEffect, useMemo, useRef, useState } from 'react';
import { assetUrl, type PlayMode } from '../../config/gameConfig';
import { audioHaptics } from '../../engine/audioHaptics';
import type { DiscretePoolState } from '../../engine/discretePoolEngine';

interface DefuseGameProps {
  pool: DiscretePoolState;
  mode: PlayMode;
  blindMode: boolean;
  roundSerial: number;
  onCommitCut: (slotIndex: number, isGreed: boolean, normX: number, normY: number) => boolean;
  onPassTurn: () => void;
}

const WIRE_PALETTE = [
  { name: '朱红', main: '#e24429', stripe: '#ffb691' },
  { name: '琥珀', main: '#eba234', stripe: '#fff0b8' },
  { name: '青瓷', main: '#42b3b8', stripe: '#bff6f8' },
  { name: '象牙', main: '#e8dbc2', stripe: '#ffffff' },
  { name: '靛青', main: '#4274b5', stripe: '#a9d2fa' },
  { name: '松绿', main: '#5aa658', stripe: '#c5f5c2' },
  { name: '绛紫', main: '#a84f82', stripe: '#f5c0df' },
  { name: '焦糖', main: '#c47135', stripe: '#f8d0a3' },
  { name: '银灰', main: '#8a867f', stripe: '#dfd9d0' },
  { name: '明金', main: '#e6c83b', stripe: '#fff9c4' },
];

/**
 * Wide-spaced HORIZONTAL braided cables stacked vertically across generous mobile height
 * (~44-58px vertical spacing per wire!) so tipsy fingers NEVER accidentally brush neighboring wires!
 * Swipe vertically across any wire — or tap the wire directly — to snip it cleanly!
 */
export function DefuseGame({
  pool,
  mode,
  blindMode,
  roundSerial,
  onCommitCut,
  onPassTurn,
}: DefuseGameProps) {
  const [cuttingIdx, setCuttingIdx] = useState<number | null>(null);
  const [slashTrail, setSlashTrail] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [arcBolt, setArcBolt] = useState(false);

  const wireStageRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeCutDoneRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setCuttingIdx(null);
    setSlashTrail(null);
    setArcBolt(false);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [roundSerial]);

  const svgH = 290;
  const wires = useMemo(() => {
    const n = pool.totalSlots;
    const topPad = 24;
    const botPad = 24;
    const usable = svgH - topPad - botPad;
    return Array.from({ length: n }, (_, i) => {
      const frac = n === 1 ? 0.5 : i / (n - 1);
      const y = topPad + frac * usable;
      // Gentle organic slack sag downward
      const sag = 6 + (i % 2) * 5;
      const palette = WIRE_PALETTE[i % WIRE_PALETTE.length];
      return { index: i, y, sag, palette };
    });
  }, [pool.totalSlots]);

  const busy = cuttingIdx !== null;

  const snipWire = (
    slotIdx: number,
    slashVisual?: { x1: number; y1: number; x2: number; y2: number }
  ) => {
    if (busy || pool.phase === 'boom') return;
    const status = pool.slots[slotIdx];
    if (status !== 'intact_safe' && status !== 'intact_boom') return;

    const isGreed = mode === 'dare' && pool.phase === 'awaiting_pass';
    const isBoom = status === 'intact_boom';
    const w = wires[slotIdx];

    setCuttingIdx(slotIdx);
    if (slashVisual) {
      setSlashTrail(slashVisual);
    } else if (w) {
      setSlashTrail({ x1: 158, y1: w.y - 24, x2: 174, y2: w.y + 28 });
    }
    audioHaptics.playWireSnip(isBoom);

    if (isBoom) setArcBolt(true);

    const normY = w ? 0.36 + (w.y / svgH) * 0.38 : 0.55;
    timerRef.current = window.setTimeout(() => {
      setSlashTrail(null);
      onCommitCut(slotIdx, isGreed, 0.5, normY);
      setCuttingIdx(null);
      if (isBoom) {
        window.setTimeout(() => setArcBolt(false), 450);
      }
    }, isBoom ? 260 : 175);
  };

  const handleBoardPointerDown = (e: React.PointerEvent) => {
    if (busy || pool.phase === 'boom') return;
    const rect = wireStageRef.current?.getBoundingClientRect();
    if (!rect) return;
    swipeStartRef.current = {
      x: ((e.clientX - rect.left) / rect.width) * 330,
      y: ((e.clientY - rect.top) / rect.height) * svgH,
    };
    swipeCutDoneRef.current = false;
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    if (!swipeStartRef.current || swipeCutDoneRef.current || busy || pool.phase === 'boom') return;
    const rect = wireStageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const curX = ((e.clientX - rect.left) / rect.width) * 330;
    const curY = ((e.clientY - rect.top) / rect.height) * svgH;
    const prev = swipeStartRef.current;
    const dy = Math.abs(curY - prev.y);

    // Swipe vertically across any horizontal cable (inside middle active zone x: 55..275)
    if (dy > 14 && curX > 45 && curX < 285) {
      const minY = Math.min(prev.y, curY);
      const maxY = Math.max(prev.y, curY);
      const crossed = wires.find((w) => {
        const st = pool.slots[w.index];
        const midY = w.y + w.sag * 0.5;
        return (
          (st === 'intact_safe' || st === 'intact_boom') &&
          midY >= minY - 4 &&
          midY <= maxY + 4
        );
      });
      if (crossed) {
        swipeCutDoneRef.current = true;
        snipWire(crossed.index, { x1: prev.x, y1: prev.y, x2: curX, y2: curY });
      }
    }
  };

  const handleBoardPointerUp = () => {
    swipeStartRef.current = null;
    swipeCutDoneRef.current = false;
  };

  const cutRandomWire = () => {
    const intact = pool.slots
      .map((s, idx) => (s === 'intact_safe' || s === 'intact_boom' ? idx : -1))
      .filter((idx) => idx >= 0);
    if (intact.length === 0) return;
    snipWire(intact[Math.floor(Math.random() * intact.length)]);
  };

  return (
    <>
      <div className="playfield">
        <div className="defuse-arena">
          {/* Compact Top Showa Brass Timer Housing */}
          <div
            className={`timer-box-wrap compact ${
              pool.currentProbability >= 0.4 ? 'warning-pulse' : ''
            } ${arcBolt ? 'short-circuit' : ''}`}
          >
            <img
              src={assetUrl('assets/defuse-timer-box.webp')}
              alt="昭和黄铜铁壳引信定时器"
              className="timer-box-img"
              draggable={false}
            />
            <span className={`timer-led-dot ${pool.currentProbability >= 0.4 ? 'fast' : ''}`} />
          </div>

          {/* Spacious Horizontal Cable Rack (Wide Vertical Spacing — Zero Misclick!) */}
          <div
            ref={wireStageRef}
            className="wires-board horizontal"
            onPointerDown={handleBoardPointerDown}
            onPointerMove={handleBoardPointerMove}
            onPointerUp={handleBoardPointerUp}
            onPointerCancel={handleBoardPointerUp}
            aria-label="宽间距横排导线剪线区"
          >
            <svg viewBox={`0 0 330 ${svgH}`} className="wires-svg">
              {/* Left & Right Forged Iron Terminal Rails */}
              <rect
                x="8"
                y="6"
                width="26"
                height={svgH - 12}
                rx="7"
                fill="#241610"
                stroke="#c78a2b"
                strokeWidth="2.5"
              />
              <rect
                x="296"
                y="6"
                width="26"
                height={svgH - 12}
                rx="7"
                fill="#241610"
                stroke="#c78a2b"
                strokeWidth="2.5"
              />

              {wires.map((w) => {
                const status = pool.slots[w.index];
                const isCut = status === 'used_safe' || status === 'used_boom';
                const isBoomWire = status === 'used_boom';
                const midY = w.y + w.sag;

                return (
                  <g key={w.index}>
                    {/* Left & Right Brass Binding Posts */}
                    <circle cx="21" cy={w.y} r="6" fill="#d99b38" stroke="#140a06" strokeWidth="2" />
                    <circle cx="309" cy={w.y} r="6" fill="#d99b38" stroke="#140a06" strokeWidth="2" />

                    {!isCut ? (
                      <g
                        className="intact-wire-group"
                        onClick={() => snipWire(w.index)}
                        style={{ cursor: 'pointer' }}
                      >
                        {/* Wide forgiving tap zone */}
                        <path
                          d={`M 27 ${w.y} Q 165 ${midY} 303 ${w.y}`}
                          fill="none"
                          stroke="transparent"
                          strokeWidth="34"
                        />
                        {/* Thick Comic Ink Outline */}
                        <path
                          d={`M 27 ${w.y} Q 165 ${midY} 303 ${w.y}`}
                          fill="none"
                          stroke="#120906"
                          strokeWidth="15"
                          strokeLinecap="round"
                        />
                        {/* Vintage Colored Cable Jacket */}
                        <path
                          d={`M 27 ${w.y} Q 165 ${midY} 303 ${w.y}`}
                          fill="none"
                          stroke={w.palette.main}
                          strokeWidth="10"
                          strokeLinecap="round"
                        />
                        {/* Braided Textile Sheen */}
                        <path
                          d={`M 27 ${w.y} Q 165 ${midY} 303 ${w.y}`}
                          fill="none"
                          stroke={w.palette.stripe}
                          strokeWidth="3"
                          strokeDasharray="8 9"
                          strokeLinecap="round"
                          opacity="0.72"
                        />
                      </g>
                    ) : (
                      /* Physically severed left & right wire tails hanging limp! */
                      <g className="severed-wire-group">
                        <path
                          d={`M 27 ${w.y} Q 80 ${w.y + 4} 118 ${w.y + 20}`}
                          fill="none"
                          stroke="#120906"
                          strokeWidth="12"
                          strokeLinecap="round"
                        />
                        <path
                          d={`M 27 ${w.y} Q 80 ${w.y + 4} 118 ${w.y + 20}`}
                          fill="none"
                          stroke={w.palette.main}
                          strokeWidth="7.5"
                          strokeLinecap="round"
                          opacity="0.58"
                        />
                        <circle
                          cx="118"
                          cy={w.y + 20}
                          r="4"
                          fill={isBoomWire ? '#ff3a22' : '#d6b47c'}
                        />

                        <path
                          d={`M 303 ${w.y} Q 250 ${w.y + 4} 214 ${w.y + 20}`}
                          fill="none"
                          stroke="#120906"
                          strokeWidth="12"
                          strokeLinecap="round"
                        />
                        <path
                          d={`M 303 ${w.y} Q 250 ${w.y + 4} 214 ${w.y + 20}`}
                          fill="none"
                          stroke={w.palette.main}
                          strokeWidth="7.5"
                          strokeLinecap="round"
                          opacity="0.58"
                        />
                        <circle
                          cx="214"
                          cy={w.y + 20}
                          r="4"
                          fill={isBoomWire ? '#ff3a22' : '#d6b47c'}
                        />
                      </g>
                    )}
                  </g>
                );
              })}

              {slashTrail && (
                <line
                  x1={slashTrail.x1}
                  y1={slashTrail.y1}
                  x2={slashTrail.x2}
                  y2={slashTrail.y2}
                  stroke="#fff5c0"
                  strokeWidth="6"
                  strokeLinecap="round"
                  className="blade-slash-line"
                />
              )}

              {arcBolt && (
                <polyline
                  points="32,35 120,90 95,155 215,170 180,235 295,250"
                  fill="none"
                  stroke="#9cf8ff"
                  strokeWidth="6"
                  strokeLinejoin="round"
                  className="arc-bolt-fx"
                />
              )}
            </svg>
          </div>

          <div className="omikuji-counter-pill">
            {blindMode
              ? `剩 ${pool.intactCount} 根导线 · 点选或划断!`
              : `藏 ${pool.liveCount} 根火线 / 剩 ${pool.intactCount} 根导线 · 点选或划断`}
          </div>
        </div>
      </div>

      <div className="arcade-action-zone">
        {mode === 'dare' && pool.phase === 'awaiting_pass' ? (
          <>
            <button
              type="button"
              className="arcade-btn arcade-btn-pass"
              disabled={busy}
              onClick={onPassTurn}
            >
              交棒!
            </button>
            <button
              type="button"
              className="arcade-btn arcade-btn-greed"
              disabled={busy}
              onClick={cutRandomWire}
            >
              连剪一根!!
            </button>
          </>
        ) : (
          <button
            type="button"
            className="arcade-btn arcade-btn-main"
            disabled={busy}
            onClick={cutRandomWire}
          >
            {busy ? '咔嚓!!' : '点线剪断 / 盲剪一根!!'}
          </button>
        )}
      </div>
    </>
  );
}
