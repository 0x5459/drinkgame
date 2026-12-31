import { X } from 'lucide-react';
import {
  DRINK_BASE_PRESETS,
  GAMES,
  INTENSITY_PROFILES,
  PLAYER_COUNT_OPTIONS,
  type IntensityId,
  type PlayerCountOption,
} from '../config/gameConfig';
import { formatDrinkPenalty } from '../engine/probabilityEngine';
import type { TonightReport } from '../engine/sessionStore';

interface SettingsDrawerProps {
  intensity: IntensityId;
  playerCount: PlayerCountOption;
  randomStartHeat: boolean;
  drinkBaseUnit: string;
  onSelectIntensity: (id: IntensityId) => void;
  onSelectPlayerCount: (count: PlayerCountOption) => void;
  onToggleRandomHeat: () => void;
  onChangeDrinkBase: (unit: string) => void;
  onClose: () => void;
}

export function SettingsDrawer({
  intensity,
  playerCount,
  randomStartHeat,
  drinkBaseUnit,
  onSelectIntensity,
  onSelectPlayerCount,
  onToggleRandomHeat,
  onChangeDrinkBase,
  onClose,
}: SettingsDrawerProps) {
  const p1 = formatDrinkPenalty(1, drinkBaseUnit, false).primary;
  const p2 = formatDrinkPenalty(2, drinkBaseUnit, false).primary;
  const p3 = formatDrinkPenalty(3, drinkBaseUnit, false).primary;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="drawer-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="酒桌烈度与酒量设置"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <h3 className="drawer-title">酒桌烈度与酒量</h3>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="关闭设置">
            <X size={18} />
          </button>
        </div>

        <div className="section-block">
          <div className="section-label">⚖️ 人数数学平权（每顺位 100% 均等）</div>
          <div className="player-count-grid">
            {PLAYER_COUNT_OPTIONS.map((opt) => (
              <button
                key={opt === null ? 'any' : opt}
                type="button"
                className={`player-pill ${playerCount === opt ? 'active' : ''}`}
                onClick={() => onSelectPlayerCount(opt)}
              >
                {opt === null ? '不限' : `${opt}人`}
              </button>
            ))}
          </div>
          <div className="equity-note">
            {playerCount !== null ? (
              <>
                ⚖️ <strong>{playerCount}人等权险率已激活</strong>：第 1~{playerCount} 顺位单局爆雷率严格均等{' '}
                <strong>{(100 / playerCount).toFixed(1)}%</strong>
              </>
            ) : (
              <>自由模式：随时加人离席，搭配「热锅开局」打破先手红利</>
            )}
          </div>

          <button
            type="button"
            className={`heat-switch-row ${randomStartHeat ? 'active' : ''}`}
            onClick={onToggleRandomHeat}
          >
            <div>
              <div className="heat-switch-title">🔥 随机热锅开局</div>
              <div className="heat-switch-sub">
                {playerCount !== null
                  ? '每局随机 1~2 圈节奏 · 依然严格保持 1/N 公平'
                  : '每局在 5%~30% 随机起手 · 第 1 位也不再稳过'}
              </div>
            </div>
            <span className="heat-switch-pill">{randomStartHeat ? '已开' : '已关'}</span>
          </button>
        </div>

        <div className="section-block">
          <div className="section-label">爆雷节奏（动态概率烈度）</div>
          <div className="choice-grid-3">
            {(['chill', 'standard', 'wild'] as IntensityId[]).map((id) => {
              const cfg = INTENSITY_PROFILES[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={`choice-card ${intensity === id ? 'active' : ''}`}
                  onClick={() => onSelectIntensity(id)}
                >
                  <div className="choice-card-title">{cfg.label}</div>
                  <div className="choice-card-sub">{cfg.tagline}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="section-block">
          <div className="section-label">基准酒量文案（×1 惩罚基准）</div>
          <div className="choice-grid-3">
            {DRINK_BASE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`choice-card ${drinkBaseUnit === preset ? 'active' : ''}`}
                onClick={() => onChangeDrinkBase(preset)}
              >
                <div className="choice-card-title">{preset}</div>
                <div className="choice-card-sub">
                  {preset === '一口' ? '白酒/烈酒推荐' : preset === '半杯' ? '精酿/清酒推荐' : '啤酒猛局'}
                </div>
              </button>
            ))}
          </div>

          <div className="custom-input-row">
            <input
              type="text"
              className="text-input"
              maxLength={8}
              value={drinkBaseUnit}
              placeholder="自定义，如：一扎 / 抿一口"
              onChange={(e) => onChangeDrinkBase(e.target.value)}
            />
          </div>

          <div className="preview-strip">
            <span>×1：{p1}</span>
            <span>×2：{p2}</span>
            <span>×3：{p3}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ReportDrawerProps {
  report: TonightReport;
  onResetReport: () => void;
  onClose: () => void;
}

export function ReportDrawer({ report, onResetReport, onClose }: ReportDrawerProps) {
  const gameNameMap = Object.fromEntries(GAMES.map((g) => [g.id, g.shortName]));

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="drawer-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="本晚酒局战报"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <h3 className="drawer-title">本晚酒局战报</h3>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="关闭战报">
            <X size={18} />
          </button>
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-value">{report.totalBooms}</div>
            <div className="kpi-label">本晚爆雷总次</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-value">
              {report.highestSurvivedProb > 0
                ? `${Math.round(report.highestSurvivedProb * 100)}%`
                : '—'}
            </div>
            <div className="kpi-label">最高险胜概率</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-value">{report.longestSafeStreak} 步</div>
            <div className="kpi-label">单局最长连躲</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-value">{report.greedSelfBooms} 次</div>
            <div className="kpi-label">贪心自爆名场面</div>
          </div>
        </div>

        <div className="section-label">最近爆雷记录</div>
        {report.history.length === 0 ? (
          <div className="feedback-hint" style={{ padding: '18px 0' }}>
            酒局刚刚开场，还没人中招，快开始第一轮！
          </div>
        ) : (
          <div className="history-list">
            {report.history.map((item) => {
              const t = new Date(item.timestamp);
              const hhmm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
              return (
                <div key={item.id} className="history-row">
                  <div className="history-left">
                    <span>
                      [{gameNameMap[item.gameId] ?? item.gameId}] 在{' '}
                      <strong>{Math.round(item.probability * 100)}%</strong> 第 {item.step} 击爆雷
                    </span>
                    <span className="history-meta">
                      {hhmm} · {item.wasGreedSelfBoom ? '贪心自爆' : '天命命中'}
                      {item.allCheers ? ' · 全员连坐' : ''}
                    </span>
                  </div>
                  <div className="history-penalty">{item.penaltyText}</div>
                </div>
              );
            })}
          </div>
        )}

        {report.totalBooms > 0 && (
          <button type="button" className="danger-reset-btn" onClick={onResetReport}>
            清空本晚战报（新开一局）
          </button>
        )}
      </div>
    </div>
  );
}
