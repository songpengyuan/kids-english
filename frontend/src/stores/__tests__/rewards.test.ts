// @vitest-environment jsdom
/**
 * 奖励 store 测试（贝壳 → 英雄形态）：
 * 兑换/升级/满级、开箱掉落、全收集后的行为、老贴纸数据折算、持久化读回、云同步。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { CHEST_FORM_CHANCE, LEGACY_STICKER_REFUND, MAX_FORM_STARS, starBonusOf, useRewardsStore } from "../rewards";
import { ALL_FORMS, FORM_TOTAL } from "../../data/heroes";
import { useAuthStore } from "../auth";
import { setToken } from "../../services/api";

const KEY = "kids-english-rewards-v1";

/** 可控随机序列（按次返回），用于断言开箱结果 */
function seq(values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe("rewards store · 兑换与升级", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("初始：没有贝壳也没有形态", () => {
    const r = useRewardsStore();
    expect(r.shells).toBe(0);
    expect(r.ownedCount).toBe(0);
    expect(r.albumPct).toBe(0);
  });

  it("贝壳不够 → poor，且不改任何状态", () => {
    const r = useRewardsStore();
    expect(r.buyForm("tiga-multi")).toBe("poor");
    expect(r.shells).toBe(0);
    expect(r.isOwned("tiga-multi")).toBe(false);
  });

  it("兑换 → 1★ 并扣款；重复兑换 → 升级；到 3★ → maxed 且不再扣款", () => {
    const r = useRewardsStore();
    r.grant({ shells: 200, formId: null, isNew: false, bonus: false });
    const price = ALL_FORMS.find((f) => f.id === "tiga-multi")!.price;
    expect(r.buyForm("tiga-multi")).toBe("bought");
    expect(r.starsOf("tiga-multi")).toBe(1);
    expect(r.shells).toBe(200 - price);
    expect(r.buyForm("tiga-multi")).toBe("upgraded");
    expect(r.starsOf("tiga-multi")).toBe(2);
    expect(r.buyForm("tiga-multi")).toBe("upgraded");
    expect(r.starsOf("tiga-multi")).toBe(MAX_FORM_STARS);
    const left = r.shells;
    expect(r.buyForm("tiga-multi")).toBe("maxed");
    expect(r.shells).toBe(left); // 满级后不再扣款
  });

  it("非法形态 id → invalid", () => {
    const r = useRewardsStore();
    r.grant({ shells: 100, formId: null, isNew: false, bonus: false });
    expect(r.buyForm("not-a-form")).toBe("invalid");
    expect(r.shells).toBe(100);
  });

  it("稀有度决定价格：常见 20 / 稀有 60 / 传说 120", () => {
    const r = useRewardsStore();
    r.grant({ shells: 500, formId: null, isNew: false, bonus: false });
    const before = r.shells;
    expect(r.buyForm("tiga-multi")).toBe("bought"); // common
    expect(before - r.shells).toBe(20);
    const b2 = r.shells;
    expect(r.buyForm("tiga-sky")).toBe("bought"); // rare
    expect(b2 - r.shells).toBe(60);
    const b3 = r.shells;
    expect(r.buyForm("z-delta")).toBe("bought"); // legend
    expect(b3 - r.shells).toBe(120);
  });
});

