export type GameId = 'bottle' | 'revolver' | 'lantern' | 'cups';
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
    tagline: '6~8 步慢热',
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
    tagline: '4~6 步黄金',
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
    tagline: '3~5 步爆裂',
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
    id: 'bottle',
    name: '高压清酒瓶',
    shortName: '爆瓶',
    stampKanji: '圧',
    subtitle: '长按憋压 · 木塞欲冲',
    tagline: '按越久越爆',
    fateHint: '点一下打气',
    dareHint: '按住憋压 · 松手坑下家',
    assetPath: assetUrl('assets/sake-bottle.webp'),
    stageBgPath: assetUrl('assets/stage-bottle-bg.webp'),
    accentColor: '#f29f38',
  },
  {
    id: 'revolver',
    name: '黄铜左轮',
    shortName: '左轮',
    stampKanji: '銃',
    subtitle: '空枪咔嗒 · 赌命转轮',
    tagline: '连扣加码',
    fateHint: '扣动扳机',
    dareHint: '安全后敢不敢连扣',
    assetPath: assetUrl('assets/brass-revolver.webp'),
    stageBgPath: assetUrl('assets/stage-revolver-bg.webp'),
    accentColor: '#e5b85c',
  },
  {
    id: 'lantern',
    name: '心跳红灯笼',
    shortName: '心跳',
    stampKanji: '鼓',
    subtitle: '心率狂飙 · 纯粹奇点',
    tagline: '极限红温',
    fateHint: '拍响灯笼',
    dareHint: '超频连拍拉爆心率',
    assetPath: assetUrl('assets/crimson-lantern.webp'),
    stageBgPath: assetUrl('assets/stage-lantern-bg.webp'),
    accentColor: '#ff4d30',
  },
  {
    id: 'cups',
    name: '命运清酒杯',
    shortName: '酒杯',
    stampKanji: '盃',
    subtitle: '红漆八杯 · 逐杯揭盅',
    tagline: '选杯玄学',
    fateHint: '任选一杯揭盅',
    dareHint: '敢不敢再贪一杯',
    assetPath: assetUrl('assets/sake-cup.webp'),
    stageBgPath: assetUrl('assets/stage-cups-bg.webp'),
    accentColor: '#e66c37',
  },
];

export function computeAnticipationMs(probability: number): number {
  if (probability < 0.22) return 180;
  if (probability < 0.45) return 320;
  if (probability < 0.65) return 440;
  return 540;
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
export const CUPS_PER_TABLE = 8;

export const DRINK_BASE_PRESETS = ['一口', '半杯', '满杯'] as const;
export const PLAYER_COUNT_OPTIONS = [null, 2, 3, 4, 5, 6, 7, 8, 10] as const;
export type PlayerCountOption = (typeof PLAYER_COUNT_OPTIONS)[number];
export const STORAGE_KEY = 'izakaya_odds_state_v1';

export const RANDOM_HEAT_RANGES: Record<IntensityId, [number, number]> = {
  chill: [0.0, 0.14],
  standard: [0.0, 0.24],
  wild: [0.04, 0.3],
};
