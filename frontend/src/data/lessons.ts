/**
 * ===== 课时数据（每节课 = 一首童谣 + 若干单词）=====
 *
 * 资源约定（每课的资源来源分两类）：
 *
 * 【你自己提供的课】l4、l5：
 *   public/lessons/<课时id>/song.mp3     童谣音频（你提供的）
 *   public/lessons/<课时id>/song.mp4     童谣视频（你提供的，音乐页默认先播它）
 *   public/lessons/<课时id>/words/*.webp 单词图片（optimize-word-art.py 从 PNG 去白底转出）
 *   public/lessons/<课时id>/audio/*.mp3  单词发音（可选，没有则浏览器 TTS 朗读）
 *   脚本不会覆盖这些文件；歌词高亮因为没有逐行时间轴，按比例映射。
 *
 * 【自研合成的课】（首例 l6/l7/l8，2026-10-25 已下线，脚本保留供后续自研课复用）：
 *   words/*.svg 由 scripts/gen-word-art.py 生成（贴纸风简笔画）
 *   audio/*.mp3 由 scripts/gen-word-audio.py 生成（神经网络童声发音）
 *   资源找不到时 App 会自动降级为 emoji 占位图 / 浏览器语音朗读。
 *
 * 路径写法：下面一律写站点根路径形式（如 "/lessons/l4/song.mp3"），
 * 由文件末尾的 asset() 自动补上部署基路径，本地与 GitHub Pages 子路径部署通用。
 *
 * ⚠️ 配色不要在这里写十六进制！课时卡的底色统一由 `tone` 指定，
 * 只能取 tokens.css 卡片色调板里的 6 个 hue 之一：
 *   blue | green | orange | purple | pink | teal
 * 相邻课时尽量用不同 hue（孩子靠颜色+封面区分课时）。新课时加进来时循环取用即可。
 */

/**
 * public/ 目录下的文件不会经过 Vite 的路径重写，若部署在子路径
 * （GitHub Pages 的 /<repo>/），写死的 "/lessons/..." 会被浏览器解析到
 * 站点根目录，导致音频/视频/图片全部 404。这里统一补 BASE_URL 前缀：
 * 本地 dev/build 时 BASE_URL 为 "/"，子路径部署时为 "/<repo>/"。
 */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export function asset(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^(https?:)?\/\//.test(path)) return path; // 外链原样返回
  return BASE + (path.startsWith("/") ? path : `/${path}`);
}

/**
 * 词图版本号（CDN 缓存击穿用）。
 *
 * 线上 zelab.cn 前面挂了华为云 CDN，对 .webp 下发的是 `max-age=2592000`（30 天），
 * 而 index.html 是 no-cache。结果是：换掉同名词图、服务器文件已更新，
 * CDN 仍然吐几十天前的旧图（实测服务器 md5 与 https 拉下来的 md5 不一致）。
 *
 * 词图按 `<lessonId>/words/<word>.webp` 固定命名、重生成时同名覆盖，
 * 所以这里统一追加 `?v=<版本>`：URL 一变 CDN 就当新资源回源。
 * 改任何一张词图后把这个值 +1 即可，不必等缓存过期。
 */
const WORD_IMAGE_REV = "20261123a";

/**
 * 课时音频/歌词版本号（同一个 CDN 缓存问题）。
 *
 * 音频和 .lrc 也是固定命名覆盖上传，mp3/lrc 的 CDN 缓存同样长达 30 天：
 * 换了一版 song.mp3，服务器已经更新，线上播放的还是上一版（实测 l14 换音频后
 * 边缘节点仍吐 142.47s 的旧文件）。所以课时音频也带 `?v=`，改音频或歌词轴后 +1。
 */
const SONG_REV = "20261128a";

export function revAsset(path: string | null): string | null {
  if (!path) return null;
  return `${path}${path.includes("?") ? "&" : "?"}v=${WORD_IMAGE_REV}`;
}

/** 磨耳朵纯听歌单 + 课时歌曲共用这一套版本号前缀。 */
export function revSongAsset(path: string | null): string | null {
  if (!path) return null;
  return `${path}${path.includes("?") ? "&" : "?"}v=${SONG_REV}`;
}

/* 逐行歌词的时间轴（真人演唱课由 gen-lrc.py 对齐产出；合成曲课已下线），用于 KTV 式精确高亮 */
import songTimings from "./song-timings.json";
import lessonsData from "./lessons.json";