describe("rewards store · 开箱", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("开箱固定给贝壳（没命中双倍与掉落时）", () => {
    const r = useRewardsStore();
    // rng 依次：贝壳(0 → 3)、双倍(0.9 → 无)、掉落判定(0.9 → 不掉)、挑选(0 不消耗)
    const roll = r.rollChest(seq([0, 0.9, 0.9, 0]));
    expect(roll.shells).toBe(3);
    expect(roll.bonus).toBe(false);
    expect(roll.formId).toBeNull();
    expect(roll.isNew).toBe(false);
  });

  it("双倍惊喜：低概率 shells×2（杠杆④ 惊喜变量，变量奖励 > 固定奖励）", () => {
    const r = useRewardsStore();
    // rng 依次：贝壳(0.5 → 5)、双倍(0.05 < SHELL_BONUS_CHANCE → ×2 = 10)、掉落(0.9 → 无)
    const roll = r.rollChest(seq([0.5, 0.05, 0.9, 0]));
    expect(roll.shells).toBe(10);
    expect(roll.bonus).toBe(true);
  });

  it("命中掉落且未收集过：优先掉新形态（isNew=true）——惊喜通道 2026-11-15 激活", () => {
    const r = useRewardsStore();
    // rng 依次：贝壳(0.99 → 6)、双倍(0.9 → 无)、掉落判定(0.05 < 0.2 → 命中)、挑选 0
    const roll = r.rollChest(seq([0.99, 0.9, 0.05, 0]));
    expect(roll.shells).toBe(6);
    expect(roll.formId).toBeTruthy();
    expect(roll.isNew).toBe(true);
    expect(r.isOwned(roll.formId!)).toBe(false); // grant 前：还没收集
  });

  it("奖励口径：贝壳按这一关的星级加减 1（宝箱是唯一出水口，掌握度要有价格）", () => {
    const r = useRewardsStore();
    // 同一随机序列（贝壳 0.5 → 5），只改星级：3★ 6 / 2★ 5 / 1★ 4 / 无上下文 5
    const three = r.rollChest(seq([0.5, 0.9, 0.9, 0]), { stars: 3 });
    const two = r.rollChest(seq([0.5, 0.9, 0.9, 0]), { stars: 2 });
    const one = r.rollChest(seq([0.5, 0.9, 0.9, 0]), { stars: 1 });
    const none = r.rollChest(seq([0.5, 0.9, 0.9, 0]));
    expect([three.shells, two.shells, one.shells, none.shells]).toEqual([6, 5, 4, 5]);
    // 星级加成只在有 star 上下文时返回（组件据此显示"满星 +1"）
    expect([three.starBonus, two.starBonus, one.starBonus, none.starBonus])
      .toEqual([1, 0, -1, undefined]);
  });

  it("星级加成落在双倍之前：满星 + 双倍 = 8~14，不会失控成三倍", () => {
    const r = useRewardsStore();
    // 贝壳(0.99 → 6) + 满星 1 = 7，双倍 → 14
    const roll = r.rollChest(seq([0.99, 0.05, 0.9, 0]), { stars: 3 });
    expect(roll.shells).toBe(14);
    expect(roll.bonus).toBe(true);
    expect(roll.starBonus).toBe(1);
  });

  it("starBonusOf：无上下文 / 1~3 星 / 越界值", () => {
    expect(starBonusOf(undefined)).toBe(0);
    expect(starBonusOf(0)).toBe(-1); // 0 星（song 记 1 分封顶这类）也按最低档
    expect(starBonusOf(1)).toBe(-1);
    expect(starBonusOf(2)).toBe(0);
    expect(starBonusOf(3)).toBe(1);
  });

  it("没命中掉落时只给贝壳", () => {
    const r = useRewardsStore();
    // rng 依次：贝壳(0.99 → 6)、双倍(0.5 → 无)、掉落判定(超过概率 → 不掉)
    const roll = r.rollChest(seq([0.99, 0.5, CHEST_FORM_CHANCE + 0.01]));
    expect(roll.shells).toBe(6);
    expect(roll.formId).toBeNull();
  });

  it("集齐但未满星：命中掉落改为升星（不 isNew）——惊喜通道的兜底语义", () => {
    const r = useRewardsStore();
    for (const f of ALL_FORMS) r.grant({ shells: 0, formId: f.id, isNew: true, bonus: false });
    expect(r.ownedCount).toBe(FORM_TOTAL);
    expect(r.allOwned()).toBe(true);
    expect(r.albumPct).toBe(100);
    const roll = r.rollChest(seq([0, 0.9, 0.1, 0]));
    expect(roll.shells).toBe(3);
    expect(roll.formId).toBeTruthy(); // 升星一个未满星形态
    expect(roll.isNew).toBe(false);
  });

  it("形态全部满星后开箱不再掉形态（只给贝壳）", () => {
    const r = useRewardsStore();
    for (let i = 0; i < MAX_FORM_STARS; i++) {
      for (const f of ALL_FORMS) r.grant({ shells: 0, formId: f.id, isNew: i === 0, bonus: false });
    }
    expect(r.totalStars).toBe(FORM_TOTAL * MAX_FORM_STARS);
    const roll = r.rollChest(seq([0, 0.9, 0.1, 0]));
    expect(roll.formId).toBeNull();
  });
});

