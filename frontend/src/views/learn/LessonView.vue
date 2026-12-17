<script setup lang="ts">
/**
 * 课时页（阶段 4：玩法舞台注册表化，加玩法不改模板）。
 *
 * 状态与逻辑已抽取：
 *  - useQuest   —— 闯关身份（模式/关卡序列/当前关/下一关）；
 *  - useLessonFlow —— 阶段机（菜单→玩法→结算）+ 结算/测量/引导；
 *  - STAGE_BINDINGS —— 玩法 stage → 组件/props 的注册表（见文件底部）。
 * 本组件只保留：课时解析、玩法清单（依赖 phrases）、composable 装配与模板。
 */
import { computed, onMounted, ref, watch, type Component } from "vue";
import LearnStage from "../../components/activities/LearnStage.vue";
import QuizView from "../../components/activities/QuizView.vue";
import PopView from "../../components/activities/PopView.vue";
import PuzzleView from "../../components/activities/PuzzleView.vue";
import CannonView from "../../components/activities/CannonView.vue";
import WhackView from "../../components/activities/WhackView.vue";
import CatchView from "../../components/activities/CatchView.vue";
import SpotView from "../../components/activities/SpotView.vue";
import MemoryView from "../../components/activities/MemoryView.vue";
import OrderView from "../../components/activities/OrderView.vue";
import MatchView from "../../components/activities/MatchView.vue";
import SongView from "../../components/activities/SongView.vue";
import SpeakView from "../../components/activities/SpeakView.vue";
import TalkView from "../../components/activities/TalkView.vue";
import SpinnerView from "../../components/activities/SpinnerView.vue";
import FeedbackLayer from "../../components/activities/FeedbackLayer.vue";
import HeaderBar from "../../components/layout/HeaderBar.vue";
import LessonResult from "../../components/lesson/LessonResult.vue";
import LessonMenu from "../../components/lesson/LessonMenu.vue";
import LessonThemeBanner from "../../components/lesson/LessonThemeBanner.vue";
import LessonProgressHeader from "../../components/lesson/LessonProgressHeader.vue";
import BaseDialog from "../../components/ui/BaseDialog.vue";
import { emojiCoverUrl } from "../../utils/emojiCover";
import { activityKeys, actDisplayName, getLesson as getLocalLesson, splitActKey, wordGroupsOf, type Lesson, type Word } from "../../data/lessons";
import { orderMenuKeys } from "../../utils/deviceRole";
import { isImmersiveStage } from "../../utils/gameShell";
import { useDeviceRole } from "../../composables/useDeviceRole";
import { useAdventure } from "../../composables/useAdventure";
import { finaleCue } from "../../utils/actionCue";
import { adventureStepMeta } from "../../utils/adventurePack";
import { useContentStore } from "../../stores/content";
import { speak, speakZh } from "../../services/speech";
import { sfxWhoosh } from "../../services/effects";
import { useProgressStore } from "../../stores/progress";
import { useStreakStore } from "../../stores/streak";
import { track } from "../../services/telemetry";
import { useRoute, useRouter } from "vue-router";
import { useViewport } from "../../composables/useViewport";
import { useQuest, type QuestAct } from "../../composables/useQuest";
import { useGameFeedback } from "../../composables/useGameFeedback";
import { useLessonFlow, type LessonStage } from "../../composables/useLessonFlow";
import { Apple, BookOpen, Hammer, Headphones, Layers, Link2, MessageCircle, Mic, Music, PenLine, RotateCw, Search, Sparkles, Puzzle, Target } from "@lucide/vue";
import BaseButton from "../../components/ui/BaseButton.vue";

const progress = useProgressStore();
const streak = useStreakStore();
const content = useContentStore();
const route = useRoute();
const router = useRouter();
const { isNarrow } = useViewport();
const { role: deviceRole } = useDeviceRole();

const lessonId = computed(() => (typeof route.params.id === "string" ? route.params.id : ""));
/**
 * 当前课时（#/course/l4 深链可直达）。
 * 数据源：本地静态同步渲染（秒开兜底），挂载后由后端内容 API 异步覆盖
 * —— 加课不发版后，远端详情（歌词时间轴/词表）为准，离线/后端挂时本地兜底。
 */
const lesson = ref<Lesson | null>(getLocalLesson(lessonId.value));
watch(
  lessonId,
  async (id) => {
    lesson.value = getLocalLesson(id) ?? null;
    // 埋点（ADR-004）：进入某课。带 lesson_id —— 没有它就无法回答
    // "哪一课没人去"这个问题（北极星之外的次关键指标：课程吸引力）。
    if (id) track("lesson_enter", { lesson_id: id });
    const l = await content.getLesson(id);
    // 快速换课时，别让先回来的旧请求覆盖新课（否则 URL 已切到 l5，
    // 页面还按 l4 的远端详情渲染 → 孩子在 l5 路由下操作 l4 内容）。
    if (l && lessonId.value === id) lesson.value = l;
  },
  { immediate: true },
);

