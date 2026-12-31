import { BarChart3, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import {
  GAMES,
  INTENSITY_PROFILES,
  type GameId,
  type IntensityId,
  type PlayMode,
  type PlayerCountOption,
} from '../config/gameConfig';

interface FestivalLobbyProps {
  mode: PlayMode;
  intensity: IntensityId;
  playerCount: PlayerCountOption;
  randomStartHeat: boolean;
  muted: boolean;
  totalBooms: number;
  onSelectGame: (gameId: GameId) => void;
  onChangeMode: (mode: PlayMode) => void;
  onChangeIntensity: (intensity: IntensityId) => void;
  onToggleRandomHeat: () => void;
  onToggleMute: () => void;
  onOpenReport: () => void;
  onOpenSettings: () => void;
}

export function FestivalLobby({
  mode,
  intensity,
  playerCount,
  randomStartHeat,
  muted,
  totalBooms,
  onSelectGame,
  onChangeMode,
  onChangeIntensity,
  onToggleRandomHeat,
  onToggleMute,
  onOpenReport,
  onOpenSettings,
}: FestivalLobbyProps) {
  return (
    <div className="lobby-shell">
      <header className="lobby-top">
        <div className="lobby-seal-mark" aria-hidden="true">
          酒
        </div>
        <div className="lobby-top-actions">
          <button
            type="button"
            className={`arcade-mini-btn ${muted ? '' : 'lit'}`}
            onClick={onToggleMute}
            aria-label={muted ? '开启音效' : '静音'}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            type="button"
            className="arcade-mini-btn"
            onClick={onOpenReport}
            aria-label="本晚酒局战报"
          >
            <BarChart3 size={16} />
            {totalBooms > 0 && <span className="arcade-dot">{totalBooms}</span>}
          </button>
          <button
            type="button"
            className="arcade-mini-btn"
            onClick={onOpenSettings}
            aria-label="酒量设置"
          >
            <SlidersHorizontal size={16} />
          </button>
        </div>
      </header>

      <section className="lobby-hero">
        <div className="lobby-ribbon">纯概率 · 只有喝酒 · 桌中央 1 秒开玩</div>
        <h1 className="lobby-title">
          <span className="lobby-title-main">微醺临界</span>
        </h1>
        <p className="lobby-sub">IZAKAYA ODDS · 选一张桌台开局</p>
      </section>

      <section className="lobby-controls" aria-label="局前速调">
        <div className="slash-toggle-group">
          <button
            type="button"
            className={`slash-toggle ${mode === 'fate' ? 'active' : ''}`}
            onClick={() => onChangeMode('fate')}
          >
            <span>纯天命</span>
            <small>0决策</small>
          </button>
          <button
            type="button"
            className={`slash-toggle ${mode === 'dare' ? 'active' : ''}`}
            onClick={() => onChangeMode('dare')}
          >
            <span>胆量加码</span>
            <small>坑下家</small>
          </button>
        </div>

        <div className="intensity-strip">
          {(['chill', 'standard', 'wild'] as IntensityId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={`intensity-chip ${intensity === id ? 'active' : ''}`}
              onClick={() => onChangeIntensity(id)}
            >
              {INTENSITY_PROFILES[id].label}
            </button>
          ))}
          <button
            type="button"
            className={`intensity-chip equity-chip ${playerCount !== null ? 'lit' : ''}`}
            onClick={onOpenSettings}
          >
            {playerCount !== null ? `⚖️${playerCount}人` : '⚖️不限'}
          </button>
          <button
            type="button"
            className={`intensity-chip heat-chip ${randomStartHeat ? 'lit' : ''}`}
            onClick={onToggleRandomHeat}
            title="每局随机起手热度"
          >
            {randomStartHeat ? '🔥热锅' : '冷起'}
          </button>
        </div>
      </section>

      <section className="stall-grid" aria-label="选择酒桌小游戏">
        {GAMES.map((game, idx) => (
          <button
            key={game.id}
            type="button"
            className={`stall-card stall-${idx % 2 === 0 ? 'tilt-l' : 'tilt-r'}`}
            style={{ '--stall-accent': game.accentColor } as React.CSSProperties}
            onClick={() => onSelectGame(game.id)}
          >
            <div className="stall-bg-burst" aria-hidden="true" />
            <span className="stall-stamp" aria-hidden="true">
              {game.stampKanji}
            </span>
            <div className="stall-art-wrap">
              <img
                src={game.assetPath}
                alt={game.name}
                className={`stall-art stall-art-${game.id}`}
                draggable={false}
              />
            </div>
            <div className="stall-meta">
              <div className="stall-name">{game.name}</div>
              <div className="stall-tag">{game.tagline}</div>
            </div>
          </button>
        ))}
      </section>
    </div>
  );
}
