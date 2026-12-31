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
  { name: '朱红', main: '#df4129', stripe: '#ffb18a' },
  { name: '琥珀', main: '#e6a034', stripe: '#fff0b8' },
  { name: '青瓷', main: '#4aaeb3', stripe: '#b9f3f5' },
  { name: '象牙', main: '#e8dbc2', stripe: '#ffffff' },
  { name: '靛青', main: '#3c6ba8', stripe: '#a3ccf5' },
  { name: '松绿', main: '#5b9e59', stripe: '#c1f0be' },
  { name: '绛紫', main: '#9b4a78', stripe: '#f0b8d7' },
  { name: '焦糖', main: '#b86832', stripe: '#f5cb9d' },
  { name: '炭灰', main: '#7d7a74', stripe: '#d4cfc7' },
  { name: '明金', main: '#e3c439', stripe: '#fff8bd' },
];

export function DefuseGame({
  pool,
  mode,
  blindMode,
  roundSerial,
  onCommitCut,
  onPassTurn,
}: DefuseGameProps) {
  const [cuttingIdx, setCuttingIdx] = useState<number | null>(null);
  const [slashTrail, setSlashTrail] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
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

  const wires = useMemo(() => {
    const n = pool.totalSlots;
    return Array.from({ length: n }, (_, i) => {
      const frac = n === 1 ? 0.5 : i / (n - 1);
      // Evenly spread across SVG viewBox width 320 (from x=38 to x=282)
      const xTop = 38 + frac * 244;
      const xBot = 46 + frac * 228;
      // Organic slightly bowed vintage woven wire curve
      const bow = (i % 2 === 0 ? -1 : 1) * (10 + (i % 3) * 4);
      const cx = (xTop + xBot) / 2 + bow;
      const palette = WIRE_PALETTE[i % WIRE_PALETTE.length];
      return { index: i, xTop, xBot, cx, palette };
    });
  }, [pool.totalSlots]);

  const busy = cuttingIdx !== null;

  const snipWire = (slotIdx: number, slashVisual?: { x1: number; y1: number; x2: number; y2: number }) => {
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
      setSlashTrail({ x1: w.cx - 32, y1: 112, x2: w.cx + 32, y2: 126 });
    }
    audioHaptics.playWireSnip(isBoom);

    if (isBoom) {
      setArcBolt(true);
    }

    const normX = w ? w.cx / 320 : 0.5;
    const normY = 0.56;

    timerRef.current = window.setTimeout(() => {
      setSlashTrail(null);
      onCommitCut(slotIdx, isGreed, normX, normY);
      setCuttingIdx(null);
      if (isBoom) {
        window.setTimeout(() => setArcBolt(false), 450);
      }
    }, isBoom ? 260 : 180);
  };

  const handleBoardPointerDown = (e: React.PointerEvent) => {
    if (busy || pool.phase === 'boom') return;
    const rect = wireStageRef.current?.getBoundingClientRect();
    if (!rect) return;
    swipeStartRef.current = {
      x: ((e.clientX - rect.left) / rect.width) * 320,
      y: ((e.clientY - rect.top) / rect.height) * 230,
    };
    swipeCutDoneRef.current = false;
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    if (!swipeStartRef.current || swipeCutDoneRef.current || busy || pool.phase === 'boom') return;
    const rect = wireStageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const curX = ((e.clientX - rect.left) / rect.width) * 320;
    const curY = ((e.clientY - rect.top) / rect.height) * 230;
    const prev = swipeStartRef.current;
    const dist = Math.hypot(curX - prev.x, curY - prev.y);

    if (dist > 16 && curY > 28 && curY < 205) {
      // Check if swipe crossed any intact wire horizontally!
      const minX = Math.min(prev.x, curX);
      const maxX = Math.max(prev.x, curX);
      const crossed = wires.find((w) => {
        const st = pool.slots[w.index];
        return (
          (st === 'intact_safe' || st === 'intact_boom') &&
          w.cx >= minX - 6 &&
          w.cx <= maxX + 6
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
          {/* Vintage Showa Riveted Brass & Iron Timer Housing */}
          <div className={`timer-box-wrap ${pool.currentProbability >= 0.4 ? 'warning-pulse' : ''} ${arcBolt ? 'short-circuit' : ''}`}>
            <img
              src={assetUrl('assets/defuse-timer-box.webp')}
              alt="昭和黄铜铁壳引信定时器"
              className="timer-box-img"
              draggable={false}
            />
            <span className={`timer-led-dot ${pool.currentProbability >= 0.4 ? 'fast' : ''}`} />
          </div>

          {/* Interactive Swipe-to-Cut Woven Wires Stage */}
          <div
            ref={wireStageRef}
            className="wires-board"
            onPointerDown={handleBoardPointerDown}
            onPointerMove={handleBoardPointerMove}
            onPointerUp={handleBoardPointerUp}
            onPointerCancel={handleBoardPointerUp}
            aria-label="横划剪断导线区"
          >
            <svg viewBox="0 0 320 230" className="wires-svg">
              {/* Bottom Brass Terminal Bar */}
              <rect
                x="24"
                y="204"
                width="272"
                height="22"
                rx="6"
                fill="#291a12"
                stroke="#c78a2b"
                strokeWidth="2.5"
              />

              {wires.map((w) => {
                const status = pool.slots[w.index];
                const isCut = status === 'used_safe' || status === 'used_boom';
                const isBoomWire = status === 'used_boom';

                return (
                  <g key={w.index}>
                    {/* Brass terminal posts */}
                    <circle cx={w.xTop} cy="10" r="5.5" fill="#d99b38" stroke="#140a06" strokeWidth="2" />
                    <circle cx={w.xBot} cy="214" r="5.5" fill="#d99b38" stroke="#140a06" strokeWidth="2" />

                    {!isCut ? (
                      <g
                        className="intact-wire-group"
                        onClick={() => snipWire(w.index)}
                        style={{ cursor: 'pointer' }}
                      >
                        {/* Wide invisible hit stroke for easy mobile tapping */}
                        <path
                          d={`M ${w.xTop} 12 Q ${w.cx} 114 ${w.xBot} 212`}
                          fill="none"
                          stroke="transparent"
                          strokeWidth="26"
                        />
                        {/* Dark ink border */}
                        <path
                          d={`M ${w.xTop} 12 Q ${w.cx} 114 ${w.xBot} 212`}
                          fill="none"
                          stroke="#120906"
                          strokeWidth="12"
                          strokeLinecap="round"
                        />
                        {/* Main vintage braided cable color */}
                        <path
                          d={`M ${w.xTop} 12 Q ${w.cx} 114 ${w.xBot} 212`}
                          fill="none"
                          stroke={w.palette.main}
                          strokeWidth="8"
                          strokeLinecap="round"
                        />
                        {/* Woven braided highlight dashes */}
                        <path
                          d={`M ${w.xTop} 12 Q ${w.cx} 114 ${w.xBot} 212`}
                          fill="none"
                          stroke={w.palette.stripe}
                          strokeWidth="2.5"
                          strokeDasharray="6 7"
                          strokeLinecap="round"
                          opacity="0.72"
                        />
                      </g>
                    ) : (
                      /* Physically severed dangling top & bottom wire halves! */
                      <g className="severed-wire-group">
                        <path
                          d={`M ${w.xTop} 12 Q ${w.xTop - 10} 54 ${w.cx - 16} 86`}
                          fill="none"
                          stroke="#120906"
                          strokeWidth="10"
                          strokeLinecap="round"
                        />
                        <path
                          d={`M ${w.xTop} 12 Q ${w.xTop - 10} 54 ${w.cx - 16} 86`}
                          fill="none"
                          stroke={w.palette.main}
                          strokeWidth="6.5"
                          strokeLinecap="round"
                          opacity="0.6"
                        />
                        <circle cx={w.cx - 16} cy="86" r="3.5" fill={isBoomWire ? '#ff3a22' : '#d6b47c'} />

                        <path
                          d={`M ${w.xBot} 212 Q ${w.xBot + 10} 174 ${w.cx + 18} 148`}
                          fill="none"
                          stroke="#120906"
                          strokeWidth="10"
                          strokeLinecap="round"
                        />
                        <path
                          d={`M ${w.xBot} 212 Q ${w.xBot + 10} 174 ${w.cx + 18} 148`}
                          fill="none"
                          stroke={w.palette.main}
                          strokeWidth="6.5"
                          strokeLinecap="round"
                          opacity="0.6"
                        />
                        <circle cx={w.cx + 18} cy="148" r="3.5" fill={isBoomWire ? '#ff3a22' : '#d6b47c'} />
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Golden Blade Slash Trail on Swipe-to-Cut */}
              {slashTrail && (
                <line
                  x1={slashTrail.x1}
                  y1={slashTrail.y1}
                  x2={slashTrail.x2}
                  y2={slashTrail.y2}
                  stroke="#fff5c0"
                  strokeWidth="5"
                  strokeLinecap="round"
                  className="blade-slash-line"
                />
              )}

              {/* Electric Short-Circuit Arc on Boom */}
              {arcBolt && (
                <polyline
                  points="40,16 110,72 86,120 205,140 165,198 278,205"
                  fill="none"
                  stroke="#9cf8ff"
                  strokeWidth="5"
                  strokeLinejoin="round"
                  className="arc-bolt-fx"
                />
              )}
            </svg>
          </div>

          <div className="omikuji-counter-pill">
            {blindMode
              ? `剩 ${pool.intactCount} 根导线 · 横划剪断!`
              : `藏 ${pool.liveCount} 根火线 / 剩 ${pool.intactCount} 根导线 · 横划剪断`}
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
            {busy ? '咔嚓!!' : '横划剪线 / 盲剪一根!!'}
          </button>
        )}
      </div>
    </>
  );
}