/* ===== 类型（阶段 2-4：lessons.js → TS 迁移，数据本体未改） ===== */
export type Tone = "blue" | "green" | "orange" | "purple" | "pink" | "teal";

export interface SongTrack {
  title: string;
  /** 轨道自己的中文名（缺省回退课程 titleZh；磨耳朵列表/视频列表的副标题用它） */
  titleZh?: string;
  audio?: string | null;
  video?: string | null;
  lyrics?: string[];
  /** 逐行中文翻译（与 lyrics 等长，空行对应空串；歌词页英文下方显示） */
  lyricsZh?: string[];
  /** 所属词群（l11：colors 颜色歌 / animals Brown Bear 动物歌） */
  group?: string;
}
export interface RawLessonSong {
  /** 素材还没到：歌声/视频均未上传（如新课刚录数据时）。配了它，
   *  校验器不再要求 audio/video，唱童谣页显示「还在准备中」而不是空白播放器。
   *  素材到了就删掉这个字段、补齐 audio/video（磨耳朵列表按 audio 过滤，pending 课不会进歌单）。 */
  pending?: boolean;
  /** 第一轨歌曲名（可选；缺省时磨耳朵列表用课程名） */
  title?: string;
  audio?: string | null;
  video?: string | null;
  scene?: string;
  /** 所属词群：多词域课时（首例 l11：colors/animals）把这条轨道分给对应词群 */
  group?: string;
  lyrics?: string[];
  /** 逐行中文翻译（与 lyrics 等长，空行对应空串；歌词页英文下方显示） */
  lyricsZh?: string[];
  /** 多段音视频播放列表（一课多首童谣/课堂视频）。
   *  有 tracks 时播放器按轨道切换，旧 audio/video/lyrics 作为第一轨兼容。 */
  tracks?: SongTrack[];
}
export interface RawLessonWord {
  id: string;
  en: string;
  zh: string;
  emoji: string;
  image?: string;
  audio?: string;
  /** 所属词群（如 l11 的 colors/animals）；配合 lesson.wordGroups 分组展示 */
  group?: string;
  /** 颜色词：十六进制色值 */
  color?: string;
}
/* ===== 课时能力字段（capability fields）的扩展约定（ADR-007） =====
 * stageStyle / wordGroups / colorPairs / song.tracks / word.group / word.color
 * 都是"课时能力"的可缺省字段：不配 → 自动回退默认玩法；配了 → 启用对应变体
 * （首例 l11：颜色配对 / 词群分轨）。新增第 N 个能力时守住四条：
 *   1. 按能力命名（"词群""颜色配对"），不按课命名——注释里的 l11 只是首例，不是定义；
 *   2. 可缺省 + 缺省回退：老课数据一个字不改也必须照常可玩；
 *   3. 组合一致性必须能被 scripts/validate-data.mjs 校验（引用存在 / 闭包 / 枚举）；
 *   4. 同步进后端契约：backend/app/schemas.py 的 LessonOut 族 + pnpm export:lessons 重导种子。
 * 刻意**不做**嵌套 features 对象重排：这些字段已在生产 wire 格式（content API）上，
 * 观感收益抵不过破坏性改动——决策记录见 docs/adr/ADR-007。 */
/* 已有哪些能力/变体、由哪个字段选择，见 docs/ACTIVITY-VARIANTS.md（登记表）——
 * 加变体必须同笔提交更新该表。 */
