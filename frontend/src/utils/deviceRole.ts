/** 三端主任务：iPad 横屏玩游戏，电脑看视频学单词，手机听歌磨耳朵。 */

export type DeviceRole = "play" | "watch" | "listen";

export function resolveDeviceRole(input: {
  width: number;
  height: number;
  /** 鼠标桌面：(hover: hover) 且 (pointer: fine) */
  finePointer: boolean;
}): DeviceRole {
  const { width, height, finePointer } = input;
  const landscape = width > height;
  const phone = width < 600 || (landscape && height < 520);
  if (phone) return "listen";
  if (finePointer && width >= 900) return "watch";
  if (landscape && width >= 768 && height >= 600) return "play";
  if (width >= 600) return "watch";
  return "listen";
}

/** 自由菜单的展示顺序。不改 activityKeys，闯关「下一关」仍走原序列。 */
const LEAD: Record<DeviceRole, readonly string[]> = {
  play: ["puzzle", "cannon", "whack", "spinner", "catch", "spot", "pop"],
  watch: ["song", "learn"],
  listen: ["song"],
};

export function orderMenuKeys(keys: readonly string[], role: DeviceRole): string[] {
  const lead = LEAD[role];
  const rank = (key: string) => {
    const act = key.split(":")[0] ?? key;
    const i = lead.indexOf(act);
    return i < 0 ? lead.length : i;
  };
  return [...keys].sort((a, b) => rank(a) - rank(b) || keys.indexOf(a) - keys.indexOf(b));
}
