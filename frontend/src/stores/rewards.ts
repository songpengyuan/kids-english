/**
 * 奖励 store（贝壳 + 英雄图鉴）—— Pinia + TS，localStorage 独立键存储。
 *
 * 玩法闭环：
 *   完成玩法 → 开宝箱 → 得贝壳（3~6）→ 攒够贝壳去"英雄图鉴"兑换形态
 *   所有宝箱（普通关卡结算 / 自由练习 / 地图独立宝箱关）统一 25% 概率
 *   随机掉一个**还没收集的形态**（惊喜感，不用等攒够）。
 *
 * 形态可以**升级**：重复兑换同一形态 +1★（上限 3★），给贝壳一个长期去处，
 * 也避免"集齐了就没有目标"（旧贴纸体系的问题）。
 *
 * 存储键 kids-english-rewards-v1 保持不变（历史键名禁止改动）。
 * 老数据（sticksers 贴纸）在 load() 时按原价折算成贝壳，不让孩子白攒。
 */
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { ALL_FORMS, FORM_TOTAL, formById, type FlatForm } from "../data/heroes";
import { getToken, requestWithTimeout } from "../services/api";
import type { components } from "../types/api";
import { useAuthStore } from "./auth";

type RewardsOut = components["schemas"]["RewardsOut"];

/** 形态最高星级 */
export const MAX_FORM_STARS = 3;
/** 旧贴纸的回收价（贝壳）：按当年售价折算，老数据不亏 */
export const LEGACY_STICKER_REFUND = 20;
/** 开箱直接掉落未收集形态的概率 */
/**
 * 开箱掉形态的概率（2026-11-15 激活）：惊喜掉落与兑换并存——掉落给"开箱可能
 * 直接开出新英雄"的惊喜（平均 5 箱 1 个，优先未收集），兑换保留"想要特定形态
 * 攒贝壳"的目标性。0 = 通道完全关闭（历史上的默认值，代码一直在，只是没开）。
 */
export const CHEST_FORM_CHANCE = 0.2;

/** 双倍贝壳概率（约每 8 箱一次；rng 消耗顺序：贝壳数→双倍判定→形态判定→形态挑选） */
export const SHELL_BONUS_CHANCE = 0.12;

/**
 * 星级 → 基础贝壳增减（奖励口径）。
 * 3★ +1 / 2★ 0 / 1★ −1 / 无 star 上下文 0（地图宝箱关、老调用方保持原样）。
 * 只挪 1 枚：差别看得见（均值 5.5 vs 3.5），但不改总量级。
 */
export function starBonusOf(stars: number | undefined): number {
  if (stars === undefined) return 0;
  if (stars >= 3) return 1;
  if (stars <= 1) return -1;
  return 0;
}

/** 一次开箱的结果 */
export interface ChestRoll {
  shells: number;
  /** 掉落的形态 id（没掉到就是 null） */
  formId: string | null;
  /** 掉到的形态是不是新的（用于"新形态登场"高光） */
  isNew: boolean;
  /** 双倍惊喜（低概率 shells×2，展示区高光 + 乐乐鸟报喜） */
  bonus: boolean;
  /**
   * 星级对基础贝壳的加成（-1 / 0 / +1，已计入 shells）。
   * 只在调用方给了 star 上下文时存在：满星多给 1 枚、1 星少给 1 枚，
   * 让孩子"这一箱为什么多/少"有可见因果（组件里单独一行文案）。
   */
  starBonus?: number;
}

const KEY = "kids-english-rewards-v1";

interface SavedState {
  shells?: number;
  /** 形态 → 星级（1..3） */
  forms?: Record<string, number>;
  chestsOpened?: number;
  /** 老数据：emoji 贴纸（迁移后不再写入） */
  stickers?: string[];
}