/**
 * 玩法元数据（图标/色调/文案）。**顺序不在这里定义**：
 * 关卡/菜单顺序的唯一来源是 data/lessons 的 `activityKeys`（song 打头，
 * 配了 phrases 才有 talk），这里只负责把 key 映射成菜单项。
 * 曾经本文件手写一份顺序、pathLevels 又用 activityKeys 排另一份，
 * 于是地图「从这里开始」指到的玩法与菜单第一项对不上。
 *
 * `tone` 只能取 tokens.css 卡片色调板里的 6 个 hue 之一 —— 加新玩法时从
 * 「还没被占用的 hue」里挑，别再往同一个 hue 上叠（之前"学单词"和"跟我读"
 * 都用橙色，孩子一眼分不清是同一类还是两个东西）。
 */
const ACT_META: Record<string, Omit<QuestAct, "key">> = {
  song: { name: "唱童谣", icon: Music, tone: "green", game: "song", desc: "听歌看视频" },
  learn: { name: "学单词", icon: BookOpen, tone: "orange", game: "learn", desc: "看图听发音" },
  quiz: { name: "听音选图", icon: Headphones, tone: "blue", game: "quiz", desc: "听声音找图片" },
  memory: { name: "翻牌记忆", icon: Layers, tone: "blue", game: "memory", desc: "翻牌配对图和词" },
  match: { name: "连一连", icon: Link2, tone: "purple", game: "match", desc: "图片连线单词" },
  speak: { name: "跟我读", icon: Mic, tone: "pink", game: "speak", desc: "按住麦克风读单词" },
  order: { name: "拼句子", icon: PenLine, tone: "teal", game: "order", desc: "把单词拼成句子" },
  talk: { name: "亲子对话", icon: MessageCircle, tone: "teal", game: "talk", desc: "和爸爸妈妈练口语" },
  // 转盘：六色已被八种玩法占满，复用 learn 的 orange（同为看图点读复习类，暖色同族）
  spinner: { name: "转盘", icon: RotateCw, tone: "orange", game: "spinner", desc: "转一转读出指到的单词" },
  // 游戏关（2026-12-09）：六色早被原有玩法占满，位置按"同族"复用 ——
  // pop 与听音选图同族（听音四选一，只是反馈换成了戳破），用 blue；
  // puzzle 拼的是这一课歌谣的封面，与唱童谣同族，用 green。
  pop: { name: "戳泡泡", icon: Sparkles, tone: "blue", game: "pop", desc: "听声音戳破对的泡泡" },
  puzzle: { name: "拼一拼", icon: Puzzle, tone: "green", game: "puzzle", desc: "把这一课的歌谣封面拼回来" },
  // 试点游戏关（首例 l16）：沿用"同族复用 hue" ——
  // 单词炮与听音选图同族（听音四选一）用 blue；打地鼠同族 blue；
  // 接果子偏热闹用 orange；找一找偏静用 purple。
  cannon: { name: "单词炮", icon: Target, tone: "blue", game: "cannon", desc: "听声音打中对的气球" },
  whack: { name: "打地鼠", icon: Hammer, tone: "blue", game: "whack", desc: "听声音拍中冒出来的动物" },
  catch: { name: "接果子", icon: Apple, tone: "orange", game: "catch", desc: "听声音接住落下来的小伙伴" },
  spot: { name: "找一找", icon: Search, tone: "purple", game: "spot", desc: "在运动场里找出听到的词" },
};
const activities = computed<QuestAct[]>(() => {
  const l = lesson.value;
  if (!l) return [];
  return activityKeys(l).map((key) => {
    // 词群入口化（2026-10-25）：key 可能是复合键（learn:colors）。
    // 图标/色调按裸玩法查 ACT_META；显示名用 actDisplayName（学单词·颜色）。
    const act = splitActKey(key).act;
    const meta = ACT_META[act];
    // 故意 fail loud：activityKeys 加了新玩法却没补元数据时，宁可开发期报错，
    // 也不要让菜单/关卡静默少一项（本仓库踩过太多次"静默失效"）。
    if (!meta) throw new Error(`玩法「${key}」缺少菜单元数据（LessonView.ACT_META）`);
    return { ...meta, key, name: actDisplayName(key, l) };
  });
});

/** 闯关身份（模式/关卡序列/当前关/下一关） */
const quest = useQuest({ lesson, activities, route });
/** 流程编排（stage 机 + 结算 + 菜单测量 + 引导） */
const flow = useLessonFlow({
  lesson,
  activities,
  route,
  router,
  progress,
  streak,
  isNarrow,
  quest
});

