export type GameId = 'revolver' | 'pour' | 'omikuji' | 'defuse';
export type PlayMode = 'fate' | 'dare';
export type IntensityId = 'chill' | 'standard' | 'wild';
export type MutationId = 'surge' | 'cooldown' | 'double_pour' | 'all_cheers';
export type MultiplierTier = 1 | 2 | 3;

export interface IntensityProfile {
  id: IntensityId;
  label: string;
  tagline: string;
  baseProb: number;
  stepGrowth: number;
  convexPower: number;
  pityStep: number;
  greedBonus: number;
  doubleStepThreshold: number;
  critProbThreshold: number;
  mutationChance: number;
  targetEtbRange: [number, number];
}

export interface GameMeta {
  id: GameId;
  name: string;
  shortName: string;
  stampKanji: string;
  subtitle: string;
  tagline: string;
  fateHint: string;
  dareHint: string;
  assetPath: string;
  stageBgPath: string;
  accentColor: string;
  isDiscretePhysical: boolean;
}

export interface MutationMeta {
  id: MutationId;
  badge: string;
  shortDesc: string;
  tone: 'danger' | 'cool' | 'gold' | 'party';
}

export const INTENSITY_PROFILES: Record<IntensityId, IntensityProfile> = {
  chill: {
    id: 'chill',
    label: '小酌',
    tagline: '慢热稳健',
    baseProb: 0.026,
    stepGrowth: 0.0135,
    convexPower: 1.54,
    pityStep: 11,
    greedBonus: 0.048,
    doubleStepThreshold: 6,
    critProbThreshold: 0.72,
    mutationChance: 0.14,
    targetEtbRange: [6.0, 8.0],
  },
  standard: {
    id: 'standard',
    label: '常规',
    tagline: '黄金节奏',
    baseProb: 0.048,
    stepGrowth: 0.034,
    convexPower: 1.48,
    pityStep: 8,
    greedBonus: 0.07,
    doubleStepThreshold: 4,
    critProbThreshold: 0.68,
    mutationChance: 0.18,
    targetEtbRange: [4.0, 6.0],
  },
  wild: {
    id: 'wild',
    label: '猛局',
    tagline: '高危爆裂',
    baseProb: 0.082,
    stepGrowth: 0.068,
    convexPower: 1.42,
    pityStep: 6,
    greedBonus: 0.095,
    doubleStepThreshold: 3,
    critProbThreshold: 0.62,
    mutationChance: 0.22,
    targetEtbRange: [3.0, 5.0],
  },
};

export function assetUrl(relativePath: string): string {
  const base = import.meta.env?.BASE_URL ?? './';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  return `${cleanBase}${relativePath.replace(/^\/+/, '')}`;
}

export const GAMES: GameMeta[] = [
  {
    id: 'revolver',
    name: '黄铜左轮',
    shortName: '左轮',
    stampKanji: '銃',
    subtitle: '划动甩轮 · 棘轮60°进位',
    tagline: '真机械轮盘',
    fateHint: '扣动扳机进位一格',
    dareHint: '安全后敢不敢连扣',
    assetPath: assetUrl('assets/brass-revolver.webp'),
    stageBgPath: assetUrl('assets/stage-revolver-bg.webp'),
    accentColor: '#e5b85c',
    isDiscretePhysical: true,
  },
  {
    id: 'pour',
    name: '满杯溢酒',
    shortName: '倒酒',
    stampKanji: '溢',
    subtitle: '表面张力 · 谁漏谁干杯',
    tagline: '谁漏谁输',
    fateHint: '点一下倒进一口酒',
    dareHint: '按住狂倒 · 留绝命满杯给下家',
    assetPath: assetUrl('assets/pour-sake-icon.webp'),
    stageBgPath: assetUrl('assets/stage-pour-bg.webp'),
    accentColor: '#f4a938',
    isDiscretePhysical: false,
  },
  {
    id: 'omikuji',
    name: '御神签抽红',
    shortName: '抽签',
    stampKanji: '籤',
    subtitle: '慢拉竹签 · 尾端揭生死',
    tagline: '手指慢抽',
    fateHint: '上拉抽出一根竹签',
    dareHint: '安全后敢不敢再抽一根',
    assetPath: assetUrl('assets/omikuji-shaker.webp'),
    stageBgPath: assetUrl('assets/stage-omikuji-bg.webp'),
    accentColor: '#e65a37',
    isDiscretePhysical: true,
  },
  {
    id: 'defuse',
    name: '昭和拆弹线',
    shortName: '剪线',
    stampKanji: '断',
    subtitle: '宽距横排 · 划断导线',
    tagline: '划屏剪导线',
    fateHint: '点选或划断一根导线',
    dareHint: '安全后敢不敢连剪',
    assetPath: assetUrl('assets/defuse-timer-box.webp'),
    stageBgPath: assetUrl('assets/stage-defuse-bg.webp'),
    accentColor: '#5ec4c8',
    isDiscretePhysical: true,
  },
];

export function computeAnticipationMs(probability: number): number {
  if (probability < 0.22) return 180;
  if (probability < 0.45) return 300;
  if (probability < 0.65) return 400;
  return 480;
}

export const MUTATIONS: Record<MutationId, MutationMeta> = {
  surge: {
    id: 'surge',
    badge: '⚡ 概率暴走',
    shortDesc: '下击 +16% · 扛住则酒量升档',
    tone: 'danger',
  },
  cooldown: {
    id: 'cooldown',
    badge: '❄️ 奇迹泄压',
    shortDesc: '压力骤降 · 死里逃生',
    tone: 'cool',
  },
  double_pour: {
    id: 'double_pour',
    badge: '🔥 烈酒升档',
    shortDesc: '酒量倍率 +1 · 危机微涨',
    tone: 'gold',
  },
  all_cheers: {
    id: 'all_cheers',
    badge: '🍻 全员连坐',
    shortDesc: '若爆雷 · 全场陪饮一口',
    tone: 'party',
  },
};

export const PROB_LIMITS = {
  min: 0.02,
  max: 0.99,
  pityFloor: 0.98,
  surgeDelta: 0.16,
  doublePourDelta: 0.05,
  cooldownMinProb: 0.35,
  cooldownStepRollback: 2,
  allCheersMinProb: 0.42,
  mutationMinStep: 2,
} as const;

export const BOTTLE_HOLD_CONFIG = {
  baseHoldMs: 320,
  tickIntervalMs: 260,
  tickGreedBonus: 0.055,
  tickRiskSlice: 0.34,
  maxHoldTicks: 8,
} as const;

export const BOOM_LOCK_MS = 1000;
export const REVOLVER_CHAMBERS = 6;
export const DRINK_BASE_PRESETS = ['一口', '半杯', '满杯'] as const;
export const PLAYER_COUNT_OPTIONS = [null, 2, 3, 4, 5, 6, 7, 8, 10] as const;
export type PlayerCountOption = (typeof PLAYER_COUNT_OPTIONS)[number];
export const STORAGE_KEY = 'izakaya_odds_state_v2';

export const RANDOM_HEAT_RANGES: Record<IntensityId, [number, number]> = {
  chill: [0.0, 0.14],
  standard: [0.0, 0.24],
  wild: [0.04, 0.3],
};
