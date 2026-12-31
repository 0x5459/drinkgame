import { useEffect, useRef } from 'react';
import { assetUrl, type PlayMode } from '../../config/gameConfig';
import { audioHaptics } from '../../engine/audioHaptics';
import { computeHeartbeatBpm, type RoundState } from '../../engine/probabilityEngine';

interface LanternGameProps {
  round: RoundState;
  mode: PlayMode;
  blindMode: boolean;
  muted: boolean;
  isResolving: boolean;
  onTriggerWithSuspense: (isGreed: boolean) => void;
  onPassTurn: () => void;
}

export function LanternGame({
  round,
  mode,
  blindMode,
  muted,
  isResolving,
  onTriggerWithSuspense,
  onPassTurn,
}: LanternGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prob = round.currentProbability;
  const bpm = computeHeartbeatBpm(prob);
  const beatSec = +(60 / bpm).toFixed(3);

  useEffect(() => {
    if (muted || round.phase === 'boom' || prob < 0.22) return;
    const intervalMs = Math.max(360, Math.round(60000 / bpm));
    const id = window.setInterval(() => {
      audioHaptics.playAmbientHeartbeat(prob);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [bpm, muted, prob, round.phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 320;
    const height = 52;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const draw = (timeMs: number) => {
      ctx.clearRect(0, 0, width, height);
      const speed = (bpm / 60) * 1.15;
      const tSec = timeMs / 1000;
      const strokeColor =
        prob >= 0.6 ? '#ff3624' : prob >= 0.34 ? '#ff8b38' : '#ffd166';

      ctx.beginPath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = strokeColor;
      ctx.shadowBlur = prob >= 0.45 ? 14 : 7;
      ctx.shadowColor = strokeColor;

      const mid = height * 0.56;
      const amp = 14 + prob * 10;

      for (let x = 0; x <= width; x += 2) {
        const phase = ((x / width) * 2.2 - tSec * speed) % 1;
        const p = phase < 0 ? phase + 1 : phase;
        let yOffset = 0;
        if (p > 0.12 && p < 0.2) {
          yOffset = -Math.sin(((p - 0.12) / 0.08) * Math.PI) * (amp * 0.24);
        } else if (p >= 0.28 && p < 0.31) {
          yOffset = amp * 0.28;
        } else if (p >= 0.31 && p < 0.36) {
          yOffset = -amp;
        } else if (p >= 0.36 && p < 0.4) {
          yOffset = amp * 0.44;
        } else if (p >= 0.5 && p < 0.64) {
          yOffset = -Math.sin(((p - 0.5) / 0.14) * Math.PI) * (amp * 0.34);
        }

        const y = mid + yOffset;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [bpm, prob]);

  const haloBg =
    prob >= 0.6
      ? 'radial-gradient(circle, rgba(255,44,24,0.78), rgba(180,22,10,0.08) 70%)'
      : prob >= 0.34
        ? 'radial-gradient(circle, rgba(242,108,36,0.58), rgba(180,62,16,0.06) 70%)'
        : 'radial-gradient(circle, rgba(242,172,62,0.44), rgba(160,78,24,0.04) 70%)';

  const handleTouchLantern = () => {
    if (round.phase === 'boom' || isResolving) return;
    onTriggerWithSuspense(mode === 'dare' && round.phase === 'awaiting_pass');
  };

  return (
    <>
      <div className="playfield">
        <div
          className={`lantern-arena ${isResolving ? 'prop-suspense' : ''}`}
          onClick={handleTouchLantern}
          role="button"
          aria-label="拍响心跳红灯笼"
        >
          {/* Pulsing 4-Corner Heartbeat Frame */}
          <div
            className="pulse-frame"
            style={{ '--beat-sec': `${beatSec}s` } as React.CSSProperties}
            aria-hidden="true"
          >
            <span className="pf-corner tl" />
            <span className="pf-corner tr" />
            <span className="pf-corner bl" />
            <span className="pf-corner br" />
          </div>

          <div
            className="lantern-halo"
            style={
              {
                background: haloBg,
                '--beat-sec': `${beatSec}s`,
              } as React.CSSProperties
            }
          />

          <div
            className="lantern-visual"
            style={{ '--beat-sec': `${beatSec}s` } as React.CSSProperties}
          >
            <img
              src={assetUrl('assets/crimson-lantern.webp')}
              alt="居酒屋绯红心跳灯笼"
              className="lantern-img"
              draggable={false}
            />
          </div>

          <canvas ref={canvasRef} className="ecg-canvas" aria-hidden="true" />
          <div className="bpm-arcade-tag">
            <span>♥</span>
            <strong>{blindMode ? '??' : bpm}</strong>
            <span>BPM</span>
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
              稳住交棒!
            </button>
            <button
              type="button"
              className="arcade-btn arcade-btn-greed"
              disabled={isResolving}
              onClick={() => onTriggerWithSuspense(true)}
            >
              超频连拍!!
            </button>
          </>
        ) : (
          <button
            type="button"
            className="arcade-btn arcade-btn-main"
            disabled={isResolving}
            onClick={() => onTriggerWithSuspense(false)}
          >
            {isResolving ? '心跳骤停!!' : '拍响灯笼!!'}
          </button>
        )}
      </div>
    </>
  );
}