// 首次进入：解析深链（?stage= / ?mode=quest&step=）
onMounted(flow.boot);
// 同一路由组件变参（换课 / 题型子路由 / 下一关 ?step= / 回退无 stage）不重挂载 → watch 重置
// boot() 幂等：有 stage 直达玩法、无 stage 回菜单并朗读标题
watch(
  () => [route.params.id, route.name, route.path, route.query.step],
  () => flow.boot()
);

// 模板需要解包后的 refs（composable 返回的 ref 在模板自动解包，这里直出）
const {
  stage,
  lastStars,
  lastActKey,
  streakJustHit,
  lessonProgress,
  nextLesson,
  open,
  showStars,
  back,
  toMenu,
  afterGame,
  afterSong,
  goNextLevel
} = flow;

/** 答题反馈层（所有玩法共用：答对/答错画面 + 全局解释见 useGameFeedback） */
const feedback = useGameFeedback();
/** 换关：清掉上一关的连对/夸奖（不跨关继承），进新玩法给一记轻柔转场声 */
watch(stage, (s, prev) => {
  feedback.reset();
  if (prev !== undefined && s !== "menu" && s !== "result") sfxWhoosh();
});

/** 菜单数据：玩法 + 已获星徽章（星数来自进度，注入后交给 LessonMenu 纯渲染） */
const menuActs = computed(() => {
  const withStars = activities.value.map((a) => ({ ...a, stars: showStars(a.key) }));
  const order = orderMenuKeys(
    withStars.map((a) => a.key),
    deviceRole.value
  );
  return order.map((key) => withStars.find((a) => a.key === key)!);
});

/** 点击玩法卡片：读中文玩法名 + 进入玩法 */
function openSound(a: (typeof activities.value)[number]) {
  speakZh(a.name);
  open(a);
}

/** 菜单：学童谣（song 不拆入口，保留特例） */
function openSong() {
  const song = activities.value.find((a) => a.key === "song");
  if (song) { speakZh("唱童谣"); open(song); }
}
/** 词群入口化后菜单不再有裸「学单词」卡片（learn:colors / learn:animals 走 open-activity），
 *  openLearn 已删除。 */

/** 点击顶栏课程名：朗读英文标题 */
function sayTitle() {
  if (lesson.value) speak(lesson.value.title, { ttsOnly: true });
}
/** 卡片目录 → 闯关地图（孩子主入口） */
function openGame() {
  speakZh("闯关地图");
  void router.push({ name: "course-detail", params: { id: lessonId.value }, query: { view: "game" } });
}
const { questMode, questDone, questLevel, currentActName, nextLevel } = quest;

/* ---------- 结算页衔接（阶段 2026-10-24 走查收口） ---------- */
/** 本课全部玩法都已通关（星数 > 0）——"全部完成→下一课"接力的前提 */
const lessonComplete = computed(
  () => !!lesson.value && activities.value.every((a) => showStars(a.key) > 0)
);
/** 闯关结算：本课玩法全部通关且宝箱未领 → 结算页给"开宝箱"出口。
 *  曾经最后一关 nextLevel 为 null 时结算页没有任何按钮，宝箱刚解锁孩子却不知道。 */
const chestReady = computed(() => {
  if (!questMode.value || !questDone.value || !lessonComplete.value) return false;
  const l = lesson.value;
  if (!l) return false;
  return !((progress.progress[l.id]?.completed as string[]) || []).includes("chest");
});
/** 闯关结算页领宝箱：标记该课宝箱已领取（与地图宝箱关同一口径） */
function claimChest() {
  if (lessonId.value) progress.markChest(lessonId.value);
}

/**
 * 广度宝箱（2026-12-17）：本课**每个玩法都达到"算通关"的星数**才解锁。
 * 口径直接复用 progress.isCompleted（song/talk ≥1、其余玩法 ≥2）——
 * 与"课程是否算学会"同一处判定，不另立一套阈值，避免两处阈值漂移。
 * 与主宝箱并存：主箱 = 每个玩法都玩过（≥1★），广度箱 = 每个都练到位。
 */
const breadthReady = computed(() => {
  if (!questMode.value || !questDone.value) return false;
  const l = lesson.value;
  if (!l || progress.hasBreadthChest(l.id)) return false;
  return progress.isCompleted(l.id, activities.value.map((a) => a.key));
});
function claimBreadthChest() {
  if (lessonId.value) progress.markBreadthChest(lessonId.value);
}

