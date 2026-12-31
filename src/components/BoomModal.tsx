import { useEffect, useState } from 'react';
import { BOOM_LOCK_MS, assetUrl, type PlayerCountOption } from '../config/gameConfig';
import { formatDrinkPenalty, type BoomResult } from '../engine/probabilityEngine';

interface BoomModalProps {
  boom: BoomResult;
  drinkBaseUnit: string;
  playerCount: PlayerCountOption;
  onNextRound: () => void;
}

export function BoomModal({ boom, drinkBaseUnit, playerCount, onNextRound }: BoomModalProps) {
  const [remainingMs, setRemainingMs] = useState(BOOM_LOCK_MS);

  useEffect(() => {
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const left = Math.max(0, BOOM_LOCK_MS - elapsed);
      setRemainingMs(left);
      if (left > 0) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [boom]);

  const locked = remainingMs > 0;
  const progressPct = Math.min(100, ((BOOM_LOCK_MS - remainingMs) / BOOM_LOCK_MS) * 100);
  const penalty = formatDrinkPenalty(boom.multiplierTier, drinkBaseUnit, boom.allCheers);

  return (
    <div className="boom-backdrop" role="dialog" aria-modal="true" aria-label="爆雷喝酒结算">
      <div className="boom-rays" aria-hidden="true" />
      <div className="boom-card">
        <div className="boom-kicker">
          {penalty.badge} · 第 {boom.stepAtBoom} 击
        </div>

        <img
          src={assetUrl('assets/boom-splash.webp')}
          alt="酒花四溅爆雷"
          className="boom-splash-img"
          draggable={false}
        />

        <h2 className="boom-headline">{boom.headline}</h2>
        <p className="boom-subline">{boom.subline}</p>

        <div className="boom-penalty-box">
          <div className="boom-penalty-main">{penalty.primary}</div>
          {penalty.extra && <div className="boom-penalty-extra">{penalty.extra}</div>}
        </div>

        <div className="boom-facts">
          <span>
            引爆率 <strong>{Math.round(boom.probabilityAtBoom * 100)}%</strong>
          </span>
          <span>
            判定 <strong>{boom.wasGreedSelfBoom ? '贪心自爆' : '天命命中'}</strong>
          </span>
        </div>

        <div className="boom-relay-tip">
          {playerCount !== null
            ? `⚖️ ${playerCount}人数学平权 · 下局由中招者下家先手`
            : '🍶 公平接力 · 下局请由中招者下家先手'}
        </div>

        <button
          type="button"
          className="boom-next-btn"
          disabled={locked}
          onClick={onNextRound}
        >
          {locked && <span className="boom-lock-fill" style={{ width: `${progressPct}%` }} />}
          <span className="boom-next-text">
            {locked
              ? `举杯看清结果 (${(remainingMs / 1000).toFixed(1)}s)`
              : '喝完干杯 · 再来一局!!'}
          </span>
        </button>
      </div>
    </div>
  );
}
