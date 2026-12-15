/**
 * 把列表切成「章节」：每章 2–3 项，横向滑着看。
 * 关卡列表 / 词表都可用。余 1 时并入上一章（避免单独一章一项）。
 */
export function wordChapters<T>(items: readonly T[], size = 3): T[][] {
  const n = Math.max(2, Math.min(3, size));
  if (!items.length) return [];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += n) {
    out.push(items.slice(i, i + n));
  }
  if (out.length >= 2 && out[out.length - 1].length === 1) {
    const last = out.pop()!;
    out[out.length - 1] = [...out[out.length - 1], ...last];
  }
  return out;
}