/** 短冒险：编排在 adventurePack / useAdventure，本页只接线 */
const inAdventure = computed(() => String(route.query.adventure || "") === "1");
const adventureAct = computed(() =>
  stage.value === "result" ? splitActKey(lastActKey.value).act : stage.value
);
const {
  cast: adventureCastWords,
  words: adventureWords,
  next: adventureNext,
  progress: adventureProgress,
  resetCast: resetAdventureCast,
} = useAdventure({
  enabled: () => inAdventure.value,
  lesson: () => lesson.value,
  currentAct: () => adventureAct.value,
  onResult: () => stage.value === "result",
});
const finaleLine = computed(() => finaleCue(lesson.value?.phrases));
const adventureStepLabel = computed(
  () => adventureStepMeta(adventureAct.value)?.name ?? null
);

function goAdventureNext() {
  const next = adventureNext.value;
  if (!next || !lessonId.value) return;
  void router.push({ path: `/course/${lessonId.value}/${next.actKey}`, query: { adventure: "1" } });
}
function replayAdventure() {
  if (!lessonId.value) return;
  resetAdventureCast();
  void router.push({ path: `/course/${lessonId.value}/puzzle`, query: { adventure: "1" } });
}
/** 沉浸名单见 utils/gameShell；本页只决定是否藏 HeaderBar */
const immersivePlay = ref(false);
/** 玩法页（答题中）：顶部按钮用"关闭"（✕）而非返回箭头（多邻国式）。
 *  除 menu/result 外都是玩法页——别再手写玩法 key 列表（新增 memory/order 时漏项，
 *  会把它们误当菜单页：顶栏没有进度、左上角还是返回箭头）。 */
const isPlay = computed(() => stage.value !== "menu" && stage.value !== "result");
/** 玩法中点左上角"关闭"：先弹孩子化确认再退出——孩子手指小、左上角常被误触，
 *  直接退出会把答了一半的题全丢掉（2026-11-12 全面走查 P1 #1）。结算/菜单页不拦。 */
const showLeaveConfirm = ref(false);
function onBack() {
  if (isPlay.value) {
    showLeaveConfirm.value = true;
    // 孩子大多不识字：弹窗一出现就把提示读出来（speakZh 自带音效开关与音乐门）
    void speakZh("还没玩完哦，真的要离开吗？");
    return;
  }
  back();
}
watch(
  [isPlay, stage],
  ([play, s]) => {
    immersivePlay.value = play && isImmersiveStage(s);
  },
  { immediate: true }
);
/** 游戏关回家：走与顶栏"关闭"同一条确认流程（孩子误触不至于丢掉半局） */
function onGameHome() {
  onBack();
}
/** 玩法进度（0-100），由 Learn/Quiz/Match/Speak 上报到顶栏进度条（多邻国式） */
const playPct = ref(0);
/** 本局总量（题数/页数/对数/词数/轮数）与已完成量 → 顶栏显示 x/y，孩子知道一共要做多少 */
const playTotal = ref(0);
/** 顶栏中列的弱化玩法名（无步数玩法用，如唱童谣）：取路由 meta.title（学单词/唱童谣…）。
 *  ⚠️ 这里**不再列举 stage 名单**判断"有没有步数"——真源是各玩法发不发 total，
 *  判断归 LessonProgressHeader 自己（MIN_DOTS）。页面列名单一加玩法就漏一项，
 *  而且和本文件"加玩法 = 注册表加一行，模板不动"的契约相冲突。 */
const stageLabel = computed(() => (route.meta.title as string) ?? "");

/* ---------- 词群（l11 颜色 / 动物） ----------
 * 词群入口化（2026-10-25）：配 wordGroups 的课，词驱动玩法在菜单/地图展开成
 * 独立入口（学单词·颜色 / 学单词·动物），入口即锁群——玩法内不再有切换器，
 * URL 带群（?group= 或闯关 step=learn:colors）。
 * 2026-10-26：talk（亲子对话）也升级为独立入口（亲子对话·颜色 / 亲子对话·动物）。
 * 仅剩 song 保留页内切换：两首歌按词群分轨（页内切轨按钮 + 右上角切换器）。
 * 连一连（颜色×动物交叉配对）、拼句子（全课混合句子）与词群无关。 */
const ENTRY_GROUPED = new Set(["learn", "quiz", "memory", "speak", "talk"]);
const INNER_GROUPED = new Set(["song"]);
/** 分组后的词表（[{key,name,words}]）；无 wordGroups 的课是空数组 */
const wordGroups = computed(() => (lesson.value ? wordGroupsOf(lesson.value) : []));
/** 当前选中的词群 key（空串 = 该课没有分组） */
const activeGroup = ref("");
const groupTabs = computed(() => wordGroups.value.map((g) => ({ value: g.key, label: g.name })));
/** 玩法内保留切换器：只剩 song（两首歌按词群分轨；其余玩法已入口化拆分） */
const showGroupSwitch = computed(
  () => wordGroups.value.length > 1 && INNER_GROUPED.has(stage.value)
);
/** URL 指定的词群：自由模式 ?group=；闯关模式 step 复合键（learn:colors） */
const urlGroup = computed(() => {
  if (questMode.value) {
    const step = route.query.step;
    if (typeof step === "string") return splitActKey(step).group ?? "";
    return "";
  }
  return typeof route.query.group === "string" ? route.query.group : "";
});
/** 当前玩法该用哪些词：
 *  - 无分组课（大多数）：永远全部词；
 *  - 分组课：已入口化的词驱动玩法（learn/quiz/memory/speak/talk）与
 *    保留页内切换的 song 用当前组（talk 拆入口后由 URL 锁群，同 learn）；
 *  - match（连一连，颜色×动物交叉配对）、order（拼句子，全课句子）与词群无关 → 全部词。 */
