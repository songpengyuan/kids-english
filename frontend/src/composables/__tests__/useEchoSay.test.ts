// @vitest-environment jsdom
/**
 * 游戏关「回声」（useEchoSay）行为：
 * - 拍中后先播标准音，停顿一下再开麦（避免把自己的示范录进去）
 * - 说准 → good；没出声 / 说得含糊 → soft；两种都**不扣分**，只回调 onSettle 让玩法继续
 * - 计数口径与点读轻跟读一致：只有真出过声（含 retry）才 onAttempt；no-speech / 权限 / 网络不计
 * - 设备没有 ASR（iOS Safari）→ visible=false、say() 返回 false，玩法走旧路径
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

vi.mock("../../services/speech", () => ({
  speak: vi.fn(() => Promise.resolve()),
  stopSpeaking: vi.fn(),
}));
vi.mock("../../utils/speechScore", () => ({
  asrSupported: vi.fn(() => true),
  createWordRecognizer: vi.fn(),
  scorePronunciation: vi.fn(),
  gradeScore: vi.fn(),
}));

import { useEchoSay } from "../useEchoSay";
import { speak, stopSpeaking } from "../../services/speech";
import {
  asrSupported,
  createWordRecognizer,
  scorePronunciation,
  gradeScore,
} from "../../utils/speechScore";

const penguin = { id: "penguin", en: "penguin", zh: "企鹅", emoji: "🐧", image: null, lessonId: "l16" } as never;

function makeRecognizer() {
  let cb: ((err: string | null, alts: string[]) => void) | null = null;
  const stub = {
    start: vi.fn(),
    stop: vi.fn(),
    abort: vi.fn(),
    onFinish: vi.fn((f: typeof cb) => {
      cb = f;
    }),
  };
  return { stub, getCb: () => cb! };
}

function setup() {
  const onAttempt = vi.fn();
  const onSettle = vi.fn();
  const echo = useEchoSay({ onAttempt, onSettle });
  return { echo, onAttempt, onSettle };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.mocked(asrSupported).mockReturnValue(true);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useEchoSay · 游戏内回声跟读", () => {
  it("先播标准音，620ms 后才开麦", async () => {
    const { stub } = makeRecognizer();
    vi.mocked(createWordRecognizer).mockReturnValue(stub as never);
    const { echo } = setup();

    expect(echo.say(penguin)).toBe(true);
    expect(speak).toHaveBeenCalledWith("penguin", expect.objectContaining({ wordId: "penguin" }));

    await vi.advanceTimersByTimeAsync(400);
    expect(createWordRecognizer).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(250);
    expect(createWordRecognizer).toHaveBeenCalledWith("penguin");
    expect(stub.start).toHaveBeenCalled();
  });

  it("说准了：good + 计一次开口 + 回调落定", async () => {
    const { stub, getCb } = makeRecognizer();
    vi.mocked(createWordRecognizer).mockReturnValue(stub as never);
    vi.mocked(scorePronunciation).mockReturnValue({ score: 92, heard: "penguin" } as never);
    vi.mocked(gradeScore).mockReturnValue("perfect");
    const { echo, onAttempt, onSettle } = setup();

    echo.say(penguin);
    await vi.advanceTimersByTimeAsync(650);
    getCb()(null, ["penguin"]);

    expect(echo.phase.value).toBe("good");
    expect(onAttempt).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenCalledWith("good", penguin);
  });

  it("没出声（no-speech）：soft、不计数，也照样回调离开这一题", async () => {
    const { stub, getCb } = makeRecognizer();
    vi.mocked(createWordRecognizer).mockReturnValue(stub as never);
    const { echo, onAttempt, onSettle } = setup();

    echo.say(penguin);
    await vi.advanceTimersByTimeAsync(650);
    getCb()("no-speech", []);

    expect(echo.phase.value).toBe("soft");
    expect(onAttempt).not.toHaveBeenCalled();
    expect(onSettle).toHaveBeenCalledWith("soft", penguin);
  });

  it("说得含糊（retry）：算真张口，反馈走 soft 不判错", async () => {
    const { stub, getCb } = makeRecognizer();
    vi.mocked(createWordRecognizer).mockReturnValue(stub as never);
    vi.mocked(scorePronunciation).mockReturnValue({ score: 40, heard: "pen" } as never);
    vi.mocked(gradeScore).mockReturnValue("retry");
    const { echo, onAttempt, onSettle } = setup();

    echo.say(penguin);
    await vi.advanceTimersByTimeAsync(650);
    getCb()(null, ["pen"]);

    expect(echo.phase.value).toBe("soft");
    expect(onAttempt).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenCalledWith("soft", penguin);
  });

  it("麦克风被拒：整段隐藏，回调 soft，不把孩子卡住", async () => {
    const { stub, getCb } = makeRecognizer();
    vi.mocked(createWordRecognizer).mockReturnValue(stub as never);
    const { echo, onSettle } = setup();

    echo.say(penguin);
    await vi.advanceTimersByTimeAsync(650);
    getCb()("not-allowed", []);

    expect(echo.visible.value).toBe(false);
    expect(onSettle).toHaveBeenCalledWith("soft", penguin);
    expect(echo.say(penguin)).toBe(false);
  });

  it("设备不支持 ASR：visible=false、say 返回 false，不建识别器", () => {
    vi.mocked(asrSupported).mockReturnValue(false);
    const { echo } = setup();

    expect(echo.visible.value).toBe(false);
    expect(echo.say(penguin)).toBe(false);
    expect(createWordRecognizer).not.toHaveBeenCalled();
  });

  it("cancel 后旧回调作废，不会把下一题判成这一题的结果", async () => {
    const { stub, getCb } = makeRecognizer();
    vi.mocked(createWordRecognizer).mockReturnValue(stub as never);
    const { echo, onSettle } = setup();

    echo.say(penguin);
    await vi.advanceTimersByTimeAsync(650);
    echo.cancel();
    getCb()(null, ["penguin"]);

    expect(stub.abort).toHaveBeenCalled();
    expect(echo.phase.value).toBe("idle");
    expect(onSettle).not.toHaveBeenCalled();
  });

  it("停声在播示范之前，避免和上一题的示范叠音", async () => {
    const { stub } = makeRecognizer();
    vi.mocked(createWordRecognizer).mockReturnValue(stub as never);
    const { echo } = setup();

    echo.say(penguin);
    const stopOrder = vi.mocked(stopSpeaking).mock.invocationCallOrder[0];
    const speakOrder = vi.mocked(speak).mock.invocationCallOrder[0];
    expect(stopOrder).toBeLessThan(speakOrder);
  });
});