describe("rewards store · 老数据迁移与持久化", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("老的 emoji 贴纸按原价折算成贝壳（不让孩子白攒）", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ shells: 10, stickers: ["🐙", "🐬", "⭐"], chestsOpened: 4 })
    );
    setActivePinia(createPinia());
    const r = useRewardsStore();
    expect(r.shells).toBe(10 + 3 * LEGACY_STICKER_REFUND);
    expect(r.chestsOpened).toBe(4);
    // 迁移结果落盘：再读一次不会重复折算
    setActivePinia(createPinia());
    expect(useRewardsStore().shells).toBe(10 + 3 * LEGACY_STICKER_REFUND);
  });

  it("形态与星级读回（模拟应用重启）", () => {
    const r = useRewardsStore();
    r.grant({ shells: 50, formId: "zero-base", isNew: true, bonus: false });
    setActivePinia(createPinia());
    const r2 = useRewardsStore();
    expect(r2.shells).toBe(50);
    expect(r2.starsOf("zero-base")).toBe(1);
  });

  it("损坏数据按新号处理，不崩溃", () => {
    localStorage.setItem(KEY, "{oops");
    const r = useRewardsStore();
    expect(r.shells).toBe(0);
    expect(r.ownedCount).toBe(0);
  });
});

describe("rewards store · 云同步（奖励上云）", () => {
  /** 简单 fetch mock：记录调用，按路由返回 */
  function mockFetch(routes: Record<string, unknown>) {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fn = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const body = routes[url];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    vi.stubGlobal("fetch", fn);
    return { calls, fn };
  }

  /** 模拟已登录 + 已选孩子（孩子 id=1） */
  function loginAsParent() {
    setToken("test-token");
    const auth = useAuthStore();
    auth.family = { familyId: 1, familyName: "测试家", email: null, nickname: "测试家", createdAt: null };
    auth.children = [{ id: 1, name: "程程", avatar: null, birthDate: null }];
    auth.currentChildId = 1;
    auth.ready = true;
  }

  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("已登录：开箱发奖后即时报到 /rewards/{child}", async () => {
    loginAsParent();
    const { calls, fn } = mockFetch({});
    const r = useRewardsStore();
    r.grant({ shells: 5, formId: null, isNew: false, bonus: false });
    await vi.waitFor(() => expect(fn).toHaveBeenCalled());
    const put = calls.find((c) => c.url === "/api/v1/children/1/rewards");
    expect(put).toBeTruthy();
    expect(put!.init!.method).toBe("PUT");
    const body = JSON.parse(put!.init!.body as string) as {
      shells: number;
      forms: Record<string, number>;
      chestsOpened: number;
    };
    expect(body.shells).toBe(5);
    expect(body.chestsOpened).toBe(1);
  });

  it("未登录：发奖不上报（纯本地模式）", async () => {
    const { fn } = mockFetch({});
    const r = useRewardsStore();
    r.grant({ shells: 5, formId: null, isNew: false, bonus: false });
    await new Promise((res) => setTimeout(res, 20));
    expect(fn).not.toHaveBeenCalled();
  });

  it("syncFromServer：各字段取 max 合并，不覆盖本地更高值", async () => {
    loginAsParent();
    mockFetch({
      "/api/v1/children/1/rewards": {
        ok: true,
        data: { shells: 42, forms: { leo: 2, bun: 3 }, chestsOpened: 9 },
        updated_at: "2026-10-15 10:00:00",
      },
    });
    const r = useRewardsStore();
    r.grant({ shells: 100, formId: null, isNew: false, bonus: false }); // 本地 100 贝壳 > 云端
    r.grant({ shells: 0, formId: "leo", isNew: false, bonus: false }); // 本地 leo 1★ < 云端 2★
    await r.syncFromServer();
    expect(r.shells).toBe(100); // 本地更高 → 保留本地
    expect(r.starsOf("leo")).toBe(2); // 云端更高 → 补到云端
    expect(r.starsOf("bun")).toBe(3); // 云端独有 → 补入
    expect(r.chestsOpened).toBe(9); // 云端更高 → 补入
  });

  it("syncFromServer：未登录不请求", async () => {
    const { fn } = mockFetch({});
    const r = useRewardsStore();
    await r.syncFromServer();
    expect(fn).not.toHaveBeenCalled();
  });
});