const playWords = computed(() => {
  if (wordGroups.value.length === 0) return lesson.value?.words ?? [];
  if (ENTRY_GROUPED.has(stage.value) || INNER_GROUPED.has(stage.value)) {
    return wordGroups.value.find((g) => g.key === activeGroup.value)?.words ?? [];
  }
  return lesson.value?.words ?? [];
});
// 换课/远端详情回来导致分组变化时，把选中项挪到第一个有效组
watch(
  wordGroups,
  (groups) => {
    if (!groups.some((g) => g.key === activeGroup.value)) {
      activeGroup.value = groups[0]?.key ?? "";
    }
  },
  { immediate: true }
);
// 切组 = 换一套词，顶部单局进度清零（子玩法会重新上报）
watch(activeGroup, () => {
  playPct.value = 0;
  playTotal.value = 0;
});

/** 进玩法时选词群：
 *  - learn/quiz/memory/speak/talk：入口已锁群（URL 带群），URL 没有才默认第一组；
 *  - song：跟**第一轨**的词群（l11 第一轨是 Brown Bear 动物歌，课程主打歌
 *    不该藏在切换后面）。song 页内手动切换直接改 activeGroup，不经过本 watch
 *    （stage 没变）。 */
watch(stage, (s) => {
  // 换玩法 = 新开一局：先清掉上一关残留的进度/总量；新玩法挂载后立即重新上报。
  // （song 等不发 total 的玩法若沿用旧值，顶部会错误摆出上一关的圆点）
  playPct.value = 0;
  playTotal.value = 0;
  const firstTrack = lesson.value?.song.group;
  if (s === "song" && firstTrack && wordGroups.value.some((g) => g.key === firstTrack)) {
    activeGroup.value = firstTrack;
    return;
  }
  if (ENTRY_GROUPED.has(s)) {
    activeGroup.value = urlGroup.value || (wordGroups.value[0]?.key ?? "");
  }
});

/* ---------- 玩法舞台：stage → 组件注册表 ----------
 * 契约：玩法统一 emit done / progress / total（结算 + 顶栏进度），
 * song 额外 emit song-done / back；多出的监听挂在不 emit 它的组件上无害。
 * 加第 9 个玩法 = 三步，模板永远不用动：
 *   ① useLessonFlow 的 LessonStage 联合类型加 key；② 建组件；③ 这里注册一行。
 * Record<PlayStage, ...> 的穷举检查保证漏注册在编译期就红，而不是菜单里静默少一项。
 * （此前每加一个玩法模板就多一层 v-else-if，memory/order 时已叠到 7 层。） */
type PlayStage = Exclude<LessonStage, "menu" | "result">;
/** 词表驱动玩法：切词群 = 换一套牌，须随 activeGroup 重挂载；
 *  order 由课时数据（句子）驱动，词群对它无意义，不重挂。 */
const GROUP_REMOUNT: ReadonlySet<string> = new Set([
  "learn",
  "memory",
  "quiz",
  "match",
  "speak",
  "song",
  "talk",
  "pop",
  "puzzle",
  "cannon",
  "whack",
  "catch",
  "spot"
]);
const STAGE_BINDINGS: Record<
  PlayStage,
  { component: Component; props: (c: { words: Word[]; lesson: Lesson; group: string }) => Record<string, unknown> }