function load(): SavedState {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export const useRewardsStore = defineStore("rewards", () => {
  const saved = load();
  /** 贝壳数（通用货币） */
  const shells = ref<number>(Number(saved.shells) || 0);
  /** 已收集形态：id → 星级（1..3） */
  const forms = ref<Record<string, number>>(
    saved.forms && typeof saved.forms === "object" ? { ...saved.forms } : {}
  );
  /** 累计开箱次数 */
  const chestsOpened = ref<number>(Number(saved.chestsOpened) || 0);

  /* ---------- 老数据迁移：emoji 贴纸 → 贝壳 ---------- */
  const legacyStickers = Array.isArray(saved.stickers) ? saved.stickers : [];
  if (legacyStickers.length > 0) {
    shells.value += legacyStickers.length * LEGACY_STICKER_REFUND;
  }

  /** 随机整数 [min, max] */
  function randInt(min: number, max: number, rng: () => number): number {
    return Math.floor(rng() * (max - min + 1)) + min;
  }

  /* ---------- 云同步（奖励上云：换设备不丢） ---------- */

  /** 当前孩子 id（未登录/未选孩子 → null = 纯本地模式） */
  function activeChildId(): number | null {
    if (!getToken()) return null;
    return useAuthStore().currentChildId ?? null;
  }

  /**
   * 从后端拉取当前孩子奖励并合并（多设备首次同步）：
   * 奖励都是"只增不减"的累积量（贝壳/星级/开箱数），按各字段取 max 合并，
   * 不覆盖本机刚开的宝箱。
   */
  async function syncFromServer(): Promise<void> {
    const childId = activeChildId();
    if (childId === null) return;
    try {
      const res = await requestWithTimeout<RewardsOut>(`/children/${childId}/rewards`);
      if (res.ok) {
        const d = res.data;
        shells.value = Math.max(shells.value, d.shells || 0);
        for (const [id, stars] of Object.entries(d.forms || {})) {
          forms.value[id] = Math.max(forms.value[id] || 0, stars || 0);
        }
        chestsOpened.value = Math.max(chestsOpened.value, d.chestsOpened || 0);
        save();
      }
    } catch {
      /* 后端不可用：保持本地（纯本地模式） */
    }
  }

  /** 全量上报（开箱/兑换后即时；失败静默，下次变更自动重试） */
  function report(): void {
    const childId = activeChildId();
    if (childId === null) return;
    void requestWithTimeout<components["schemas"]["RewardsPutOut"]>(`/children/${childId}/rewards`, {
      method: "PUT",
      body: { shells: shells.value, forms: { ...forms.value }, chestsOpened: chestsOpened.value },
    }).catch(() => {
      /* 离线/后端不可用：下次变更再报 */
    });
  }

  function save() {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({ shells: shells.value, forms: forms.value, chestsOpened: chestsOpened.value })
      );
    } catch {
      /* 无痕模式写入失败，忽略 */
    }
    report();
  }
  // 迁移结果要落盘（否则每次启动都重复折算）
  if (legacyStickers.length > 0) save();

  /** 该形态星级（0 = 还没收集） */
  function starsOf(formId: string): number {
    return forms.value[formId] || 0;
  }
  function isOwned(formId: string): boolean {
    return starsOf(formId) > 0;
  }
  const ownedCount = computed(
    () => Object.values(forms.value).filter((n) => n > 0).length
  );
  /** 是否已集齐全部形态 */
  function allOwned(): boolean {
    return ownedCount.value >= FORM_TOTAL;
  }
  /** 图鉴完成度（0..100） */
  const albumPct = computed(() =>
    FORM_TOTAL ? Math.round((ownedCount.value / FORM_TOTAL) * 100) : 0
  );
  const totalStars = computed(() =>
    Object.values(forms.value).reduce((sum, n) => sum + Math.min(MAX_FORM_STARS, n || 0), 0)
  );

  /**
   * 开箱：给贝壳，另有 CHEST_FORM_CHANCE 概率掉形态（所有宝箱统一规则）。
   * 优先掉"还没收集"的；全收集后改为给随机已收集形态升星（满了就不再掉）。
   *
   * 贝壳基数仍是 3~6，再按**这一关拿了几颗星**加减 1（2026-12-17 奖励口径）：
   *   3★ = 4~7 / 2★ = 3~6（原口径）/ 1★ = 2~5；没给 star 上下文（地图宝箱关等）= 原 3~6。
   * 为什么按星而不是按箱固定：宝箱是唯一贝壳出水口，固定 3~6 时"认真答完拿 3 星"
   * 与"乱点混过去拿 1 星"给的钱一样，掌握度在元层就没有价格。只挪 1 枚既让孩子
   * 能感觉到差别（满星均值 5.5 vs 1 星 3.5，多约 57%），又不改总量级、不制造通胀。
   */
  function rollChest(rng: () => number = Math.random, opts: { stars?: number } = {}): ChestRoll {
    const stars = opts.stars;
    let shellsWon = randInt(3, 6, rng);
    // 星级对**基数**生效（双倍之前算），"满星 + 双倍"落在 8~14，不会失控成三倍
    const starBonus = starBonusOf(stars);
    shellsWon = Math.max(1, shellsWon + starBonus);
    // 双倍惊喜（2026-11-15 杠杆④ 惊喜变量）：约每 8 箱一次 shells×2。
    // 变量奖励 > 固定奖励——偶尔的意外之财比每次都一样的 3~6 枚更能让孩子
    // 对"下一箱"抱有期待。展示区高光 + 乐乐鸟报喜由组件按 bonus 字段联动。
    const bonus = rng() < SHELL_BONUS_CHANCE;
    if (bonus) shellsWon *= 2;
    let formId: string | null = null;
    let isNew = false;
    if (rng() < CHEST_FORM_CHANCE) {
      const missing = ALL_FORMS.filter((f) => !isOwned(f.id));
      if (missing.length > 0) {
        const picked = missing[randInt(0, missing.length - 1, rng)];
        formId = picked.id;
        isNew = true;
      } else {
        const upgradable = ALL_FORMS.filter((f) => starsOf(f.id) < MAX_FORM_STARS);
        if (upgradable.length > 0) {
          formId = upgradable[randInt(0, upgradable.length - 1, rng)].id;
        }
      }
    }
    return { shells: shellsWon, formId, isNew, bonus, ...(stars === undefined ? {} : { starBonus }) };
  }

  /** 发放奖励（贴纸时代的 grant 语义保留：只加不减） */
  function grant(roll: ChestRoll) {
    shells.value += roll.shells;
    if (roll.formId) {
      const cur = starsOf(roll.formId);
      forms.value[roll.formId] = Math.min(MAX_FORM_STARS, cur + 1);
    }
    chestsOpened.value += 1;
    save();
  }

  /**
   * 兑换 / 升级一个形态（贝壳消费出口）。
   * - 没收集过 → 解锁（"bought"）
   * - 已收集但没满星 → 升一星（"upgraded"）
   * - 已满星 / 贝壳不够 / id 非法 → 不改任何状态
   */
  function buyForm(formId: string): "bought" | "upgraded" | "maxed" | "poor" | "invalid" {
    const form: FlatForm | null = formById(formId);
    if (!form) return "invalid";
    const cur = starsOf(formId);
    if (cur >= MAX_FORM_STARS) return "maxed";
    if (shells.value < form.price) return "poor";
    shells.value -= form.price;
    forms.value[formId] = cur + 1;
    save();
    return cur === 0 ? "bought" : "upgraded";
  }

  function reset() {
    shells.value = 0;
    forms.value = {};
    chestsOpened.value = 0;
    localStorage.removeItem(KEY);
    // 仅清本地，不上报（调试用；云端数据保留）
  }

  return {
    shells,
    forms,
    chestsOpened,
    ownedCount,
    albumPct,
    totalStars,
    starsOf,
    isOwned,
    allOwned,
    rollChest,
    grant,
    buyForm,
    reset,
    syncFromServer,
  };
});
