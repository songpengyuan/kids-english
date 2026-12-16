// @vitest-environment jsdom
/**
 * QuizView 接入 useActivityRuntime 后的行为回归：
 * 点错 / 点对分别把 item_answered 事件送进领域投影器，
 * 掌握度落库（阶段 1 迁移：组件不再直接写 progress store）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

vi.mock("../../../services/speech", () => ({
  speak: vi.fn().mockResolvedValue(undefined),
  speakZh: vi.fn(),
  stopSpeaking: vi.fn(),
}));
vi.mock("../../../services/effects", () => ({
  sfxCorrect: vi.fn(),
  sfxTap: vi.fn(),
  sfxWrong: vi.fn(),
}));

import { speak } from "../../../services/speech";
import { useProgressStore } from "../../../stores/progress";
import type { Word } from "../../../data/lessons";
import QuizView from "../QuizView.vue";

const speakMock = speak as unknown as { mock: { calls: unknown[][] } };

const WORDS = ["cat", "dog", "pig", "fox"].map(
  (en) =>
    ({
      id: en,
      en,
      zh: en,
      lessonId: "l4",
      emoji: "🐱",
      image: "",
    }) as unknown as Word
);

function mountQuiz() {
  const pinia = createPinia();
  setActivePinia(pinia);
  return mount(QuizView, {
    props: { words: WORDS },
    global: {
      plugins: [pinia],
      // 只测玩法逻辑与事件接线：场景外壳用轻量 stub（HUD/场景图与本测试无关）
      stubs: {
        GameScene: { template: '<div class="ws"><slot name="bar" /><slot /></div>' },
      },
    },
  });
}

/** 开题 350ms 后统一朗读当前题目标词（拿它来定位正确选项） */
async function targetEn(w: ReturnType<typeof mountQuiz>): Promise<string> {
  await vi.advanceTimersByTimeAsync(400);
  const calls = speakMock.mock.calls;
  return calls[calls.length - 1][0] as string;
}

function optionByEn(w: ReturnType<typeof mountQuiz>, en: string) {
  const opt = w.findAll(".opt").find((o) => o.find(".w").text() === en);
  expect(opt, `选项 ${en}`).toBeTruthy();
  return opt!;
}

describe("QuizView · 领域事件接线（useActivityRuntime）", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    speakMock.mock.calls.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("点错 → recordWord(wrong:1)；再点对 → correct:1（不再直接写 store，走领域事件投影）", async () => {
    const w = mountQuiz();
    const progress = useProgressStore();
    const target = await targetEn(w);
    const wrongEn = WORDS.find((x) => x.en !== target)!.en;

    await optionByEn(w, wrongEn).trigger("click");
    expect(progress.progress.l4.words![wrongEn].wrong).toBe(1);
    expect(progress.progress.l4.words![wrongEn].correct).toBeUndefined();

    await optionByEn(w, target).trigger("click");
    expect(progress.progress.l4.words![target].correct).toBe(1);
    expect(progress.progress.l4.words![target].wrong).toBeUndefined();

    w.unmount();
  });
});