> = {
  learn: { component: LearnStage, props: (c) => ({ words: c.words, dialog: c.lesson.stageStyle === "dialog", phrases: c.lesson.phrases }) },
  memory: { component: MemoryView, props: (c) => ({ words: c.words }) },
  quiz: { component: QuizView, props: (c) => ({ words: c.words }) },
  match: { component: MatchView, props: (c) => ({ words: c.words, colorPairs: c.lesson.colorPairs }) },
  speak: { component: SpeakView, props: (c) => ({ words: c.words }) },
  order: { component: OrderView, props: (c) => ({ lesson: c.lesson }) },
  song: {
    component: SongView,
    props: (c) => {
      const media = String(route.query.media || "");
      const prefer =
        media === "audio" || media === "video" || media === "stage"
          ? media
          : deviceRole.value === "listen"
            ? "audio"
            : deviceRole.value === "watch"
              ? "video"
              : undefined;
      return { lesson: c.lesson, group: c.group, prefer };
    },
  },
  talk: { component: TalkView, props: (c) => ({ lesson: c.lesson, words: c.words }) },
  spinner: { component: SpinnerView, props: (c) => ({ words: inAdventure.value ? adventureWords.value : c.words, phrases: c.lesson.phrases }) },
  // 游戏关（2026-12-09）：新动作玩法。pop 用词表（听音戳泡泡）；
  // puzzle 需要课时（封面切块）+ 词表（六块各对应一个词）。
  pop: { component: PopView, props: (c) => ({ words: c.words }) },
  puzzle: { component: PuzzleView, props: (c) => ({ lesson: c.lesson, words: inAdventure.value ? adventureWords.value : c.words }) },
  // 试点游戏关：都只吃词表（听音打/拍/接/找），不碰课时结构。
  cannon: { component: CannonView, props: (c) => ({ words: inAdventure.value ? adventureWords.value : c.words, phrases: c.lesson.phrases }) },
  whack: { component: WhackView, props: (c) => ({ words: inAdventure.value ? adventureWords.value : c.words, phrases: c.lesson.phrases }) },
  catch: { component: CatchView, props: (c) => ({ words: c.words, phrases: c.lesson.phrases }) },
  spot: { component: SpotView, props: (c) => ({ words: c.words, phrases: c.lesson.phrases }) },
};
/** 当前玩法的渲染描述（menu/result 阶段为 null，模板据此落到菜单/结算分支） */
const playStage = computed(() => {
  const s = stage.value;
  if (s === "menu" || s === "result" || !lesson.value) return null;
  const binding = STAGE_BINDINGS[s];
  return {
    component: binding.component,
    props: binding.props({ words: playWords.value, lesson: lesson.value, group: activeGroup.value }),
    key: GROUP_REMOUNT.has(s) ? `${s}:${activeGroup.value}` : s,
  };
});
</script>


