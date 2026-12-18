/**
 * 星星罐（Kid-First P3 · S4）——把累计星星换成「装满感」的可视进度，而不是数字。
 *
 * 口径：一罐装 `STAR_JAR_CAP` 颗星，累计星数推进罐子填充；
 * 满罐那一刻停在「装满」（不立刻掉回 0），下一颗星才开新一罐。
 * 纯函数，组件只负责把 pct 画成进度条 + 文案。
 */
export const STAR_JAR_CAP = 30;

export interface StarJarState {
  /** 累计总星数 */
  total: number;
  /** 当前这一罐已装星数（0..cap；满罐停在 cap） */
  inJar: number;
  cap: number;
  /** 0..100 整数百分比（进度条宽度） */
  pct: number;
  /** 离装满还差几颗 */
  remaining: number;
  /** 这一罐是否正满 */
  full: boolean;
  /** 已装满过的罐数 */
  jarsFilled: number;
}

export function starJarOf(totalStars: number): StarJarState {
  const total = Math.max(0, Math.floor(Number(totalStars) || 0));
  const jarsFilled = Math.floor(total / STAR_JAR_CAP);
  // 0 颗 = 空罐；30 颗 = 满罐（不是 0）；31 颗 = 新一罐的第 1 颗
  const inJar = total === 0 ? 0 : ((total - 1) % STAR_JAR_CAP) + 1;
  return {
    total,
    inJar,
    cap: STAR_JAR_CAP,
    pct: Math.round((inJar / STAR_JAR_CAP) * 100),
    remaining: STAR_JAR_CAP - inJar,
    full: inJar === STAR_JAR_CAP,
    jarsFilled,
  };
}

/** 罐子副文案（静音也能读：文字 + 进度条宽度 + 满罐高亮三重编码） */
export function starJarCaption(s: StarJarState): string {
  return s.full ? "星星罐装满啦！" : `再得 ${s.remaining} 颗星就满啦`;
}