export interface RawLesson {
  id: string;
  title: string;
  titleZh: string;
  emoji: string;
  tone?: Tone;
  date?: string;
  /** 课程简介（家长视角的一段话：绘本故事 + 本课重点）。缺省 = 课程页不显示简介卡 */
  intro?: string;
  /** 学单词玩法样式：cards=看图点读（默认），dialog=亲子口语对话卡（l10 用） */
  stageStyle?: "cards" | "dialog";
  song: RawLessonSong;
  words: RawLessonWord[];
  phrases?: { en: string; zh: string }[];
  /** 颜色配对玩法：左列颜色圆 ↔ 右列图（练"什么颜色配什么"）。
   *  color 指向本课颜色词 id（非色值），色值取该词的 word.color。首例 l11 Brown Bear */
  colorPairs?: { color: string; wordId: string }[];
  /** 词群（如 颜色 / 动物）：词表按群分组展示与练习。
   *  nameZh 供入口/关卡用中文名（学单词·颜色）；name 是玩法内切换器时代的英文显示名（Colors） */
  wordGroups?: { key: string; name: string; nameZh?: string }[];
  /** 转盘复习玩法：开启后追加一个随机点读转盘——指针随机停到本课某词，自动朗读
   *  图+英文，一轮遍历全部词后结算给星；不判对错。缺省 = 不启用（ADR-007 可缺省回退） */
  spinner?: boolean;
  /** 额外的「游戏关」：按 `LESSON_GAMES` 白名单勾选，勾到哪个就多一关。
   *  缺省 = 只有全课都有的戳泡泡/拼一拼。
   *  为什么要按课开关：动作类玩法（打地鼠/单词炮/接果子/找一找）仍在试点期（首例 l16），
   *  先进一课让真孩子试，反馈好再整体打开——而不是一上来给 10 课各加多关。
   *  关卡顺序固定（见 activityKeys），不随数组书写顺序变。 */
  games?: string[];
}

/** 单词（映射后：补课时归属 + 资源路径化） */
export interface Word {
  id: string;
  en: string;
  zh: string;
  emoji: string;
  image?: string | null;
  audio?: string | null;
  /** 词归属的课时 id：发音注册表按 (lessonId, wordId) 精确定位 */
  lessonId: string;
  /** 所属词群（如 l11 的 colors/animals）；配合 lesson.wordGroups 分组展示 */
  group?: string;
  /** 颜色词：十六进制色值，WordCard 显示小色点而非大图 */
  color?: string;
}
export interface Phrase {
  en: string;
  zh: string;
  audio: string;
}
export interface LessonSong {
  /** 素材未到（见 RawLessonSong.pending）：唱童谣页显示「准备中」 */
  pending?: boolean;
  /** 第一轨歌曲名（可选；缺省时磨耳朵列表用课程名） */
  title?: string;
  audio: string | null;
  video: string | null;
  scene: string;
  /** 第一轨所属词群（l11：animals） */
  group?: string;
  lyrics: string[];
  /** 逐行中文翻译（与 lyrics 等长，空行对应空串；歌词页英文下方显示） */
  lyricsZh: string[];
  /** 该课节奏（song-timings.json；缺失时回退比例映射） */
  timings: SongTiming | null;
  /** 多段音视频轨道（一课多首）。第一轨用顶层 audio/video/lyrics，后续在这里追加。 */
  tracks: SongTrack[];
}
/** 课时（映射后：tone 兜底 + 资源路径化 + 词/句补全） */
/** 课时类型：加餐课（l6/l7/l8 自研合成曲）已于 2026-10-25 下线删除，
 *  现在只剩培训班教材课。字段保留是内容契约（后端 schema/export）的一部分。 */
export type LessonType = "official";

export interface Lesson {
  id: string;
  title: string;
  titleZh: string;
  emoji: string;
  tone: Tone;
  type: LessonType;
  date?: string;
  /** 课程简介（家长视角的一段话；课程页折叠展示，缺省不显示） */
  intro?: string;
  /** 学单词玩法样式（默认看图点读；l10 为亲子口语对话卡） */
  stageStyle: "cards" | "dialog";
  song: LessonSong;
  words: Word[];
  phrases: Phrase[];
  /** 颜色配对（l11）：左列颜色圆 ↔ 右列动物图 */
  colorPairs?: { color: string; wordId: string }[];
  /** 词群（如 l11：颜色 / 动物）：词表按这两个部分分组展示与练习。
   *  nameZh 供入口/关卡用中文名（学单词·颜色）；name 是玩法内切换器时代的英文显示名（Colors） */
  wordGroups?: { key: string; name: string; nameZh?: string }[];
  /** 转盘复习玩法（随机点读一轮后结算；见 RawLesson.spinner） */
  spinner?: boolean;
  /** 额外的游戏关（数据里按白名单勾选，缺省 = 全课默认的两关） */
  games?: LessonGameKey[];
}


/** 可选游戏关白名单 + 固定出场顺序（数据里怎么写都不影响顺序）。
 *  cannon（彩虹单词炮）排在最前：L16 样板课招牌玩法，见 docs/gamification/03-l16.md。 */
