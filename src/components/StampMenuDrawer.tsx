import {
  BarChart3,
  Eye,
  EyeOff,
  FlipVertical2,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  GAMES,
  INTENSITY_PROFILES,
  type GameId,
  type IntensityId,
  type PlayMode,
  type PlayerCountOption,
} from '../config/gameConfig';

interface StampMenuDrawerProps {
  activeGame: GameId;
  mode: PlayMode;
  intensity: IntensityId;
  playerCount: PlayerCountOption;
  randomStartHeat: boolean;
  drinkBaseUnit: string;
  blindMode: boolean;
  dualView: boolean;
  muted: boolean;
  totalBooms: number;
  onSwitchGame: (id: GameId) => void;
  onChangeMode: (mode: PlayMode) => void;
  onToggleRandomHeat: () => void;
  onToggleBlind: () => void;
  onToggleDual: () => void;
  onToggleMute: () => void;
  onOpenReport: () => void;
  onOpenSettings: () => void;
  onResetRound: () => void;
  onClose: () => void;
}

export function StampMenuDrawer({
  activeGame,
  mode,
  intensity,
  playerCount,
  randomStartHeat,
  drinkBaseUnit,
  blindMode,
  dualView,
  muted,
  totalBooms,
  onSwitchGame,
  onChangeMode,
  onToggleRandomHeat,
  onToggleBlind,
  onToggleDual,
  onToggleMute,
  onOpenReport,
  onOpenSettings,
  onResetRound,
  onClose,
}: StampMenuDrawerProps) {
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="drawer-sheet arcade-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="酒馆印章菜单"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <div className="drawer-title-wrap">
            <span className="drawer-kanji-seal">印</span>
            <h3 className="drawer-title">酒馆控制盘</h3>
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="关闭菜单">
            <X size={18} />
          </button>
        </div>

        {/* Fast Game Switcher Row */}
        <div className="section-block">
          <div className="section-label">秒切桌台</div>
          <div className="menu-game-grid">
            {GAMES.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`menu-game-pill ${activeGame === g.id ? 'active' : ''}`}
                onClick={() => {
                  onSwitchGame(g.id);
                  onClose();
                }}
              >
                <img src={g.assetPath} alt="" className="menu-game-thumb" draggable={false} />
                <span>{g.shortName}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Mode Switch */}
        <div className="section-block">
          <div className="section-label">玩法模式</div>
          <div className="choice-grid-2">
            <button
              type="button"
              className={`choice-card ${mode === 'fate' ? 'active' : ''}`}
              onClick={() => onChangeMode('fate')}
            >
              <div className="choice-card-title">纯天命</div>
              <div className="choice-card-sub">0决策 · 点一下看命</div>
            </button>
            <button
              type="button"
              className={`choice-card ${mode === 'dare' ? 'active' : ''}`}
              onClick={() => onChangeMode('dare')}
            >
              <div className="choice-card-title">胆量加码</div>
              <div className="choice-card-sub">安全后可贪心坑下家</div>
            </button>
          </div>
        </div>

        {/* Toggles Grid */}
        <div className="section-block">
          <div className="section-label">桌台开关</div>
          <div className="menu-toggles-grid">
            <button
              type="button"
              className={`menu-toggle-tile ${blindMode ? 'active' : ''}`}
              onClick={onToggleBlind}
            >
              {blindMode ? <EyeOff size={18} /> : <Eye size={18} />}
              <span>{blindMode ? '盲压中 (??%)' : '明牌概率'}</span>
            </button>

            <button
              type="button"
              className={`menu-toggle-tile ${dualView ? 'active' : ''}`}
              onClick={onToggleDual}
            >
              <FlipVertical2 size={18} />
              <span>{dualView ? '双面视角：开' : '双面视角：关'}</span>
            </button>

            <button
              type="button"
              className={`menu-toggle-tile ${!muted ? 'active' : ''}`}
              onClick={onToggleMute}
            >
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              <span>{muted ? '音效已静音' : '祭典音效：开'}</span>
            </button>

            <button
              type="button"
              className={`menu-toggle-tile ${randomStartHeat ? 'active' : ''}`}
              onClick={onToggleRandomHeat}
            >
              <span>🔥</span>
              <span>{randomStartHeat ? '热锅开局：开' : '热锅开局：关'}</span>
            </button>

            <button
              type="button"
              className="menu-toggle-tile"
              style={{ gridColumn: 'span 2', justifyContent: 'center' }}
              onClick={() => {
                onResetRound();
                onClose();
              }}
            >
              <RotateCcw size={18} />
              <span>重置本局</span>
            </button>
          </div>
        </div>

        {/* Deep Links to Settings & Report */}
        <div className="menu-footer-actions">
          <button
            type="button"
            className="menu-action-bar"
            onClick={onOpenSettings}
          >
            <SlidersHorizontal size={17} />
            <span>
              公平与酒量：
              <strong>
                {playerCount !== null ? `${playerCount}人平权` : '不限人数'}
              </strong>{' '}
              · {INTENSITY_PROFILES[intensity].label} · {drinkBaseUnit}
            </span>
          </button>

          <button
            type="button"
            className="menu-action-bar"
            onClick={onOpenReport}
          >
            <BarChart3 size={17} />
            <span>
              本晚酒局战报 <strong>({totalBooms} 爆)</strong>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
