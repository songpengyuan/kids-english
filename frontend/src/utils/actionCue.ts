/** 从亲子口语句里抽出「我是 X，我会做这个动作」。
 *  匹配 `I am a penguin. I can turn my head!` 这类句，找不到就返回 null。 */
export function actionCue(
  phrases: readonly { en: string; zh: string }[] | undefined,
  wordEn: string
): { en: string; zh: string } | null {
  const key = wordEn.trim().toLowerCase();
  if (!key || !phrases?.length) return null;
  const hit = phrases.find((p) => {
    const en = p.en.toLowerCase();
    return en.startsWith(`i am a ${key}.`) || en.startsWith(`i am an ${key}.`);
  });
  return hit ? { en: hit.en, zh: hit.zh } : null;
}

/** 「Can you … like a seal?」邀请句。转盘先让孩子说词，再点这个听动作。 */
export function inviteCue(
  phrases: readonly { en: string; zh: string }[] | undefined,
  wordEn: string
): { en: string; zh: string } | null {
  const key = wordEn.trim().toLowerCase();
  if (!key || !phrases?.length) return null;
  const hit = phrases.find((p) => {
    const en = p.en.toLowerCase();
    return en.startsWith("can you ") && (en.includes(`like a ${key}`) || en.includes(`like an ${key}`));
  });
  return hit ? { en: hit.en, zh: hit.zh } : null;
}

/** 短冒险谢幕句，例如 “Yes! I can do it!”。没有就不显示。 */
export function finaleCue(
  phrases: readonly { en: string; zh: string }[] | undefined
): { en: string; zh: string } | null {
  const hit = phrases?.find((p) => p.en.toLowerCase().includes("i can do it"));
  return hit ? { en: hit.en, zh: hit.zh } : null;
}