export const LESSON_GAMES = ["cannon", "whack", "catch", "spot"] as const;
export type LessonGameKey = (typeof LESSON_GAMES)[number];

/** 把课时上的 games 洗成「白名单内 + 去重 + 固定顺序」，非法值直接丢弃。
 *  校验器（validate-data）会把非法值报成错误，这里只做兜底，不让脏数据炸页面。 */
export function lessonGameKeys(lesson: Pick<Lesson, "games">): LessonGameKey[] {
  const want = new Set(lesson.games ?? []);
  return LESSON_GAMES.filter((k) => want.has(k));
}

/**
 * 课时数据本体在 lessons.json（本文件只留类型、normalize 与查询函数）。
 * 加课/改词/改歌词只动 JSON；生成脚本（gen-word-art.py /
 * gen-word-audio.py）与后端种子导出（export-lessons.mjs）同读这一份。
 * （2026-10-25：此前 608 行数据字面量占着本文件 72%，review diff 一直被淹没。）
 */
const rawLessons = lessonsData as RawLesson[];

// 逐行时间轴索引化（json 字面量类型无 index signature，转 Record 再取）
/** song-timings.json 的课时节奏结构 */
export interface SongTiming {
  bpm: number;
  beatsPerBar: number;
  duration: number;
  timeline: number[];
}
const songTimingsMap = songTimings as unknown as Record<string, SongTiming | null>;

export const lessons: Lesson[] = rawLessons.map((lesson) => ({
  ...lesson,
  type: "official" as const,
  stageStyle: lesson.stageStyle ?? "cards",
  // 缺失时兜底成蓝色，避免 class 变成 tone-undefined 导致卡片没有底色
  tone: lesson.tone || "blue",
  // 试点游戏关：数据里写了什么键都先过一遍白名单（脏值丢弃，不让页面炸）
  games: lesson.games ? lessonGameKeys({ games: lesson.games as LessonGameKey[] }) : undefined,
  song: {
    pending: lesson.song.pending,
    title: lesson.song.title,
    audio: revSongAsset(asset(lesson.song.audio)),
    video: lesson.song.video ? asset(lesson.song.video) : null,
    scene: lesson.song.scene || "stage",
    group: lesson.song.group,
    lyrics: lesson.song.lyrics || [],
    // 逐行中文翻译（缺省时歌词页只显示英文）
    lyricsZh: lesson.song.lyricsZh || [],
    // 该课的节奏与逐行时间轴（缺失时回退比例映射）
    timings: songTimingsMap[lesson.id] || null,
    // 多段音视频轨道：第一轨用顶层 audio/video/lyrics，后续在 tracks 里追加
    tracks: (lesson.song.tracks || []).map((t) => ({
      title: t.title,
      titleZh: t.titleZh,
      audio: t.audio ? asset(t.audio) : null,
      video: t.video ? asset(t.video) : null,
      lyrics: t.lyrics || [],
      lyricsZh: t.lyricsZh || [],
      group: t.group
    }))
  },
  // 亲子对话口语句（TalkView 用），发音文件为 ph-<序号>.mp3，缺失时回退 TTS
  phrases: (lesson.phrases || []).map((p, i) => ({
    ...p,
    audio: asset(`/lessons/${lesson.id}/audio/ph-${i + 1}.mp3`) ?? ""
  })),
  words: lesson.words.map((word) => ({
    ...word,
    // 词归属的课时 id：发音注册表按 (lessonId, wordId) 精确定位，
    // 单词级掌握度（progress.words）也依赖它；跨课同词（如 l4/l6 的 blue）不再串音
    lessonId: lesson.id,
    image: revAsset(asset(word.image)),
    // 预生成的神经网络童声发音（public/lessons/<id>/audio/<wordId>.mp3），
    // 文件不存在时 speech.js 会自动回退到浏览器 TTS
    audio: asset(`/lessons/${lesson.id}/audio/${word.id}.mp3`) ?? undefined
  }))
}));

/**
 * 拼句子（order）开关：题目由 utils/orderSentences 按本课单词生成 2–4 词亲子短句
 * （It's X. / I can X. / I see X. / It's a/an X. 等），位于 speak 之后、talk 之前；
 * true 时进入菜单 / 闯关 / 地图序列。组件与路由始终保留。
 */
