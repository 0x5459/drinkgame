import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import {
  GAMES,
  assetUrl,
  computeAnticipationMs,
  type GameId,
  type IntensityId,
  type PlayMode,
  type PlayerCountOption,
} from './config/gameConfig';
import { audioHaptics } from './engine/audioHaptics';
import {
  addPhysicalHazardAndPass,
  createDiscretePoolState,
  passDiscreteTurn,
  resolveDiscretePick,
  spinDiscretePool,
  type DiscreteGameKind,
  type DiscretePoolState,
} from './engine/discretePoolEngine';
import {
  createInitialRoundState,
  formatDrinkPenalty,
  getDangerLevel,
  passTurn,
  triggerAction,
  triggerBottleHoldTick,
  updateRoundSettings,
  type ActionOutcome,
  type BoomResult,
  type RoundState,
} from './engine/probabilityEngine';
import {
  createEmptyReport,
  loadAppState,
  saveAppState,
  type PersistedAppState,
} from './engine/sessionStore';
import { BoomModal } from './components/BoomModal';
import { ComicOverlay, type ComicCallout } from './components/ComicOverlay';
import { ReportDrawer, SettingsDrawer } from './components/Drawers';
import { FestivalLobby } from './components/FestivalLobby';
import {
  ParticleCanvas,
  type BurstKind,
  type ParticleCanvasHandle,
} from './components/ParticleCanvas';
import { StampMenuDrawer } from './components/StampMenuDrawer';
import { BottleGame } from './components/games/BottleGame';
import { DefuseGame } from './components/games/DefuseGame';
import { OmikujiGame } from './components/games/OmikujiGame';
import { RevolverGame } from './components/games/RevolverGame';

function isDiscreteGame(id: GameId): id is DiscreteGameKind {
  return id === 'revolver' || id === 'omikuji' || id === 'defuse';
}

