import { describe, expect, it } from "vitest";
import { actionCue, finaleCue, inviteCue } from "../actionCue";

const phrases = [
  { en: "Can you turn your head like a penguin?", zh: "你能像企鹅一样转头吗？" },
  { en: "I am a penguin. I can turn my head!", zh: "我是企鹅，我会转头！" },
  { en: "I am an elephant. I can stomp my foot!", zh: "我是大象，我会跺脚！" },
];

describe("actionCue", () => {
  it("按动物名找到「我会…」那句", () => {
    expect(actionCue(phrases, "penguin")?.zh).toBe("我是企鹅，我会转头！");
    expect(actionCue(phrases, "Elephant")?.en).toContain("stomp");
  });

  it("没有对应句就返回 null", () => {
    expect(actionCue(phrases, "cat")).toBeNull();
    expect(actionCue(undefined, "cat")).toBeNull();
  });
});

describe("inviteCue", () => {
  it("找到 Can you … like a/an 动物", () => {
    expect(inviteCue(phrases, "penguin")?.en).toContain("turn your head");
    expect(inviteCue(phrases, "cat")).toBeNull();
  });
});

describe("finaleCue", () => {
  it("找到 I can do it，没有就空", () => {
    expect(finaleCue([{ en: "Yes! I can do it!", zh: "是的，我能做到！" }])?.en).toContain("I can do it");
    expect(finaleCue(phrases)).toBeNull();
  });
});
