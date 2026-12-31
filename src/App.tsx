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
  createInitialRoundState,
  formatDrinkPenalty,
  getDangerLevel,
  passTurn,
  triggerAction,
  triggerBottleHoldTick,
  updateRoundSettings,
  type ActionOutcome,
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
import { CupsGame } from './components/games/CupsGame';
import { LanternGame } from './components/games/LanternGame';
import { RevolverGame } from './components/games/RevolverGame';

export function App() {
  const [prefs, setPrefs] = useState<PersistedAppState>(() => loadAppState());
  const [view, setView] = useState<'lobby' | 'play'>('lobby');
  const [round, setRound] = useState<RoundState>(() =>
    createInitialRoundState(prefs.intensity, prefs.mode, {
      playerCount: prefs.playerCount,
      randomStartHeat: prefs.randomStartHeat,
    })
  );
  const [roundSerial, setRoundSerial] = useState(1);
  const [isResolving, setIsResolving] = useState(false);
  const [callout, setCallout] = useState<ComicCallout | null>(null);
  const [shakeClass, setShakeClass] = useState<'' | 'shake-light' | 'shake-heavy'>('');
  const [hitstopFlash, setHitstopFlash] = useState(false);
  const [openDrawer, setOpenDrawer] = useState<'none' | 'menu' | 'settings' | 'report'>('none');

  const roundRef = useRef(round);
  roundRef.current = round;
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

  const commitOutcome = useCallback(
    (
      outcome: ActionOutcome,
      kind: 'tap' | 'holdTick',
      burstCoord?: { x: number; y: number }
    ): boolean => {
      const bx = burstCoord?.x ?? 0.5;
      const by = burstCoord?.y ?? 0.52;
      setRound(outcome.state);

      if (outcome.boomed && outcome.state.lastBoom) {
        const boom = outcome.state.lastBoom;
        audioHaptics.playBoom(boom.multiplierTier);
        triggerShake('shake-heavy');
        setHitstopFlash(true);
        window.setTimeout(() => setHitstopFlash(false), 320);
        particleRef.current?.burst('boom', bx, by);
        flashCallout('爆!!', 'boom', '干杯时刻!!', 650);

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
            highestSurvivedProb: Math.max(
              prev.report.highestSurvivedProb,
              outcome.state.highestSurvivedProb
            ),
            longestSafeStreak: Math.max(
              prev.report.longestSafeStreak,
              outcome.state.safeStreak
            ),
            greedSelfBooms:
              prev.report.greedSelfBooms + (boom.wasGreedSelfBoom ? 1 : 0),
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
        return true;
      }

      // Safe outcome!
      if (kind === 'holdTick') {
        audioHaptics.playHoldChargeTick(outcome.state.currentProbability);
        particleRef.current?.burst('greed', 0.5, 0.44);
        triggerShake('shake-light');
      } else {
        audioHaptics.playSafeAction(prefs.activeGame, outcome.state.currentProbability);
        audioHaptics.playSafeRelief(outcome.checkedProbability);

        const burstType: BurstKind = outcome.triggeredMutation
          ? outcome.triggeredMutation.tone === 'cool'
            ? 'cooldown'
            : 'greed'
          : prefs.activeGame === 'revolver'
            ? 'muzzle'
            : prefs.activeGame === 'cups' || prefs.activeGame === 'bottle'
              ? 'foam'
              : 'safe';
        particleRef.current?.burst(burstType, bx, by);

        if (outcome.checkedProbability >= 0.38 || outcome.state.greedPressesInTurn > 0) {
          triggerShake('shake-light');
        }
      }

      setPrefs((prev) => ({
        ...prev,
        report: {
          ...prev.report,
          totalSafeActions: prev.report.totalSafeActions + 1,
          highestSurvivedProb: Math.max(
            prev.report.highestSurvivedProb,
            outcome.checkedProbability
          ),
          longestSafeStreak: Math.max(
            prev.report.longestSafeStreak,
            outcome.state.safeStreak
          ),
        },
      }));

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
        flashCallout(bigWord, m.tone, m.shortDesc, 1150);
      } else if (kind === 'tap') {
        const pct = Math.round(outcome.checkedProbability * 100);
        if (outcome.state.greedPressesInTurn > 0) {
          flashCallout('加码稳!!', 'greed', `下家接招 · 压力飙升!`, 860);
        } else if (pct >= 55) {
          flashCallout('神躲!!', 'gold', prefs.blindMode ? '盲压绝境生还!' : `顶住 ${pct}% 绝杀!`, 950);
        } else if (pct >= 30) {
          flashCallout('险过!!', 'safe', prefs.blindMode ? '稳住没爆!' : `躲过 ${pct}%!`, 760);
        } else {
          flashCallout('稳!!', 'safe', undefined, 620);
        }
      }

      return false;
    },
    [flashCallout, prefs.activeGame, prefs.blindMode, prefs.drinkBaseUnit, triggerShake]
  );

  // Dynamic Anticipation Beat wrapper (0.18s low danger -> 0.54s critical freeze!)
  const runTapWithSuspense = useCallback(
    (
      isGreed: boolean,
      burstCoord?: { x: number; y: number },
      onResolvedSafe?: () => void
    ) => {
      if (isResolving || roundRef.current.phase === 'boom') return;
      const prob = roundRef.current.currentProbability;
      const delayMs = computeAnticipationMs(prob);

      setIsResolving(true);
      audioHaptics.playTensionBuild(prob, delayMs);

      suspenseTimerRef.current = window.setTimeout(() => {
        suspenseTimerRef.current = null;
        setIsResolving(false);
        const out = triggerAction(roundRef.current, { isGreed });
        const boomed = commitOutcome(out, 'tap', burstCoord);
        if (!boomed && onResolvedSafe) {
          onResolvedSafe();
        }
      }, delayMs);
    },
    [commitOutcome, isResolving]
  );

  const handleBottleHoldBaseInstant = useCallback(() => {
    const out = triggerAction(roundRef.current, { isGreed: false });
    return commitOutcome(out, 'tap', { x: 0.5, y: 0.45 });
  }, [commitOutcome]);

  const handleBottleHoldTick = useCallback(() => {
    const out = triggerBottleHoldTick(roundRef.current);
    return commitOutcome(out, 'holdTick', { x: 0.5, y: 0.42 });
  }, [commitOutcome]);

  const handlePassTurn = useCallback(() => {
    if (isResolving) return;
    audioHaptics.playPassTurn();
    setRound((prev) => passTurn(prev));
    flashCallout('交棒!', 'gold', '下家接招 🍶', 680);
  }, [flashCallout, isResolving]);

  const resetCurrentRound = useCallback(
    (overrides?: {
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
      const next = createInitialRoundState(
        overrides?.intensity ?? prefs.intensity,
        overrides?.mode ?? prefs.mode,
        {
          playerCount:
            overrides?.playerCount !== undefined
              ? overrides.playerCount
              : prefs.playerCount,
          randomStartHeat: overrides?.randomStartHeat ?? prefs.randomStartHeat,
        }
      );
      setRound(next);
      setRoundSerial((s) => s + 1);
      if (overrides?.announceHot && next.isHotStart) {
        flashCallout(
          '热锅开局!!',
          'greed',
          prefs.blindMode
            ? '盲压高温起手!!'
            : `起手即 ${Math.round(next.currentProbability * 100)}%!!`,
          950
        );
      } else {
        setCallout(null);
      }
    },
    [flashCallout, prefs.blindMode, prefs.intensity, prefs.mode, prefs.playerCount, prefs.randomStartHeat]
  );

  const handleEnterGame = (gameId: GameId) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, activeGame: gameId }));
    setView('play');
    resetCurrentRound({ announceHot: true });
  };

  const handleSwitchGameInPlay = (gameId: GameId) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, activeGame: gameId }));
    resetCurrentRound({ announceHot: true });
  };

  const handleChangeMode = (mode: PlayMode) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, mode }));
    setRound((prev) => updateRoundSettings(prev, { mode }));
  };

  const handleChangeIntensity = (intensity: IntensityId) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, intensity }));
    setRound((prev) => updateRoundSettings(prev, { intensity }));
  };

  const handleChangePlayerCount = (playerCount: PlayerCountOption) => {
    audioHaptics.playPassTurn();
    setPrefs((prev) => ({ ...prev, playerCount }));
    setRound((prev) => updateRoundSettings(prev, { playerCount }));
  };

  const handleToggleRandomHeat = () => {
    audioHaptics.playPassTurn();
    const nextVal = !prefs.randomStartHeat;
    setPrefs((prev) => ({ ...prev, randomStartHeat: nextVal }));
    setRound((prev) => updateRoundSettings(prev, { randomStartHeat: nextVal }));
  };

  const activeGameMeta = GAMES.find((g) => g.id === prefs.activeGame) ?? GAMES[0];
  const prob = round.currentProbability;
  const danger = getDangerLevel(prob);
  const heatLevel: 0 | 1 | 2 =
    view === 'lobby' ? 0 : prob >= 0.55 || round.multiplierTier === 3 ? 2 : prob >= 0.25 ? 1 : 0;

  const pctDisplay = prefs.blindMode ? '??%' : `${Math.round(prob * 100)}%`;
  const penaltyPreview = formatDrinkPenalty(
    round.multiplierTier,
    prefs.drinkBaseUnit,
    round.allCheersActive
  );

  const bgImage =
    view === 'lobby'
      ? `url('${assetUrl('assets/lobby-festival-bg.webp')}')`
      : `url('${activeGameMeta.stageBgPath}')`;

  return (
    <div className="app-viewport">
      <main
        className={`izakaya-stage heat-${heatLevel} ${shakeClass} ${
          isResolving && prob >= 0.35 ? 'camera-zoom' : ''
        }`}
        style={{ backgroundImage: bgImage }}
      >
        {/* 60fps Object-Pooled Festival Particle Engine */}
        <ParticleCanvas ref={particleRef} heatLevel={heatLevel} />

        {/* Hitstop Impact Flash */}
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
            {/* Manga Rays, Speedlines, FEVER Vignette & Kinetic Comic Callouts */}
            <ComicOverlay
              heatLevel={heatLevel}
              suspenseActive={isResolving && prob >= 0.3}
              callout={callout}
            />

            {/* Optional Upside-Down Mirrored Tabletop Strip for Opposite-Side Friends */}
            {prefs.dualView && (
              <div className={`dual-mirror-bar ${heatLevel === 2 ? 'fever' : ''}`}>
                <span className={`dual-mirror-prob ${danger}`}>{pctDisplay}</span>
                <div className="dual-mirror-meta">
                  <strong>{penaltyPreview.primary}</strong>
                  {round.allCheersActive && <span>🍻连坐</span>}
                  {heatLevel === 2 && <span className="mirror-fever">FEVER</span>}
                </div>
              </div>
            )}

            {/* Minimalist 2-Corner Arcade Top Bar (Zero Utility Icon Clutter!) */}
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
                ) : round.safeStreak >= 2 ? (
                  <span className="combo-badge">{round.safeStreak} 连稳!!</span>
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

            {/* Kinetic Arcade Probability & Drinking Bet Plaque */}
            <section className="battle-scoreboard" aria-live="polite">
              <div className={`prob-arcade-wrap ${danger} ${heatLevel === 2 ? 'fever-shake' : ''}`}>
                <span className="prob-arcade-num">{pctDisplay}</span>
                <span className="prob-arcade-tag">
                  {prefs.blindMode
                    ? round.playerCount !== null
                      ? `⚖️${round.playerCount}人平权 · 盲压`
                      : '盲压危机'
                    : round.playerCount !== null
                      ? `⚖️${round.playerCount}人平权 · 第${round.step + 1}击`
                      : round.step === 0 && round.isHotStart
                        ? '🔥热锅开局 · 第1击'
                        : `第 ${round.step + 1} 击爆率`}
                </span>
              </div>

              <button
                type="button"
                className={`bet-wood-tag tier-${round.multiplierTier}`}
                onClick={() => setOpenDrawer('settings')}
              >
                <span className="bet-wood-label">若爆罚酒</span>
                <strong className="bet-wood-val">
                  {penaltyPreview.primary}
                  {round.allCheersActive ? ' +🍻' : ''}
                </strong>
              </button>
            </section>

            {/* Active Bespoke Game Stage */}
            {prefs.activeGame === 'bottle' && (
              <BottleGame
                round={round}
                mode={prefs.mode}
                blindMode={prefs.blindMode}
                isResolving={isResolving}
                onTriggerTapWithSuspense={(isGreed) =>
                  runTapWithSuspense(isGreed, { x: 0.5, y: 0.45 })
                }
                onTriggerHoldBaseInstant={handleBottleHoldBaseInstant}
                onTriggerHoldTick={handleBottleHoldTick}
                onPassTurn={handlePassTurn}
              />
            )}

            {prefs.activeGame === 'revolver' && (
              <RevolverGame
                round={round}
                mode={prefs.mode}
                blindMode={prefs.blindMode}
                isResolving={isResolving}
                onTriggerWithSuspense={(isGreed) =>
                  runTapWithSuspense(isGreed, { x: 0.5, y: 0.44 })
                }
                onPassTurn={handlePassTurn}
              />
            )}

            {prefs.activeGame === 'lantern' && (
              <LanternGame
                round={round}
                mode={prefs.mode}
                blindMode={prefs.blindMode}
                muted={prefs.muted}
                isResolving={isResolving}
                onTriggerWithSuspense={(isGreed) =>
                  runTapWithSuspense(isGreed, { x: 0.5, y: 0.48 })
                }
                onPassTurn={handlePassTurn}
              />
            )}

            {prefs.activeGame === 'cups' && (
              <CupsGame
                round={round}
                mode={prefs.mode}
                blindMode={prefs.blindMode}
                roundSerial={roundSerial}
                isResolving={isResolving}
                onTriggerCupWithSuspense={(isGreed, nx, ny, onSafe) =>
                  runTapWithSuspense(isGreed, { x: nx, y: ny }, onSafe)
                }
                onPassTurn={handlePassTurn}
                onTableCleared={() => flashCallout('清桌!!', 'gold', '满杯高压延续!!', 1100)}
              />
            )}
          </>
        )}

        {/* Boom Celebration Modal (1s Anti-Misclick Lock) */}
        {view === 'play' && round.phase === 'boom' && round.lastBoom && (
          <BoomModal
            boom={round.lastBoom}
            drinkBaseUnit={prefs.drinkBaseUnit}
            playerCount={prefs.playerCount}
            onNextRound={() => {
              audioHaptics.playPassTurn();
              resetCurrentRound({ announceHot: true });
            }}
          />
        )}

        {/* Unified Hanko Seal Menu Drawer */}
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
              resetCurrentRound({ announceHot: true });
            }}
            onClose={() => setOpenDrawer('none')}
          />
        )}

        {/* Settings & Tonight Report Bottom Sheets */}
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
