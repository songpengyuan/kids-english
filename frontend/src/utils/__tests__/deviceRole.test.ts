import { describe, expect, it } from "vitest";
import { orderMenuKeys, resolveDeviceRole } from "../deviceRole";

describe("resolveDeviceRole", () => {
  it("手机竖屏和横屏都是听歌", () => {
    expect(resolveDeviceRole({ width: 390, height: 844, finePointer: false })).toBe("listen");
    expect(resolveDeviceRole({ width: 844, height: 390, finePointer: false })).toBe("listen");
  });

  it("iPad 横屏玩游戏，竖屏看视频学单词", () => {
    expect(resolveDeviceRole({ width: 1024, height: 768, finePointer: false })).toBe("play");
    expect(resolveDeviceRole({ width: 768, height: 1024, finePointer: false })).toBe("watch");
  });

  it("鼠标桌面看视频学单词，不把宽屏当成 iPad", () => {
    expect(resolveDeviceRole({ width: 1440, height: 900, finePointer: true })).toBe("watch");
  });
});

describe("orderMenuKeys", () => {
  const keys = ["song", "pop", "learn", "quiz", "cannon", "puzzle"];

  it("玩游戏时游戏关排到前面，其余保持原顺序", () => {
    expect(orderMenuKeys(keys, "play")).toEqual(["puzzle", "cannon", "pop", "song", "learn", "quiz"]);
  });

  it("看视频时童谣和学单词在前", () => {
    expect(orderMenuKeys(keys, "watch")).toEqual(["song", "learn", "pop", "quiz", "cannon", "puzzle"]);
  });

  it("听歌时只把童谣提前", () => {
    expect(orderMenuKeys(keys, "listen")).toEqual(["song", "pop", "learn", "quiz", "cannon", "puzzle"]);
  });
});
