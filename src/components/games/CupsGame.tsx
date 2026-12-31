import { useEffect, useMemo, useState } from 'react';
import { CUPS_PER_TABLE, assetUrl, type PlayMode } from '../../config/gameConfig';
import type { RoundState } from '../../engine/probabilityEngine';

interface CupsGameProps {
  round: RoundState;
  mode: PlayMode;
  blindMode: boolean;
  roundSerial: number;
  isResolving: boolean;
  onTriggerCupWithSuspense: (
    isGreed: boolean,
    normX: number,
    normY: number,
    onResolvedSafe: () => void
  ) => void;
  onPassTurn: () => void;
  onTableCleared: () => void;
}

export function CupsGame({
  round,
  mode,
  blindMode,
  roundSerial,
  isResolving,
  onTriggerCupWithSuspense,
  onPassTurn,
  onTableCleared,
}: CupsGameProps) {
  const [clearedIndices, setClearedIndices] = useState<number[]>([]);
  const [wobbleIndex, setWobbleIndex] = useState<number | null>(null);

  useEffect(() => {
    setClearedIndices([]);
    setWobbleIndex(null);
  }, [roundSerial]);

  const cupCoords = useMemo(() => {
    return Array.from({ length: CUPS_PER_TABLE }, (_, i) => {
      const angle = (i / CUPS_PER_TABLE) * Math.PI * 2 - Math.PI / 2;
      const rx = 38.5;
      const ry = 38.5;
      return {
        index: i,
        left: `${50 + Math.cos(angle) * rx}%`,
        top: `${50 + Math.sin(angle) * ry}%`,
        normX: 0.5 + Math.cos(angle) * 0.28,
        normY: 0.52 + Math.sin(angle) * 0.16,
      };
    });
  }, []);

  const remainingCups = CUPS_PER_TABLE - clearedIndices.length;

  const pickCup = (index: number) => {
    if (round.phase === 'boom' || isResolving || clearedIndices.includes(index)) return;
    const coord = cupCoords[index];
    const isGreed = mode === 'dare' && round.phase === 'awaiting_pass';
    setWobbleIndex(index);

    onTriggerCupWithSuspense(isGreed, coord.normX, coord.normY, () => {
      setWobbleIndex(null);
      setClearedIndices((prev) => {
        if (prev.includes(index)) return prev;
        const next = [...prev, index];
        if (next.length >= CUPS_PER_TABLE) {
          onTableCleared();
          return [];
        }
        return next;
      });
    });
  };

  const pickRandomRemainingCup = () => {
    const upright = cupCoords
      .map((c) => c.index)
      .filter((i) => !clearedIndices.includes(i));
    if (upright.length === 0) return;
    const pick = upright[Math.floor(Math.random() * upright.length)];
    pickCup(pick);
  };

  const isHot = round.currentProbability >= 0.4;

  return (
    <>
      <div className="playfield">
        <div className="cups-arena" aria-label="红漆圆盘命运清酒杯阵">
          <div className="cups-center-crest">
            <div className="cups-remain-num">{remainingCups}</div>
            <div className="cups-remain-label">{blindMode ? '盲杯待揭' : '杯待揭'}</div>
          </div>

          {cupCoords.map((c) => {
            const isCleared = clearedIndices.includes(c.index);
            const isPicking = wobbleIndex === c.index && isResolving;
            return (
              <button
                key={c.index}
                type="button"
                disabled={isCleared || round.phase === 'boom' || isResolving}
                className={`cup-slot ${isCleared ? 'cleared' : ''} ${
                  !isCleared && isHot ? 'hot-cup' : ''
                } ${isPicking ? 'picking-cup' : ''}`}
                style={{ left: c.left, top: c.top }}
                onClick={() => pickCup(c.index)}
                aria-label={`第 ${c.index + 1} 只清酒杯`}
              >
                <img
                  src={assetUrl('assets/sake-cup.webp')}
                  alt="陶瓷清酒杯"
                  className="cup-img"
                  draggable={false}
                />
                {isCleared && <span className="cup-safe-stamp">安!!</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="arcade-action-zone">
        {mode === 'dare' && round.phase === 'awaiting_pass' ? (
          <>
            <button
              type="button"
              className="arcade-btn arcade-btn-pass"
              disabled={isResolving}
              onClick={onPassTurn}
            >
              放杯交棒!
            </button>
            <button
              type="button"
              className="arcade-btn arcade-btn-greed"
              disabled={isResolving}
              onClick={pickRandomRemainingCup}
            >
              再贪一杯!!
            </button>
          </>
        ) : (
          <button
            type="button"
            className="arcade-btn arcade-btn-main"
            disabled={isResolving}
            onClick={pickRandomRemainingCup}
          >
            {isResolving ? '揭盅!!' : '随手翻一杯!!'}
          </button>
        )}
      </div>
    </>
  );
}