export function App() {
  const [prefs, setPrefs] = useState<PersistedAppState>(() => loadAppState());
  const [view, setView] = useState<'lobby' | 'play'>('lobby');

  // Continuous pressure engine state (used for High-Pressure Sake Bottle)
  const [bottleRound, setBottleRound] = useState<RoundState>(() =>
    createInitialRoundState(prefs.intensity, prefs.mode, {
      playerCount: prefs.playerCount,
      randomStartHeat: prefs.randomStartHeat,
    })
  );

  // Truthful "Eye === Denominator (B/R)" discrete pool state (Revolver, Omikuji, Defuse)
  const [discretePool, setDiscretePool] = useState<DiscretePoolState>(() =>
    createDiscretePoolState(
      isDiscreteGame(prefs.activeGame) ? prefs.activeGame : 'revolver',
      prefs.intensity,
      prefs.mode,
      {
        playerCount: prefs.playerCount,
        randomStartHeat: prefs.randomStartHeat,
      }
    )
  );

  const [roundSerial, setRoundSerial] = useState(1);
  const [isResolving, setIsResolving] = useState(false);
  const [callout, setCallout] = useState<ComicCallout | null>(null);
  const [shakeClass, setShakeClass] = useState<'' | 'shake-light' | 'shake-heavy'>('');
  const [hitstopFlash, setHitstopFlash] = useState(false);
  const [openDrawer, setOpenDrawer] = useState<'none' | 'menu' | 'settings' | 'report'>('none');

  const bottleRef = useRef(bottleRound);
  bottleRef.current = bottleRound;
  const discreteRef = useRef(discretePool);
  discreteRef.current = discretePool;
  const particleRef = useRef<ParticleCanvasHandle | null>(null);
  const calloutSeqRef = useRef(0);
  const calloutTimerRef = useRef<number | null>(null);
  const suspenseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    audioHaptics.setMuted(prefs.muted);
    saveAppState(prefs);
  }, [prefs]);

  useEffect(() => {
    return () => {
      if (calloutTimerRef.current !== null) window.clearTimeout(calloutTimerRef.current);
      if (suspenseTimerRef.current !== null) window.clearTimeout(suspenseTimerRef.current);
    };
  }, []);

  const flashCallout = useCallback(
    (big: string, tone: ComicCallout['tone'], sub?: string, holdMs = 880) => {
      if (calloutTimerRef.current !== null) window.clearTimeout(calloutTimerRef.current);
      calloutSeqRef.current += 1;
      setCallout({ id: calloutSeqRef.current, big, sub, tone });
      calloutTimerRef.current = window.setTimeout(() => {
        setCallout(null);
      }, holdMs);
    },
    []
  );

  const triggerShake = useCallback((kind: 'shake-light' | 'shake-heavy') => {
    setShakeClass('');
    requestAnimationFrame(() => setShakeClass(kind));
    window.setTimeout(() => setShakeClass(''), kind === 'shake-heavy' ? 420 : 240);
  }, []);

  const recordBoomToReport = useCallback(
    (boom: BoomResult, highestSurvivedProb: number, safeStreak: number) => {
      const penalty = formatDrinkPenalty(
        boom.multiplierTier,
        prefs.drinkBaseUnit,
        boom.allCheers
      );
      setPrefs((prev) => ({
        ...prev,
        report: {
          totalBooms: prev.report.totalBooms + 1,
          totalSafeActions: prev.report.totalSafeActions,
          highestSurvivedProb: Math.max(prev.report.highestSurvivedProb, highestSurvivedProb),
          longestSafeStreak: Math.max(prev.report.longestSafeStreak, safeStreak),
          greedSelfBooms: prev.report.greedSelfBooms + (boom.wasGreedSelfBoom ? 1 : 0),
          allCheersCount: prev.report.allCheersCount + (boom.allCheers ? 1 : 0),
          history: [
            {
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              timestamp: Date.now(),
              gameId: prev.activeGame,
              probability: boom.probabilityAtBoom,
              step: boom.stepAtBoom,
              multiplierTier: boom.multiplierTier,
              allCheers: boom.allCheers,
              wasGreedSelfBoom: boom.wasGreedSelfBoom,
              penaltyText: penalty.primary,
            },
            ...prev.report.history,
          ].slice(0, 20),
        },
      }));
    },
    [prefs.drinkBaseUnit]
  );

  const recordSafeToReport = useCallback((checkedProb: number, safeStreak: number) => {
    setPrefs((prev) => ({
      ...prev,
      report: {
        ...prev.report,
        totalSafeActions: prev.report.totalSafeActions + 1,
        highestSurvivedProb: Math.max(prev.report.highestSurvivedProb, checkedProb),
        longestSafeStreak: Math.max(prev.report.longestSafeStreak, safeStreak),
      },
    }));
  }, []);

  // ======================================================
  // CONTINUOUS ENGINE HANDLERS (High-Pressure Sake Bottle)
  // ======================================================
  const commitBottleOutcome = useCallback(
    (outcome: ActionOutcome, kind: 'tap' | 'holdTick'): boolean => {
      setBottleRound(outcome.state);

      if (outcome.boomed && outcome.state.lastBoom) {
        const boom = outcome.state.lastBoom;
        audioHaptics.playBoom(boom.multiplierTier);
        triggerShake('shake-heavy');
        setHitstopFlash(true);
        window.setTimeout(() => setHitstopFlash(false), 320);
        particleRef.current?.burst('boom', 0.5, 0.48);
        flashCallout('爆瓶!!', 'boom', '干杯时刻!!', 650);
        recordBoomToReport(boom, outcome.state.highestSurvivedProb, outcome.state.safeStreak);
        return true;
      }

      if (kind === 'holdTick') {
        audioHaptics.playHoldChargeTick(outcome.state.currentProbability);
        particleRef.current?.burst('greed', 0.5, 0.44);
        triggerShake('shake-light');
      } else {
        audioHaptics.playSafeAction('bottle', outcome.state.currentProbability);
        audioHaptics.playSafeRelief(outcome.checkedProbability);
        const burstType: BurstKind = outcome.triggeredMutation
          ? outcome.triggeredMutation.tone === 'cool'
            ? 'cooldown'
            : 'greed'
          : 'foam';
        particleRef.current?.burst(burstType, 0.5, 0.48);
        if (outcome.checkedProbability >= 0.38 || outcome.state.greedPressesInTurn > 0) {
          triggerShake('shake-light');
        }
      }

      recordSafeToReport(outcome.checkedProbability, outcome.state.safeStreak);

      if (outcome.triggeredMutation) {
        audioHaptics.playMutation(outcome.triggeredMutation.tone);
        const m = outcome.triggeredMutation;
        const bigWord =
          m.id === 'surge'
            ? '暴走!!'
            : m.id === 'cooldown'
              ? '续命!!'
              : m.id === 'double_pour'
                ? '翻倍!!'
                : '全员连坐!!';
        flashCallout(bigWord, m.tone, m.shortDesc, 1100);
      } else if (kind === 'tap') {
        const pct = Math.round(outcome.checkedProbability * 100);
        if (outcome.state.greedPressesInTurn > 0) {
          flashCallout('加压稳!!', 'greed', '下家接招 · 气压飙升!', 820);
        } else if (pct >= 55) {
          flashCallout('神躲!!', 'gold', prefs.blindMode ? '盲压绝境生还!' : `顶住 ${pct}%!`, 900);
        } else if (pct >= 30) {
          flashCallout('险过!!', 'safe', prefs.blindMode ? '没爆!' : `躲过 ${pct}%!`, 720);
        } else {
          flashCallout('稳!!', 'safe', undefined, 580);
        }
      }
      return false;
    },
    [flashCallout, prefs.blindMode, recordBoomToReport, recordSafeToReport, triggerShake]
  );

  const runBottleTapWithSuspense = useCallback(
    (isGreed: boolean) => {
      if (isResolving || bottleRef.current.phase === 'boom') return;
      const prob = bottleRef.current.currentProbability;
      const delayMs = computeAnticipationMs(prob);
      setIsResolving(true);
      audioHaptics.playTensionBuild(prob, delayMs);

      suspenseTimerRef.current = window.setTimeout(() => {
        suspenseTimerRef.current = null;
        setIsResolving(false);
        const out = triggerAction(bottleRef.current, { isGreed });
        commitBottleOutcome(out, 'tap');
      }, delayMs);
    },
    [commitBottleOutcome, isResolving]
  );

  // ======================================================
  // DISCRETE PHYSICAL POOL HANDLERS (Revolver / Omikuji / Defuse)
  // ======================================================
  const commitDiscretePick = useCallback(
    (
      slotIndex: number,
      isGreed: boolean,
      burstKind: BurstKind,
      normX = 0.5,
      normY = 0.45
    ): boolean => {
      const out = resolveDiscretePick(discreteRef.current, slotIndex, { isGreed });
      setDiscretePool(out.state);

      if (out.boomed && out.state.lastBoom) {
        const boom = out.state.lastBoom;
        audioHaptics.playBoom(boom.multiplierTier);
        triggerShake('shake-heavy');
        setHitstopFlash(true);
        window.setTimeout(() => setHitstopFlash(false), 320);
        particleRef.current?.burst('boom', normX, normY);
        const boomWord =
          out.state.kind === 'revolver'
            ? '砰!!'
            : out.state.kind === 'omikuji'
              ? '凶签!!'
              : '短路!!';
        flashCallout(boomWord, 'boom', '干杯时刻!!', 650);
        recordBoomToReport(boom, out.state.highestSurvivedProb, out.state.safeStreak);
        return true;
      }

      if (out.state.kind === 'revolver') {
        audioHaptics.playRevolverDrySnap(out.checkedProbability);
      }
      audioHaptics.playSafeRelief(out.checkedProbability);
      particleRef.current?.burst(burstKind, normX, normY);
      if (out.checkedProbability >= 0.33 || isGreed) {
        triggerShake('shake-light');
      }

      recordSafeToReport(out.checkedProbability, out.state.safeStreak);

      if (out.triggeredAllCheers) {
        audioHaptics.playMutation('party');
        flashCallout('全员连坐!!', 'party', '若爆雷 · 全场陪饮一口!', 1100);
      } else {
        const pct = Math.round(out.checkedProbability * 100);
        if (isGreed) {
          flashCallout('连扛稳!!', 'greed', `剩 ${out.state.intactCount} 位 · 倍率飙升!`, 860);
        } else if (pct >= 50) {
          flashCallout('神躲!!', 'gold', prefs.blindMode ? '绝境逃生!' : `扛过 ${pct}% 死线!`, 920);
        } else if (out.state.kind === 'revolver') {
          flashCallout('空仓!!', 'safe', `咔嗒 · 剩 ${out.state.intactCount} 仓`, 740);
        } else if (out.state.kind === 'omikuji') {
          flashCallout('平安签!!', 'safe', `筒内剩 ${out.state.intactCount} 签`, 740);
        } else {
          flashCallout('安全线!!', 'safe', `剩 ${out.state.intactCount} 根导线`, 740);
        }
      }
      return false;
    },
    [flashCallout, prefs.blindMode, recordBoomToReport, recordSafeToReport, triggerShake]
  );

  const handleRevolverFinishSpin = useCallback(() => {
    setDiscretePool((prev) => spinDiscretePool(prev));
    flashCallout('锁仓完毕!!', 'gold', '轮到第 1 位扣扳机', 780);
  }, [flashCallout]);

  const handleDiscreteSabotage = useCallback(
    (kind: DiscreteGameKind) => {
      setDiscretePool((prev) => {
        const next = addPhysicalHazardAndPass(prev);
        particleRef.current?.burst('greed', 0.5, 0.45);
        triggerShake('shake-light');
        flashCallout(
          kind === 'revolver' ? '加压1弹!!' : '暗插红签!!',
          'danger',
          `现藏 ${next.liveCount} 雷 · 倍率升级 · 下家接招!`,
          1150
        );
        return next;
      });
    },
    [flashCallout, triggerShake]
  );

  const handlePassAnyTurn = useCallback(() => {
    if (isResolving) return;
    audioHaptics.playPassTurn();
    if (isDiscreteGame(prefs.activeGame)) {
      setDiscretePool((prev) => passDiscreteTurn(prev));
    } else {
      setBottleRound((prev) => passTurn(prev));
    }
    flashCallout('交棒!', 'gold', '下家接招 🍶', 680);
  }, [flashCallout, isResolving, prefs.activeGame]);

  const resetActiveGame = useCallback(
    (overrides?: {
      gameId?: GameId;
      intensity?: IntensityId;
      mode?: PlayMode;
      playerCount?: PlayerCountOption;
      randomStartHeat?: boolean;
      announceHot?: boolean;
    }) => {
      if (suspenseTimerRef.current !== null) {
        window.clearTimeout(suspenseTimerRef.current);
        suspenseTimerRef.current = null;
      }
      setIsResolving(false);
      const targetGame = overrides?.gameId ?? prefs.activeGame;
      const intensity = overrides?.intensity ?? prefs.intensity;
      const mode = overrides?.mode ?? prefs.mode;
      const playerCount =
        overrides?.playerCount !== undefined ? overrides.playerCount : prefs.playerCount;
      const randomStartHeat = overrides?.randomStartHeat ?? prefs.randomStartHeat;

      if (isDiscreteGame(targetGame)) {
        const nextPool = createDiscretePoolState(targetGame, intensity, mode, {
          playerCount,
          randomStartHeat,
        });
        setDiscretePool(nextPool);
        setRoundSerial((s) => s + 1);
        if (overrides?.announceHot && nextPool.isHotStart) {
          flashCallout(
            targetGame === 'revolver' ? '双弹热膛!!' : '双雷高危!!',
            'greed',
            prefs.blindMode
              ? '盲压双雷起手!!'
              : `开局暗藏 ${nextPool.liveCount} 雷 (${Math.round(nextPool.currentProbability * 100)}%)!!`,
            980
          );
        } else {
          setCallout(null);
        }
      } else {
        const nextBottle = createInitialRoundState(intensity, mode, {
          playerCount,
          randomStartHeat,
        });
        setBottleRound(nextBottle);
        setRoundSerial((s) => s + 1);
        if (overrides?.announceHot && nextBottle.isHotStart) {
          flashCallout(
            '热锅开局!!',
            'greed',
            prefs.blindMode
              ? '盲压高温起手!!'
              : `起手即 ${Math.round(nextBottle.currentProbability * 100)}%!!`,
            950
          );
        } else {
          setCallout(null);
        }
      }
    },
    [
      flashCallout,
      prefs.activeGame,
      prefs.blindMode,
      prefs.intensity,
      prefs.mode,
      prefs.playerCount,
      prefs.randomStartHeat,
    ]
  );

  const handleEnterGame = (gameId: GameId) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, activeGame: gameId }));
    setView('play');
    resetActiveGame({ gameId, announceHot: true });
  };

  const handleSwitchGameInPlay = (gameId: GameId) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, activeGame: gameId }));
    resetActiveGame({ gameId, announceHot: true });
  };

  const handleChangeMode = (mode: PlayMode) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, mode }));
    setBottleRound((prev) => updateRoundSettings(prev, { mode }));
    setDiscretePool((prev) => ({
      ...prev,
      mode,
      phase: mode === 'fate' && prev.phase === 'awaiting_pass' ? 'ready' : prev.phase,
    }));
  };

  const handleChangeIntensity = (intensity: IntensityId) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, intensity }));
    resetActiveGame({ intensity });
  };

  const handleChangePlayerCount = (playerCount: PlayerCountOption) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, playerCount }));
    resetActiveGame({ playerCount });
  };

  const handleToggleRandomHeat = () => {
    audioHaptics.playPassTurn();
    const nextVal = !prefs.randomStartHeat;
    setPrefs((prev) => ({ ...prev, randomStartHeat: nextVal }));
    resetActiveGame({ randomStartHeat: nextVal });
  };

  // Unified HUD metrics from whichever engine drives the active game
  const activeGameMeta = GAMES.find((g) => g.id === prefs.activeGame) ?? GAMES[0];
  const discreteActive = isDiscreteGame(prefs.activeGame);
  const prob = discreteActive
    ? discretePool.currentProbability
    : bottleRound.currentProbability;
  const multiplierTier = discreteActive
    ? discretePool.multiplierTier
    : bottleRound.multiplierTier;
  const allCheersActive = discreteActive
    ? discretePool.allCheersActive
    : bottleRound.allCheersActive;
  const safeStreak = discreteActive ? discretePool.safeStreak : bottleRound.safeStreak;
  const activePhase = discreteActive ? discretePool.phase : bottleRound.phase;
  const activeLastBoom = discreteActive ? discretePool.lastBoom : bottleRound.lastBoom;

  const danger = getDangerLevel(prob);
  const heatLevel: 0 | 1 | 2 =
    view === 'lobby' ? 0 : prob >= 0.5 || multiplierTier === 3 ? 2 : prob >= 0.25 ? 1 : 0;

  const pctDisplay = prefs.blindMode ? '??%' : `${Math.round(prob * 100)}%`;
  const penaltyPreview = formatDrinkPenalty(
    multiplierTier,
    prefs.drinkBaseUnit,
    allCheersActive
  );

  const bgImage =
    view === 'lobby'
      ? `url('${assetUrl('assets/lobby-festival-bg.webp')}')`
      : `url('${activeGameMeta.stageBgPath}')`;

  const probSubtitle = (() => {
    if (prefs.blindMode) {
      return discreteActive
        ? `剩 ${discretePool.intactCount} 位 · 盲压`
        : '盲压危机';
    }
    if (discreteActive) {
      const unit =
        discretePool.kind === 'revolver'
          ? '仓'
          : discretePool.kind === 'omikuji'
            ? '签'
            : '线';
      const hazard =
        discretePool.kind === 'revolver'
          ? '弹'
          : discretePool.kind === 'omikuji'
            ? '红签'
            : '火线';
      return `${discretePool.liveCount}${hazard} / 剩${discretePool.intactCount}${unit}`;
    }
    if (bottleRound.playerCount !== null) {
      return `⚖️${bottleRound.playerCount}人平权 · 第${bottleRound.step + 1}击`;
    }
    return bottleRound.step === 0 && bottleRound.isHotStart
      ? '🔥热锅开局 · 第1击'
      : `第 ${bottleRound.step + 1} 击爆率`;
  })();

  return (
    <div className="app-viewport">
      <main
        className={`izakaya-stage heat-${heatLevel} ${shakeClass} ${
          isResolving && prob >= 0.35 ? 'camera-zoom' : ''
        }`}
        style={{ backgroundImage: bgImage }}
      >
        <ParticleCanvas ref={particleRef} heatLevel={heatLevel} />
        {hitstopFlash && <div className="hitstop-flash" aria-hidden="true" />}

        {view === 'lobby' ? (
          <FestivalLobby
            mode={prefs.mode}
            intensity={prefs.intensity}
            playerCount={prefs.playerCount}
            randomStartHeat={prefs.randomStartHeat}
            muted={prefs.muted}
            totalBooms={prefs.report.totalBooms}
            onSelectGame={handleEnterGame}
            onChangeMode={handleChangeMode}
            onChangeIntensity={handleChangeIntensity}
            onToggleRandomHeat={handleToggleRandomHeat}
            onToggleMute={() => setPrefs((p) => ({ ...p, muted: !p.muted }))}
            onOpenReport={() => setOpenDrawer('report')}
            onOpenSettings={() => setOpenDrawer('settings')}
          />
        ) : (
          <>
            <ComicOverlay
              heatLevel={heatLevel}
              suspenseActive={isResolving && prob >= 0.3}
              callout={callout}
            />

            {prefs.dualView && (
              <div className={`dual-mirror-bar ${heatLevel === 2 ? 'fever' : ''}`}>
                <span className={`dual-mirror-prob ${danger}`}>{pctDisplay}</span>
                <div className="dual-mirror-meta">
                  <strong>{penaltyPreview.primary}</strong>
                  {allCheersActive && <span>🍻连坐</span>}
                  {heatLevel === 2 && <span className="mirror-fever">FEVER</span>}
                </div>
              </div>
            )}

            <header className="battle-topbar">
              <button
                type="button"
                className="back-plaque-btn"
                onClick={() => {
                  audioHaptics.playPassTurn();
                  setView('lobby');
                }}
              >
                <ChevronLeft size={17} strokeWidth={2.8} />
                <span>换台</span>
              </button>

              <div className="battle-center-pill">
                {heatLevel === 2 ? (
                  <span className="fever-badge">🔥 临界 FEVER!!</span>
                ) : safeStreak >= 2 ? (
                  <span className="combo-badge">{safeStreak} 连稳!!</span>
                ) : (
                  <span className="stage-mode-badge">
                    {activeGameMeta.shortName} · {prefs.mode === 'dare' ? '胆量' : '天命'}
                  </span>
                )}
              </div>

              <button
                type="button"
                className="hanko-menu-btn"
                onClick={() => {
                  audioHaptics.playPassTurn();
                  setOpenDrawer('menu');
                }}
                aria-label="打开酒馆印章菜单"
              >
                <span className="hanko-char">印</span>
                {prefs.report.totalBooms > 0 && <span className="hanko-dot" />}
              </button>
            </header>

            <section className="battle-scoreboard" aria-live="polite">
              <div className={`prob-arcade-wrap ${danger} ${heatLevel === 2 ? 'fever-shake' : ''}`}>
                <span className="prob-arcade-num">{pctDisplay}</span>
                <span className="prob-arcade-tag">{probSubtitle}</span>
              </div>

              <button
                type="button"
                className={`bet-wood-tag tier-${multiplierTier}`}
                onClick={() => setOpenDrawer('settings')}
              >
                <span className="bet-wood-label">若爆罚酒</span>
                <strong className="bet-wood-val">
                  {penaltyPreview.primary}
                  {allCheersActive ? ' +🍻' : ''}
                </strong>
              </button>
            </section>

            {/* Four Physically Coherent, Visceral Izakaya Games */}
            {prefs.activeGame === 'revolver' && (
              <RevolverGame
                pool={discretePool}
                mode={prefs.mode}
                blindMode={prefs.blindMode}
                roundSerial={roundSerial}
                onFinishSpin={handleRevolverFinishSpin}
                onCommitShot={(slotIdx, isGreed) =>
                  commitDiscretePick(slotIdx, isGreed, 'muzzle', 0.5, 0.38)
                }
                onSabotageAddBullet={() => handleDiscreteSabotage('revolver')}
                onPassTurn={handlePassAnyTurn}
                onMuzzleSpark={(isBoom) =>
                  particleRef.current?.burst(isBoom ? 'boom' : 'muzzle', 0.5, 0.36)
                }
              />
            )}

            {prefs.activeGame === 'omikuji' && (
              <OmikujiGame
                pool={discretePool}
                mode={prefs.mode}
                blindMode={prefs.blindMode}
                roundSerial={roundSerial}
                onCommitStick={(slotIdx, isGreed) =>
                  commitDiscretePick(slotIdx, isGreed, 'safe', 0.5, 0.42)
                }
                onSabotageInsertRed={() => handleDiscreteSabotage('omikuji')}
                onPassTurn={handlePassAnyTurn}
              />
            )}

            {prefs.activeGame === 'defuse' && (
              <DefuseGame
                pool={discretePool}
                mode={prefs.mode}
                blindMode={prefs.blindMode}
                roundSerial={roundSerial}
                onCommitCut={(slotIdx, isGreed, nx, ny) =>
                  commitDiscretePick(slotIdx, isGreed, 'muzzle', nx, ny)
                }
                onPassTurn={handlePassAnyTurn}
              />
            )}

            {prefs.activeGame === 'bottle' && (
              <BottleGame
                round={bottleRound}
                mode={prefs.mode}
                blindMode={prefs.blindMode}
                isResolving={isResolving}
                onTriggerTapWithSuspense={(isGreed) => runBottleTapWithSuspense(isGreed)}
                onTriggerHoldBaseInstant={() => {
                  const out = triggerAction(bottleRef.current, { isGreed: false });
                  return commitBottleOutcome(out, 'tap');
                }}
                onTriggerHoldTick={() => {
                  const out = triggerBottleHoldTick(bottleRef.current);
                  return commitBottleOutcome(out, 'holdTick');
                }}
                onPassTurn={handlePassAnyTurn}
              />
            )}
          </>
        )}

        {view === 'play' && activePhase === 'boom' && activeLastBoom && (
          <BoomModal
            boom={activeLastBoom}
            drinkBaseUnit={prefs.drinkBaseUnit}
            playerCount={prefs.playerCount}
            onNextRound={() => {
              audioHaptics.playPassTurn();
              resetActiveGame({ announceHot: true });
            }}
          />
        )}

        {openDrawer === 'menu' && (
          <StampMenuDrawer
            activeGame={prefs.activeGame}
            mode={prefs.mode}
            intensity={prefs.intensity}
            playerCount={prefs.playerCount}
            randomStartHeat={prefs.randomStartHeat}
            drinkBaseUnit={prefs.drinkBaseUnit}
            blindMode={prefs.blindMode}
            dualView={prefs.dualView}
            muted={prefs.muted}
            totalBooms={prefs.report.totalBooms}
            onSwitchGame={handleSwitchGameInPlay}
            onChangeMode={handleChangeMode}
            onToggleRandomHeat={handleToggleRandomHeat}
            onToggleBlind={() => {
              audioHaptics.playPassTurn();
              setPrefs((p) => ({ ...p, blindMode: !p.blindMode }));
            }}
            onToggleDual={() => {
              audioHaptics.playPassTurn();
              setPrefs((p) => ({ ...p, dualView: !p.dualView }));
            }}
            onToggleMute={() => setPrefs((p) => ({ ...p, muted: !p.muted }))}
            onOpenReport={() => setOpenDrawer('report')}
            onOpenSettings={() => setOpenDrawer('settings')}
            onResetRound={() => {
              audioHaptics.playPassTurn();
              resetActiveGame({ announceHot: true });
            }}
            onClose={() => setOpenDrawer('none')}
          />
        )}

        {openDrawer === 'settings' && (
          <SettingsDrawer
            intensity={prefs.intensity}
            playerCount={prefs.playerCount}
            randomStartHeat={prefs.randomStartHeat}
            drinkBaseUnit={prefs.drinkBaseUnit}
            onSelectIntensity={handleChangeIntensity}
            onSelectPlayerCount={handleChangePlayerCount}
            onToggleRandomHeat={handleToggleRandomHeat}
            onChangeDrinkBase={(unit) =>
              setPrefs((prev) => ({ ...prev, drinkBaseUnit: unit }))
            }
            onClose={() => setOpenDrawer('none')}
          />
        )}

        {openDrawer === 'report' && (
          <ReportDrawer
            report={prefs.report}
            onResetReport={() =>
              setPrefs((prev) => ({ ...prev, report: createEmptyReport() }))
            }
            onClose={() => setOpenDrawer('none')}
          />
        )}
      </main>
    </div>
  );
}
export default App;