<template>
  <div v-if="lesson" class="lesson view" :class="{ 'lesson--game': immersivePlay }">
    <p v-if="immersivePlay && adventureProgress && !adventureProgress.done" class="adv-live">
      冒险 {{ adventureProgress.index }}/{{ adventureProgress.total }}
      <template v-if="adventureStepLabel"> · {{ adventureStepLabel }}</template>
    </p>
    <!-- 玩法局不挂星/贝壳/火焰徽章（2026-11 口径：数据看「我的」页，局内顶栏只留本局进度，
         避免抢注意力；菜单 menu 与结算 result 仍保留徽章做奖励反馈） -->
    <HeaderBar
      v-if="!immersivePlay"
      show-back
      :close="isPlay"
      :show-badges="!isPlay"
      :back-label="questMode ? '返回闯关地图' : stage === 'menu' ? '返回地图' : '返回本课菜单'"
      @back="onBack"
    >
      <template #title>
        <!-- 本局进度：有步数 → 圆点；无步数玩法（唱童谣等）→ 弱化玩法名。
             两者都是 LessonProgressHeader 内部一条规则（MIN_DOTS）的输出，
             页面只负责把名字递进去，不判断"哪个玩法没步数"。
             课程完成度由地图/卡片目录表达，不在局内顶栏重复 -->
        <LessonProgressHeader
          v-if="isPlay"
          :play-pct="playPct"
          :play-total="playTotal"
          :label="stageLabel"
        />
        <BaseButton variant="plain"
          v-else
          class="hdr-title-tap"
          role="button"
          tabindex="0"
          aria-label="朗读课程名"
          @click="sayTitle"
          @keydown.enter.prevent="sayTitle"
        >
          <!-- 顶栏只显示英文课名（主标题层级由外层 .hdr-title 提供）；点按朗读英文标题。
               中文译名不再出现在顶栏；答题进行中中列是进度点/弱化玩法名，不渲染本课名块 -->
          <span class="hdr-title-main">
            <!-- 课程小封面：自托管图优先（跨端一致），资产集外回退 emoji 文本 -->
            <img
              v-if="emojiCoverUrl(lesson.emoji)"
              class="hdr-emoji-img"
              :src="emojiCoverUrl(lesson.emoji)!"
              alt=""
            />
            <template v-else>{{ lesson.emoji }}</template>
            {{ lesson.title || "课程" }}
          </span>
        </BaseButton>
      </template>
      <!-- 卡片目录模式：右上角切到闯关地图（孩子主入口） -->
      <template v-if="stage === 'menu' && !questMode" #right>
        <BaseButton variant="plain" class="mode-fab" aria-label="闯关地图" title="闯关地图" @click="openGame">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h6a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8h6"/></svg>
        </BaseButton>
      </template>
      <!-- 页内词群切换（仅 song 保留：两首歌按词群分轨；其余玩法已入口化拆分，
           learn/quiz/memory/speak/talk 由 URL 锁群，不再显示切换器） -->
      <template v-if="showGroupSwitch" #right>
        <div class="group-switch">
          <BaseButton variant="plain"
            v-for="g in groupTabs"
            :key="g.value"
            class="group-switch__btn"
            :class="{ on: activeGroup === g.value }"
            @click="activeGroup = g.value"
          >{{ g.label }}</BaseButton>
        </div>
      </template>

    <LessonThemeBanner v-if="lesson && !isPlay" :lesson="lesson" />
    </HeaderBar>

    <!-- 沉浸童谣：顶栏藏了，词群切歌条浮在场景上（软胶键） -->
    <div v-if="immersivePlay && showGroupSwitch" class="group-switch group-switch--float" role="tablist" aria-label="切歌">
      <BaseButton variant="plain"
        v-for="g in groupTabs"
        :key="g.value"
        type="button"
        class="group-switch__btn"
        :class="{ on: activeGroup === g.value }"
        data-haptic
        @click="activeGroup = g.value"
      >{{ g.label }}</BaseButton>
    </div>

    <!-- 课时菜单：玩法瓷片（家长陪练视角；闯关地图是默认落地页，这里不再放闯关入口） -->
    <LessonMenu
      v-if="stage === 'menu' && !questMode"
      :activities="menuActs"
      :progress="lessonProgress"
      @open-song="openSong"
      @open-activity="openSound"
    />

    <!-- 玩法舞台：stage → 组件统一分发（STAGE_BINDINGS 注册，加玩法不改模板） -->
    <component
      v-else-if="playStage"
      :is="playStage.component"
      v-bind="playStage.props"
      :key="playStage.key"
      @done="afterGame"
      @progress="playPct = $event"
      @total="playTotal = $event"
      @song-done="afterSong"
      @home="onGameHome"
      @back="toMenu"
    />

    <!-- 结算（闯关/自由统一组件） -->
    <LessonResult
      v-else-if="stage === 'result'"
      :mode="questMode && questDone ? 'quest' : 'free'"
      :stars="lastStars"
      :streak-just-hit="streakJustHit"
      :streak-days="streak.streak"
      :quest-level="questLevel"
      :act-name="currentActName"
      :next-level="questMode && questDone ? (nextLevel || null) : null"
      :next-lesson="nextLesson || null"
      :chest-ready="chestReady"
      :breadth-ready="breadthReady"
      :lesson-complete="lessonComplete"
      :max-stars="lastActKey === 'song' ? 1 : 3"
      :adventure-next="!questMode ? adventureNext : null"
      :adventure-progress="!questMode ? adventureProgress : null"
      :adventure-cast="adventureProgress?.done ? adventureCastWords : []"
      :finale-line="adventureProgress?.done ? finaleLine : null"
      @go-next-level="goNextLevel"
      @to-menu="toMenu"
      @go-next-lesson="router.push('/course/' + (nextLesson?.id ?? ''))"
      @open-chest="claimChest"
      @open-breadth-chest="claimBreadthChest"
      @go-adventure-next="goAdventureNext"
      @replay-adventure="replayAdventure"
    />

    <!-- 答题反馈层：所有玩法共用（pointer-events:none，不挡触控；对话/确认弹窗在其上） -->
    <FeedbackLayer v-if="isPlay" />

    <!-- 玩法中退出确认：孩子误触左上角的高频兜底 -->
    <BaseDialog v-if="showLeaveConfirm" aria-label="确认离开" @close="showLeaveConfirm = false">
      <template #default="{ close }">
        <p class="leave-title">还没玩完哦</p>
        <p class="leave-sub">真的要离开吗？答过的题会不见的</p>
        <div class="leave-actions">
          <BaseButton variant="plain" class="leave-stay" data-haptic @click="speakZh('继续玩'); close()">继续玩</BaseButton>
          <BaseButton variant="plain" class="leave-go" data-haptic @click="speakZh('离开'); showLeaveConfirm = false; back()">离开</BaseButton>
        </div>
      </template>
    </BaseDialog>

  </div>
</template>

<style scoped>
/* ---------- 沉浸式游戏关 ----------
 * 整屏交给场景：去掉页面左右留白，游戏自己占满 100dvh（草地纹理一直铺到屏幕四边），
 * 顶栏让位给场景内 HUD，孩子看到的是"一整个世界"，而不是"一张卡片嵌在网页里"。 */
