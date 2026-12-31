import {
  STORAGE_KEY,
  type GameId,
  type IntensityId,
  type MultiplierTier,
  type PlayMode,
  type PlayerCountOption,
} from '../config/gameConfig';

export interface BoomHistoryEntry {
  id: string;
  timestamp: number;
  gameId: GameId;
  probability: number;
  step: number;
  multiplierTier: MultiplierTier;
  allCheers: boolean;
  wasGreedSelfBoom: boolean;
  penaltyText: string;
}

export interface TonightReport {
  totalBooms: number;
  totalSafeActions: number;
  highestSurvivedProb: number;
  longestSafeStreak: number;
  greedSelfBooms: number;
  allCheersCount: number;
  history: BoomHistoryEntry[];
}

export interface PersistedAppState {
  activeGame: GameId;
  mode: PlayMode;
  intensity: IntensityId;
  playerCount: PlayerCountOption;
  randomStartHeat: boolean;
  blindMode: boolean;
  dualView: boolean;
  muted: boolean;
  drinkBaseUnit: string;
  report: TonightReport;
}

export function createEmptyReport(): TonightReport {
  return {
    totalBooms: 0,
    totalSafeActions: 0,
    highestSurvivedProb: 0,
    longestSafeStreak: 0,
    greedSelfBooms: 0,
    allCheersCount: 0,
    history: [],
  };
}

export const DEFAULT_APP_STATE: PersistedAppState = {
  activeGame: 'revolver',
  mode: 'dare',
  intensity: 'standard',
  playerCount: null,
  randomStartHeat: true,
  blindMode: false,
  dualView: false,
  muted: false,
  drinkBaseUnit: '一口',
  report: createEmptyReport(),
};

const VALID_GAMES: GameId[] = ['revolver', 'bottle', 'omikuji', 'defuse'];

export function loadAppState(): PersistedAppState {
  if (typeof window === 'undefined') return DEFAULT_APP_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APP_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    const safeGame: GameId =
      parsed.activeGame && VALID_GAMES.includes(parsed.activeGame)
        ? parsed.activeGame
        : DEFAULT_APP_STATE.activeGame;
    return {
      ...DEFAULT_APP_STATE,
      ...parsed,
      activeGame: safeGame,
      report: {
        ...createEmptyReport(),
        ...(parsed.report ?? {}),
        history: Array.isArray(parsed.report?.history) ? parsed.report.history.slice(0, 20) : [],
      },
    };
  } catch {
    return DEFAULT_APP_STATE;
  }
}

export function saveAppState(state: PersistedAppState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore private-mode storage quota errors
  }
}