const ORDER_ACTIVITY_ENABLED = true;

/**
 * 一课的全部玩法 key（按课时菜单/闯关序列顺序）。
 * 「通关」判定与家长报告都需要它——progress store 不感知玩法编排，
 * 由数据层给出统一口径，避免 PracticeView / GamePath / LessonView 各写一份。
 *
 * ⚠️ **顺序即课程内闯关关卡顺序**：必须与 LessonView 的 `activities` 编排一致
 * （童谣打头建立兴趣 → 学单词 → 听音选图 → 连一连 → 跟我读 → 拼句子 → 亲子对话）。
 * 曾经这里把 song 排在最后，而菜单/闯关玩法却按 song 打头；
 * 结果同一课出现两条“关卡顺序”，地图的「从这里开始」与下一关推进对不上。
 */
/** 游戏关总开关：关掉即退回「童谣 → 学单词 …」的老序列（组件与路由仍保留） */
const GAME_ACTIVITIES_ENABLED = true;

/** activityKeys 的入参：玩法编排只依赖这几个能力字段 + 歌谣是否已到（决定有无封面拼图） */
export type ActivitySubject = Pick<
  Lesson,
  "phrases" | "words" | "wordGroups" | "spinner" | "song" | "games"
>;

export function activityKeys(lesson: ActivitySubject): string[] {
  const base = ["song"];
  // 游戏关（2026-12-09）：戳泡泡紧跟童谣 —— 开局第 2 关就给一次即时反馈，
  // 不等孩子先啃完「学单词」。它不计入通关口径，见 isBonusActivity。
  if (GAME_ACTIVITIES_ENABLED) base.push("pop");
  base.push("learn", "quiz", "memory", "match", "speak");
  if (lesson.phrases?.length) {
    if (ORDER_ACTIVITY_ENABLED) base.push("order");
    base.push("talk");
  }
  // 转盘复习（spinner）：随机点读收尾，放在序列最后；不按词群拆分（一轮遍历全词表）
  if (lesson.spinner) base.push("spinner");
  // 试点游戏关：按课时数据勾选，顺序固定 cannon → whack → catch → spot。
  // 放在「基础玩法都过完之后」——它们是奖励关，不插到学单词前面抢注意力。
  base.push(...lessonGameKeys(lesson));
  // 拼图收尾：把这一课歌谣的封面拼回来（拼图底图 = /lessons/<id>/song.jpg）。
  // 素材未到的课（song.pending，如 l15）没有封面 → 不出这一关。
  if (GAME_ACTIVITIES_ENABLED && lesson.song?.pending !== true) base.push("puzzle");
  // 词群入口化（2026-10-25）：配了 wordGroups 的课，词驱动玩法按群展开成
  // 独立入口/关卡（learn:colors），入口名 =「学单词·颜色」。公共玩法
  // （song/match）不拆——song 已按群分轨在页内切，match 的颜色配对
  // 本来就是跨群交叉；order 句子由全课词表生成、全课混合，不按词群拆分。
  // 2026-10-26：talk（亲子对话）也从页内切换升级为独立入口（talk:colors /
  // talk:animals），与学单词等一致——孩子练哪组词就进哪组对话，玩法内不再区分。
  const groups = lesson.wordGroups ?? [];
  if (groups.length <= 1) return base;
  const GROUPED = new Set(["learn", "quiz", "memory", "speak", "talk"]);
  const out: string[] = [];
  for (const key of base) {
    if (GROUPED.has(key)) {
      for (const g of groups) out.push(`${key}:${g.key}`);
    } else {
      out.push(key);
    }
  }
  return out;
}

/**
 * 游戏关（2026-12-09 新增的一批「新动作」玩法：戳泡泡 / 拼图）。
 *
 * 为什么单列一份：这两个玩法的目的是「好玩」，不是「必须达到掌握度」。
 * 若把它们算进「全部通关」与宝箱解锁口径，所有老课会瞬间从
 * 「已通关 8/9」倒退成「未通关」，孩子刚开过的宝箱会重新上锁 ——
 * 加乐趣反而变成惩罚。所以：**只增加可玩内容，不改通关判定。**
 * 以后再加纯娱乐玩法，登记到这里即可，其余代码不用动。
 */