.lesson--game {
  /* fixed 而不是 height:100%：#app 在桌面上限宽 1180px，游戏世界要铺到屏幕四边，
     只有脱离文档流才能越过外壳的宽度上限（弹窗 z-index 更高，不受影响） */
  position: fixed;
  inset: 0;
  z-index: 1;
  padding: 0;
  gap: 0;
  overflow: hidden;
}
.adv-live {
  position: absolute;
  /* 不盖住顶栏正中的进度种子：种子是孩子看「做到哪了」的地方 */
  top: calc(env(safe-area-inset-top) + 60px);
  right: max(12px, env(safe-area-inset-right));
  z-index: 6;
  margin: 0;
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--tip-face);
  color: var(--adv-ink);
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  box-shadow: 0 3px 0 var(--tip-edge);
  pointer-events: none;
}

/* ---------- 每课主题条 ----------
 * 为什么不做"整页背景装饰"：课时目录是一屏铺满的卡片列表，卡片不透明、几乎盖满，
 * 四角的大号淡 emoji 实测只剩一条边能透出来（走查截图确认），等于白做。
 * 改由顶栏下方一条 52px 的彩色主题条承担"这是哪个世界"：颜色直接复用本课 tone
 * （已有 6 色），右侧贴 3 个场景装饰并裁切在条内，孩子一眼能区分。
 * 只在卡片目录出现；玩法局顶栏保持干净（局内只留本局进度）。 */
/* 退出确认弹窗内容（BaseDialog 卡内） */
.leave-title {
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
  color: var(--ink);
  text-align: center;
}
.leave-sub {
  margin-top: var(--gap-s);
  font-size: var(--fs-body);
  color: var(--ink-soft);
  text-align: center;
}
.leave-actions {
  margin-top: var(--gap-l);
  display: flex;
  gap: var(--gap-m);
  justify-content: center;
}
.leave-actions button {
  flex: 1;
  max-width: 220px;
  padding: 14px 20px;
  border: none;
  border-radius: var(--radius-pill);
  font-size: var(--fs-btn);
  font-weight: var(--fw-strong);
  cursor: pointer;
  transition: transform 0.1s, box-shadow 0.1s;
}
.leave-stay {
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow: 0 var(--press) 0 var(--brand-dark), var(--sk-shadow);
}
.leave-stay:active {
  transform: translateY(calc(var(--press) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--brand-dark);
}
.leave-go {
  background: var(--sk-gloss), var(--btn-plain-bg);
  color: var(--ink-soft);
  box-shadow: 0 var(--press) 0 var(--btn-plain-deep), var(--sk-shadow);
}
.leave-go:active {
  transform: translateY(calc(var(--press) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--btn-plain-deep);
}

.group-switch {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: var(--brand-soft);
}
.group-switch__btn {
  border: none;
  background: transparent;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-faint);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s;
}
.group-switch__btn.on {
  background: var(--brand);
  color: var(--on-tone);
}

.group-switch--float {
  position: absolute;
  z-index: calc(var(--z-bar) + 2);
  top: max(10px, env(safe-area-inset-top));
  right: max(10px, env(safe-area-inset-right));
  display: flex;
  gap: 8px;
  padding: 6px;
  border-radius: 18px;
  background: var(--sk-gloss), var(--adv-panel);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--adv-panel-edge), var(--sk-shadow);
}
.group-switch--float .group-switch__btn {
  min-height: 44px;
  padding: 8px 14px;
  border: none;
  border-radius: 14px;
  background: var(--sk-gloss), var(--game-hud-face);
  color: var(--game-hud-ink);
  box-shadow: 0 2px 0 var(--game-hud-edge);
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
}
.group-switch--float .group-switch__btn.on {
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow: 0 2px 0 var(--brand-dark);
}
.group-switch--float .group-switch__btn:active {
  transform: translateY(1px);
}


.hdr-title-tap {
  cursor: pointer;
  border-radius: var(--radius-s);
  padding: var(--gap-xs) var(--gap-s);
  margin: calc(var(--gap-xs) * -1) calc(var(--gap-s) * -1);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  line-height: 1.15;
}
.hdr-title-tap:active {
  background: var(--btn-plain-bg);
}
/* 课名单行：字号/字重/颜色继承外层 .hdr-title 的主标题规格（单一真源，不在内层重复声明）；
   这里只锁定单行，超长交给外层 nowrap + ellipsis 安全截断，绝不挤压右侧徽章簇 */
/* 顶栏行内课程小封面：跟字号缩放（原创自托管封面图，跨端一致） */
.hdr-emoji-img {
  width: 1.2em;
  height: 1.2em;
  object-fit: contain;
  vertical-align: -0.18em;
}
.hdr-title-main {
  white-space: nowrap;
}
.mode-fab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--ink-soft);
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.mode-fab:hover, .mode-fab:active {
  background: color-mix(in srgb, var(--ink-soft) 12%, transparent);
  color: var(--brand);
}
</style>
