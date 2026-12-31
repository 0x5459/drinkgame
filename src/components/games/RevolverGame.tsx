import { useState } from 'react';
import { assetUrl, type PlayMode } from '../../config/gameConfig';
import type { RoundState } from '../../engine/probabilityEngine';

interface RevolverGameProps {
  round: RoundState;
  mode: PlayMode;
  blindMode: boolean;
  isResolving: boolean;
  onTriggerWithSuspense: (isGreed: boolean) => void;
  onPassTurn: () => void;
}

const CHAMBER_COORDS = [0, 60, 120, 180, 240, 300].map((deg) => {
  const rad = (deg * Math.PI) / 180;
  return {
    deg,
    left: `${50 + Math.cos(rad) * 29.2}%`,
    top: `${50 + Math.sin(rad) * 29.2}%`,
  };
});

export function RevolverGame({
  round,
  mode,
  blindMode,
  isResolving,
  onTriggerWithSuspense,
  onPassTurn,
}: RevolverGameProps) {
  const [rotation, setRotation] = useState(30);
  const [recoilKey, setRecoilKey] = useState(0);

  const fire = (isGreed: boolean) => {
    if (round.phase === 'boom' || isResolving) return;
    // Dramatic spin: 1 full turn + 1..4 chambers so it whips hard during suspense beat
    const extraSlots = 6 + 1 + Math.floor(Math.random() * 4);
    setRotation((prev) => prev + extraSlots * 60);
    setRecoilKey((k) => k + 1);
    onTriggerWithSuspense(isGreed);
  };

  const prob = round.currentProbability;
  const hotChambers = blindMode
    ? Math.min(6, 1 + Math.floor(round.step / 2))
    : Math.min(6, Math.max(1, Math.round(prob * 6)));

  const handleStageTap = () => {
    if (round.phase === 'boom' || isResolving) return;
    fire(mode === 'dare' && round.phase === 'awaiting_pass');
  };

  return (
    <>
      <div className="playfield">
        <div className="revolver-arena">
          <div
            key={recoilKey}
            className={`revolver-stage ${recoilKey > 0 ? 'revolver-recoil' : ''} ${
              isResolving ? 'prop-suspense' : ''
            }`}
            onClick={handleStageTap}
            role="button"
            aria-label="黄铜左轮扣动扳机"
          >
            {/* Mechanical Arcade Top Firing Reticle */}
            <div className="revolver-reticle" aria-hidden="true">
              <span className="reticle-wing" />
              <span className="reticle-spike" />
              <span className="reticle-wing" />
            </div>

            <div className="revolver-bezel" aria-hidden="true" />

            <div
              className="revolver-wheel"
              style={{ transform: `rotate(${rotation}deg)` }}
            >
              <img
                src={assetUrl('assets/brass-revolver.webp')}
                alt="复古黄铜雕花左轮弹仓"
                className="revolver-img"
                draggable={false}
              />

              {CHAMBER_COORDS.map((c, idx) => {
                const isLit = idx < hotChambers;
                return (
                  <span
                    key={c.deg}
                    className="revolver-chamber-glow"
                    style={{
                      left: c.left,
                      top: c.top,
                      background: isLit
                        ? prob >= 0.6
                          ? 'radial-gradient(circle, rgba(255,58,32,0.95), rgba(180,22,12,0.22) 70%, transparent)'
                          : 'radial-gradient(circle, rgba(248,176,68,0.88), rgba(190,62,22,0.2) 70%, transparent)'
                        : 'transparent',
                      boxShadow: isLit
                        ? prob >= 0.6
                          ? '0 0 18px rgba(255,52,28,0.92)'
                          : '0 0 12px rgba(242,175,68,0.72)'
                        : 'none',
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* 6 Physical Brass/Crimson Ammo Chips */}
          <div className="ammo-rack" aria-label="红温弹仓数">
            {Array.from({ length: 6 }, (_, i) => (
              <span
                key={i}
                className={`ammo-chip ${i < hotChambers ? 'hot' : ''} ${
                  i < hotChambers && prob >= 0.6 ? 'critical' : ''
                }`}
              />
            ))}
            <span className="ammo-label">
              {blindMode ? '弹仓盲锁' : `${hotChambers}/6 红温`}
            </span>
          </div>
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
              收枪交棒!
            </button>
            <button
              type="button"
              className="arcade-btn arcade-btn-greed"
              disabled={isResolving}
              onClick={() => fire(true)}
            >
              连扣加码!!
            </button>
          </>
        ) : (
          <button
            type="button"
            className="arcade-btn arcade-btn-main"
            disabled={isResolving}
            onClick={() => fire(false)}
          >
            {isResolving ? '转轮停格!!' : '扣扳机!!'}
          </button>
        )}
      </div>
    </>
  );
}