export const BONUS_ACTIVITIES: ReadonlySet<string> = new Set([
  "pop",
  "puzzle",
  // 试点游戏关（2026-12-13，首例 l16）：同样不进「全部通关」口径
  ...LESSON_GAMES,
]);

/** 是不是游戏关（复合键 pop:colors 也认） */
export function isBonusActivity(actKey: string): boolean {
  return BONUS_ACTIVITIES.has(splitActKey(actKey).act);
}

/** 只含核心玩法的 key 列表：「全部通关」判定与家长报告用它（游戏关不计入） */
export function coreActivityKeys(lesson: ActivitySubject): string[] {
  return activityKeys(lesson).filter((k) => !isBonusActivity(k));
}

/**
 * 按 lesson.wordGroups 把词表拆成若干组（颜色 / 动物…）。
 * 没配 wordGroups 的课返回空数组（调用方按原来的平铺词表走）。
 * 词在两个组都没登记时会被漏掉，所以配套测试要求"分组并集 = 全部词"。
 */
export function wordGroupsOf(lesson: Lesson): { key: string; name: string; nameZh?: string; words: Word[] }[] {
  const groups = lesson.wordGroups ?? [];
  return groups.map((g) => ({
    key: g.key,
    name: g.name,
    nameZh: g.nameZh,
    words: lesson.words.filter((w) => w.group === g.key),
  }));
}

/* ---------- 复合玩法键（actKey:group，词群入口化 2026-10-25） ---------- */

/** 拆复合键 → { act, group }；普通键 group 为 undefined */
export function splitActKey(actKey: string): { act: string; group?: string } {
  const i = actKey.indexOf(":");
  return i < 0 ? { act: actKey } : { act: actKey.slice(0, i), group: actKey.slice(i + 1) };
}

/** 玩法 + 词群 → 复合键；无群返回原键 */
export function joinActKey(act: string, group?: string): string {
  return group ? `${act}:${group}` : act;
}

/** 入口/关卡显示名：学单词·颜色（group 用中文名，缺省回退英文 name） */
export function actDisplayName(actKey: string, lesson?: Lesson | null): string {
  const { act, group } = splitActKey(actKey);
  const base = ACT_NAMES[act] || act;
  if (!group) return base;
  const g = lesson?.wordGroups?.find((x) => x.key === group);
  return `${base}·${g?.nameZh || g?.name || group}`;
}

/** 老 storage 里的玩法 key → 新复合键映射表。
 *  词群入口化之前，分组课的玩法进度只存一份裸键（learn/quiz/...）；
 *  展开后这些老星星必须复制到每个词群的新键下——否则孩子攒的星星"消失"。
 *  返回 {} 表示无需迁移。 */
export function migrateLegacyActivityKeys(
  lesson: Lesson,
  stored: Record<string, unknown>
): Record<string, unknown> | null {
  const groups = lesson.wordGroups ?? [];
  if (groups.length <= 1) return null;
  const GROUPED = ["learn", "quiz", "memory", "speak", "talk"];
  const out: Record<string, unknown> | null = {};
  for (const act of GROUPED) {
    const legacy = stored[act];
    if (typeof legacy !== "number" || legacy <= 0) continue;
    for (const g of groups) out[joinActKey(act, g.key)] = legacy;
  }
  return Object.keys(out).length ? out : null;
}

export const ACT_NAMES: Record<string, string> = {
  learn: "学单词",
  quiz: "听音选图",
  memory: "翻牌记忆",
  match: "连一连",
  speak: "跟我读",
  order: "拼句子",
  talk: "亲子对话",
  spinner: "转盘",
  song: "学童谣", // 菜单/地图既有 UI 口径（曾独立写"学童谣"，入口统一后从 ACT_NAMES 来，保持一致）
  pop: "戳泡泡", // 游戏关：听音戳破对的泡泡
  puzzle: "拼一拼", // 游戏关：把本课封面拼回来
  cannon: "单词炮", // 样板课招牌：听音打中对的气球
  whack: "打地鼠", // 试点游戏关：听音拍中冒头的动物
  catch: "接果子", // 试点游戏关：听音接住落下来的那张
  spot: "找一找", // 试点游戏关：在藏宝图里找出听到的词
  chest: "开宝箱",
};

export function getLesson(id: string): Lesson | null {
  return lessons.find((l) => l.id === id) || null;
}
