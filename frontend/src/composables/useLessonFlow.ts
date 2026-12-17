/**
 * 课程流程（阶段 2-3：从 LessonView 抽取）。
 *
 * 一门课的完整状态机：
 *   menu（玩法菜单）→ song/learn/quiz/memory/match/speak/order/talk（玩法）
 *   → result（结算：闯关大画面 / 自由结算）
 *
 * 职责：
 *  - stage 迁移与深链解析（/course/:id/:stage / /course/:id/game/quest?step=）；
 *  - 结算（星数、今日学情、连击横幅、庆祝）。
 * 玩法菜单的测量/排布已内聚到 lesson/LessonMenu.vue（pickColumns 由菜单组件持有）。
 *
 * 闯关身份（questMode/关卡序号/下一关）在 useQuest 中，本模块通过
 * quest 对象协作：quest.finish() 在结算时被调用，驱动关卡完成大画面。
 */
import { computed, onUnmounted, ref, watch, type ComputedRef, type Ref } from "vue";
import type { Router, RouteLocationNormalizedLoadedGeneric } from "vue-router";
import { splitActKey, type Lesson } from "../data/lessons";
import { lessonLevels } from "../data/pathLevels";
import { useContentStore } from "../stores/content";
import type { QuestAct, UseQuest } from "./useQuest";
import { bigCelebrate, celebrate } from "../services/effects";
import { speak } from "../services/speech";
import { hapticTap } from "../services/haptics";
import { track } from "../services/telemetry";
import { traceStepAbandon, traceStepDone, traceStepStart } from "../services/stepTrace";
import { emitSessionCompleted } from "../domain";
import { useMascot } from "./useMascot";

/**
 * 课时流程阶段。
 * 曾经还有一个 `questMap`（课内闯关地图）——现在闯关是独立的 `/course/:id/game`，
 * 课内不再画地图，这个阶段已下线（LessonView 里的分支与 LessonQuestMap 组件一并删除）。
 */
export type LessonStage =
  | "menu"
  | "learn"
  | "quiz"
  | "memory"
  | "match"
  | "speak"
  | "order"
  | "song"
  | "talk"
  | "spinner"
  /** 游戏关：戳泡泡（听音戳破对的那颗） */
  | "pop"
  /** 游戏关：拼一拼（把本课封面拼回来） */
  | "puzzle"
  /** 试点游戏关（首例 l16）：单词炮 / 打地鼠 / 接果子 / 找一找 */
  | "cannon"
  | "whack"
  | "catch"
  | "spot"
  | "result";

/**
 * 允许直达的 stage 一律以 activities 为准，**不要再手写一份 key 列表**：
 * 手写列表在新增玩法（memory / order）时会漏项，表现为"点一次没进去（路由已变、
 * boot 把它判成未知 stage 又回菜单），点第二次才进"——因为第二次 replace 同一 URL
 * 不再触发路由 watch。2026-10-22 拼句子首点不进就是踩的这个坑。
 */

export interface UseLessonFlowOptions {
  /** 当前课时（本地兜底 + 远端异步覆盖；Ref 兼容 computed 与可变引用） */
  lesson: Ref<Lesson | null>;
  activities: ComputedRef<QuestAct[]>;
  route: RouteLocationNormalizedLoadedGeneric;
  router: Router;
  progress: {
    setLastLesson: (id: string) => void;
    progress: Record<string, Record<string, unknown>>;
  };
  streak: {
    /** 今日目标是否达成（结算事件前后对比，判断「刚达成」） */
    todayDone: boolean;
  };
  isNarrow: ComputedRef<boolean>;
  quest: UseQuest;
}

export interface UseLessonFlow {
  stage: Ref<LessonStage>;
  lastStars: Ref<number>;
  /** 刚结算的玩法 key（结算页 stage 已是 result，不能就地读 stage） */
  lastActKey: Ref<string>;
  streakJustHit: Ref<boolean>;
  lessonProgress: ComputedRef<number>;
  nextLesson: ComputedRef<Lesson | null>;
  boot: () => void;
  open: (a: QuestAct) => void;
  showStars: (key: string) => number;
  back: () => void;
  toMenu: () => void;
  afterGame: (stars?: number) => void;
  afterSong: () => void;
  goNextLevel: () => void;
}

export function useLessonFlow(options: UseLessonFlowOptions): UseLessonFlow {
  const { lesson, activities, route, router, progress, streak, isNarrow, quest } = options;
  /** 吉祥物「乐乐鸟」：结算庆祝由它出场（气泡+动效），语音让给结算页报星 */
  const mascot = useMascot();

  const stage = ref<LessonStage>("menu");
  const lastStars = ref(0);
  /** 刚结算的玩法 key：结算页判断星级上限（song 封顶 1 星）/ 词组切换入口用 */
  const lastActKey = ref("");
  /** 今日目标刚达成（结算页显示连击横幅） */
  const streakJustHit = ref(false);
  /** 当前玩法会话开始时间戳（0 = 未开始），结算时累计进今日学情 */
  let actStart = 0;
  /** 当前玩法名（与 actStart 同步设置）。结算时 stage 可能已被改成 result，
   *  所以不能就地读 stage —— 那样埋点里的 activity 会全变成 "result"。 */
  let actKey = "";

  /* ---------- 每步退出率（step trace，见 services/stepTrace.ts） ----------
   * 只回答"点进玩法后有多少次没玩完就走"。三处打点：
   *   openStep  —— open()/boot() 真正切到某个玩法时（同局重入幂等，boot 会被
   *                路由 watch 重复调用，不幂等就会把进入次数记成两倍）；
   *   closeStep(true)  —— finishSession（已经走到结算）；
   *   closeStep(false) —— 从玩法离开到 menu/result、页面卸载、pagehide。 */
  let stepOpen = false;
  let stepLessonId = "";
  let stepActivity = "";
  /** menu / result 是"壳"，其余都算正在玩 */
  const isPlayable = (s: LessonStage) => s !== "menu" && s !== "result";

  function closeStep(done: boolean) {
    if (!stepOpen) return;
    stepOpen = false;
    if (done) traceStepDone(stepLessonId, stepActivity);
    else traceStepAbandon(stepLessonId, stepActivity);
  }

  function openStep(lessonId: string, activity: string) {
    // 同一局被重复调用（boot 的幂等重入）：不重记进入，也不误判上一次是退出
    if (stepOpen && stepLessonId === lessonId && stepActivity === activity) return;
    // 直接从一个玩法切到另一个（中途换玩法）：上一局算退出
    closeStep(false);
    stepOpen = true;
    stepLessonId = lessonId;
    stepActivity = activity;
    traceStepStart(lessonId, activity);
  }

  // 从玩法离开到壳（回菜单 / 返回 / 结算）→ 没结算的那次就是退出。
  // 结算路径会先 closeStep(true)，这里的 closeStep(false) 因 stepOpen=false 自动空转。
  watch(stage, (next, prev) => {
    if (prev === undefined || !isPlayable(prev)) return;
    if (isPlayable(next)) return; // 玩法之间互切由 openStep 负责，别在这里重复记
    closeStep(false);
  });

  // 关页面 / 关标签 / PWA 被划掉：iOS 上不一定有 beforeunload，pagehide 最可靠
  if (typeof window !== "undefined") {
    const onPageHide = () => closeStep(false);
    window.addEventListener("pagehide", onPageHide);
    onUnmounted(() => {
      window.removeEventListener("pagehide", onPageHide);
      closeStep(false);
    });
  }

  /* ---------- 引导（路由解析） ---------- */
  function boot() {
    if (lesson.value) progress.setLastLesson(lesson.value.id);
    // stage 来源：路由名（lesson-quiz → quiz）> params.stage > query.stage
    const nameStage = typeof route.name === "string" && route.name.startsWith("lesson-")
      ? route.name.slice("lesson-".length)
      : "";
    const ps = typeof route.params.stage === "string" ? route.params.stage : "";
    const s = nameStage || ps || (typeof route.query.stage === "string" ? route.query.stage : "");
    if (quest.questMode.value) {
      // 单关模式：地图点关卡直接开玩对应玩法（跳过菜单/关卡卡）
      // step 可能是复合键（learn:colors，词群入口化）：stage 存裸 act，
      // actKey 存完整复合键（结算写星/埋点都要带词群）
      const idx = quest.bootFromQuery();
      const a = quest.questSeq.value[idx];
      if (a) {
        stage.value = (a.game === "song" ? "song" : splitActKey(a.key).act) as LessonStage;
        actStart = Date.now();
        actKey = a.key;
        openStep(lesson.value?.id ?? "", a.key);
      } else {
        stage.value = "menu";
      }
    } else if (activities.value.some((a) => splitActKey(a.key).act === s)) {
      // 自由模式：URL 是裸玩法路径（/course/l4/learn）+ 可选 ?group=
      const a = activities.value.find((x) => splitActKey(x.key).act === s)!;
      stage.value = s as LessonStage;
      actStart = Date.now();
      actKey = a.key;
      openStep(lesson.value?.id ?? "", a.key);
    } else {
      // 无直达 stage（含 URL 从玩法回退到 /course/:id）：回菜单，
      // 并报出主题歌名（英文），给孩子"这一课唱什么"的预期
      stage.value = "menu";
      setTimeout(() => speak(lesson.value?.title || ""), 400);
    }
  }

  /** 进入玩法：同步 stage 并把 URL 更新为独立子路径（题目详情标记：课 id + 题型）。
   *  · 自由：#/course/l4/quiz[?group=colors]；闯关：#/course/l4/game/quest?step=learn:colors
   *  · 词群入口化后：a.key 是复合键（learn:colors），stage 存裸 act，
   *    完整键（含词群）记在 actKey，供结算写星/埋点使用。
   *  · replace 不堆历史（孩子误触返回键不至于层层回退） */
  function open(a: QuestAct) {
    hapticTap();
    const { act, group } = splitActKey(a.key);
    const key = (a.game === "song" ? "song" : act) as LessonStage;
    actStart = Date.now();
    actKey = a.key;
    stage.value = key;
    const lid = lesson.value?.id;
    if (!lid) return;
    openStep(lid, a.key);
    router.replace(
      quest.questMode.value
        ? `/course/${lid}/game/quest?step=${a.key}`
        : `/course/${lid}/${key === "quiz" ? "hear" : key}${group ? `?group=${group}` : ""}`
    );
  }

  /** 菜单卡片右上角的星星徽章：该玩法已获得的星数 */
  function showStars(key: string) {
    return (progress.progress[lesson.value?.id ?? ""]?.[key] as number) || 0;
  }

  /** 通过一关（闯关模式）：埋点。视觉反馈由调用方按场景决定（大画面 / 直接下一关） */
  function markLevelPass() {
    track("level_pass", {
      lesson_id: lesson.value?.id ?? "",
      level: quest.questLevel.value,
    });
  }

  /** 结算气泡统一出口（只出气泡，语音=结算页报星）：贴纸解锁的瞬间报贴纸，
   *  其余报常规话术——两者互斥，常规话术不许盖掉贴纸（2026-11-15 收集生长 v1） */
  function settleCheer(sticker: boolean, stars: number, questMode: boolean) {
    if (sticker) {
      mascot.say("集齐啦！新贴纸到手，去收藏册看看吧", { voice: false, ttl: 3200 });
    } else if (questMode) {
      mascot.resultCheer("关卡完成，太棒了");
    } else {
      mascot.resultCheer(stars >= 3 ? "太厉害了，满分三颗星" : "做得好，继续加油");
    }
  }

  /**
   * 单关完成：直接进关卡完成大画面（多邻国：一课一节，完成即点亮 + 开宝箱）。
   * 彩带口径与自由练习同一处：**满分才大彩带，其余小彩带**。
   * 曾经这里无条件 bigCelebrate —— 闯关模式每关都是满屏大彩带，
   * 满星和 1 星"看起来一样厉害"，庆祝也就不再是信息。
   */
  function finishQuestStep(stars: number) {
    quest.finish();
    markLevelPass();
    if (stars >= 3) bigCelebrate();
    else celebrate();
    stage.value = "result";
  }

  /** 进入下一关（单关完成画面按钮） */
  function goNextLevel() {
    if (!quest.nextLevel.value) return;
    hapticTap();
    router.push(`/course/${quest.nextLevel.value.lessonId}/game/quest?step=${quest.nextLevel.value.actKey}`);
  }

  /**
   * 取本次玩法会话时长并复位计时。
   * 星数、今日学情、连击、埋点统一经 `session_completed` 事件由投影器消费
   * （domain/projectors/：course 写星 / daily 累计时长 / streak 记新学关卡 /
   * telemetry 上报 activity_done）——流程编排只负责发这一个事实。
   */
  function finishSession(info: {
    lessonId: string;
    activity: string;
    stars: number;
    firstTime: boolean;
  }) {
    const durationSec = actStart ? (Date.now() - actStart) / 1000 : 0;
    actStart = 0;
    actKey = "";
    closeStep(true);
    emitSessionCompleted({ ...info, durationSec });
  }

  function afterGame(stars?: number) {
    // 兜底 1 星：玩法组件没报星数时（老调用/异常路径）至少点亮
    const s = stars || 1;
    lastStars.value = s;
    const lessonId = lesson.value?.id ?? "";
    // 写星用完整复合键（词群入口化后 learn:colors 才是进度的主键）；
    // stage 只存裸 act，这里不能再就地读它
    const actKeyFull = actKey || stage.value;
    lastActKey.value = actKeyFull;
    // 首次通关判定要在结算事件之前取（事件投影器会写入星数）
    const firstTime = !((progress.progress[lessonId]?.[actKeyFull] as number | undefined) ?? 0);
    // 今日目标「刚达成」= 结算事件前后 todayDone 从 false → true
    const wasGoalDone = streak.todayDone;
    // 收藏册贴纸（2026-11-15）：写星**前后**对比玩法关完成数，"差一枚变全齐"
    // 的那一瞬才算解锁（重玩已齐的课不重复报）。口径与 LessonLevelList 宝箱门/
    // 收藏册一致：只数玩法关，不含 chest
    let stickerJustUnlocked = false;
    if (lessonId && lesson.value) {
      const levels = lessonLevels(lesson.value).filter((l) => l.actKey !== "chest");
      const countDone = () => {
        const completed = (progress.progress[lessonId]?.completed as string[] | undefined) ?? [];
        return levels.filter((l) => completed.includes(l.actKey)).length;
      };
      const before = countDone();
      finishSession({ lessonId, activity: actKeyFull, stars: s, firstTime });
      stickerJustUnlocked = levels.length > 0 && before === levels.length - 1 && countDone() === levels.length;
    } else {
      finishSession({ lessonId, activity: actKeyFull, stars: s, firstTime });
    }
    streakJustHit.value = !wasGoalDone && streak.todayDone;
    if (quest.questMode.value) {
      finishQuestStep(s);
    } else {
      // 庆祝收敛：满分才双彩带大庆祝，其余用小彩带
      if (s >= 3) bigCelebrate();
      else celebrate();
      stage.value = "result";
    }
    settleCheer(stickerJustUnlocked, s, quest.questMode.value);
  }

  function afterSong() {
    stage.value = "result";
    lastStars.value = 1;
    lastActKey.value = "song";
    const wasGoalDone = streak.todayDone;
    // 童谣星数由 SongView 内部记（markSong 幂等）；事件投影 course 层同样幂等，
    // 这里统一走 session_completed 把今日学情/连击/埋点一起结算
    finishSession({
      lessonId: lesson.value?.id ?? "",
      activity: "song",
      stars: 1,
      firstTime: true,
    });
    streakJustHit.value = !wasGoalDone && streak.todayDone;
    if (quest.questMode.value) finishQuestStep(1);
    settleCheer(false, 1, quest.questMode.value);
  }

  const lessonProgress = computed(() => {
    const done = (progress.progress[lesson.value?.id ?? ""]?.completed as string[])?.length || 0;
    return Math.min(100, Math.round((done / activities.value.length) * 100));
  });

  /** 左上角 ←：玩法中先回本课卡片目录，目录里再点才回地图（两步退出，防止误触跳走）。
   *  2026-10-25 路由收口后课程详情是 /course/:id（?view=game|menu），
   *  旧的 /course/:id/menu、/course/:id/game 已删——继续推旧地址会被
   *  "未知路径兜底"送回课程首页（表现为：闯关中点返回竟然离开本课）。 */
  function back() {
    const lid = lesson.value?.id;
    if (!quest.questMode.value && stage.value !== "menu") {
      // 玩法中：回本课卡片目录
      stage.value = "menu";
      if (lid) router.replace({ name: "course-detail", params: { id: lid }, query: { view: "menu" } });
      return;
    }
    // 目录页再点返回：闯关模式回地图，卡片模式也回地图（地图是主入口）
    router.push({ name: "course-detail", params: { id: lid ?? "" }, query: { view: "game" } });
  }

  function toMenu() {
    stage.value = "menu";
    // 结算页"再选玩法"：URL 同步回卡片目录
    const lid = lesson.value?.id;
    if (lid && !quest.questMode.value)
      router.replace({ name: "course-detail", params: { id: lid }, query: { view: "menu" } });
  }

  /** 下一课（与课程列表同源：远端详情优先、本地兜底；最后一课为 null） */
  const nextLesson = computed<Lesson | null>(() => {
    const all = useContentStore().lessons;
    const i = all.findIndex((l) => l.id === lesson.value?.id);
    return i >= 0 ? all[i + 1] || null : null;
  });

  return {
    stage,
    lastStars,
    lastActKey,
    streakJustHit,
    lessonProgress,
    nextLesson,
    boot,
    open,
    showStars,
    back,
    toMenu,
    afterGame,
    afterSong,
    goNextLevel,
  };
}
