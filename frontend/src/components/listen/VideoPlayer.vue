<script setup lang="ts">
/**
 * 通用视频播放器（2026-11-12 交互重做，面向 5 岁孩子）。
 *
 * 设计口径（为什么长这样）：
 * - **待播态只给封面 + 一个播放键**：不渲染进度条、不渲染控制栏——没播的时候
 *   进度条既没有信息量，又会让孩子以为"已经开始了/已经播完了"。
 * - **控制条放在画面下方，常驻**：孩子不会因为按钮消失而找不到"停一下"；
 *   真全屏时才浮到画面底部（占用最小、白字压深色底，任何画面都看得清）。
 * - 点画面 = 暂停/继续（孩子最直观的停一下），不用先找按钮。
 * - 主控制条只留孩子真正要用的三个（上一个 / 播放暂停 / 下一个）；
 *   静音、循环、全屏是家长向的次级功能，排在右侧一小簇，仍然 ≥52px。
 * - 进度条只在开播后出现，开播前不存在。
 * - 点了播放就给反馈：缓冲期间转圈（waiting 事件驱动），加载失败给
 *   "视频走丢了，点一下再试"的大覆盖层——黑屏装死会让孩子反复戳。
 * - 2026-12-16 对标业界补齐：音量滑块（静音+0~100 持久化）、播放速度
 *   （0.75×~1.5× 持久化）、已缓冲进度、全屏锁横屏 + 进出全屏图标切换、键盘快捷键
 *   （空格/K、←/→、↑/↓、M、F、Esc）、画中画（支持才出现）。设置/循环/速度收进
 *   控制条右侧「设置」浮层——小屏只放得下三枚工具键（设置、音量、全屏）；
 *   浮层打开时控制条不收、点画面第一下只收浮层不暂停。
 * - 隐藏的状态不改变行为：循环模式键多片时**常显**（曾只在全屏出现，
 *   而选择持久化在 localStorage——嵌入态顺序被随机改动却看不出原因）。
 * - 通用：`videos` 数组 + `embedded` 两种形态，磨耳朵与唱歌页视频共用一套；
 *   `ended` 在循环/切片**之前**发出（单视频自动重播，消费方要靠它落"看完"）；
 *   `listen: false` 用于时长口径不该算磨耳朵的场景（唱歌页有自己的领星闭环）；
 *   `cover` 覆盖位给有配套海报图的场景（如 mp4 同名 jpg），挂了回退 emoji。
 *
 * 不发 autoplay：待播态必须真实存在（孩子先看到封面+播放键，再决定播不播）。
 * 换片（上一个/下一个/播完自动切）仍自动续播，行为和旧版一致。
 *
 * 磨耳朵时长：播放段墙钟结算（与 player store 音频同一口径）——
 * play 起段 / pause·ended·换片·关闭·卸载结算，>0.5s 才计入。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "@lucide/vue";
import { useProgressStore } from "../../stores/progress";
import { emojiCoverUrl } from "../../utils/emojiCover";
import BaseButton from "../ui/BaseButton.vue";
import BaseInput from "../ui/BaseInput.vue";

export interface VideoItem {
  id: string;
  title: string;
  titleZh: string;
  /** mp4 地址（normalize 时已 asset() 补过 BASE，直接用） */
  src: string;
  /** 列表卡展示用（浮层内不使用，由磨耳朵页的卡片渲染消费） */
  emoji?: string;
  tone?: string;
  /** 封面 URL 覆盖位（如 mp4 成对产出的同名 jpg）；缺省用 emojiCoverUrl(emoji)，图挂了回退 emoji 大字 */
  cover?: string;
}

const props = withDefaults(
  defineProps<{
    videos: VideoItem[];
    startIndex?: number;
    embedded?: boolean;
    /** 计入磨耳朵时长（默认 true）：唱歌页视频收编进本组件时传 false——时长口径仍归磨耳朵页。
     *  必须显式给默认 true：Boolean prop 的 Vue 转型会把「没传」变成 false，时长就全丢了 */
    listen?: boolean;
    /** 跨课连播池（磨耳朵传全站视频、按课序展平）。
     *  只在 scope === "all" 时启用——默认仍是 videos 本课循环，
     *  否则又会回到 11-16 那次「播着播着跑到别的课」的走丢感。 */
    pool?: VideoItem[];
    /** 循环范围：本课（默认）/ 全部课。与歌曲、词句共用磨耳朵页头那一个开关 */
    scope?: "lesson" | "all";
  }>(),
  { listen: true, pool: () => [], scope: "lesson" }
);
const emit = defineEmits<{ close: []; ended: []; error: []; change: [index: number, item: VideoItem] }>();

const progress = useProgressStore();

const videoEl = ref<HTMLVideoElement | null>(null);
const shellEl = ref<HTMLElement | null>(null);
const playing = ref(false);
/** 是否已经开播：封面只在首帧前显示，暂停/拖进度时不重新盖 */
const started = ref(false);

/* ---------- 音量（2026-12-16 对标业界标准） ----------
 * 静音键 + 0~100 滑块，音量/静音都持久化（kc-video-volume / kc-video-muted）——
 * 音量是偏好，不该每次进播放器都回到 100%。滑块收在浮层里：手机宽度只够一排
 * 三枚工具键，塞不下第二条滑轨；点音量键开合，拖到 0 按静音呈现、再拖即自动解除静音。 */
const VOLUME_KEY = "kc-video-volume";
const MUTE_KEY = "kc-video-muted";
function readVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    const n = raw == null ? 1 : Number(raw);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
  } catch {
    return 1;
  }
}
function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}
const volume = ref(readVolume());
const muted = ref(readMuted());
const volPct = computed(() => Math.round(volume.value * 100));
/** 音量 0 也按静音呈现（图标变叉）——否则会出现"看着在放却没声"的困惑 */
const effectiveMuted = computed(() => muted.value || volume.value === 0);
const volIcon = computed(() =>
  effectiveMuted.value ? VolumeX : volume.value < 0.5 ? Volume1 : Volume2
);
const volOpen = ref(false);

function applyVolume() {
  const v = videoEl.value;
  if (!v) return;
  v.volume = volume.value;
  v.muted = muted.value;
}
function persistVolume() {
  try {
    localStorage.setItem(VOLUME_KEY, String(volume.value));
    localStorage.setItem(MUTE_KEY, muted.value ? "1" : "0");
  } catch {
    /* 隐私模式写不了就跳过 */
  }
}
function setVolume(pct: number) {
  volume.value = Math.min(1, Math.max(0, Math.round(pct) / 100));
  // 拖滑块 = "我要听到声音"：自动解除静音（业界一致行为）
  if (volume.value > 0 && muted.value) muted.value = false;
  applyVolume();
  persistVolume();
}
function onVolInput(e: Event) {
  setVolume(Number((e.target as HTMLInputElement).value));
}
/** 系统媒体键 / 浏览器自带静音会从外部改 video：回读同步，别让下一次 apply 把系统值盖回去 */
function syncVolumeFromEl() {
  const v = videoEl.value;
  if (!v) return;
  if (Math.abs(v.volume - volume.value) > 0.001) volume.value = Math.min(1, Math.max(0, v.volume));
  if (v.muted !== muted.value) muted.value = v.muted;
}
function bumpVolume(delta: number) {
  setVolume(volPct.value + delta * 100);
  revealControls();
}

/* ---------- 播放速度：0.75× / 1× / 1.25× / 1.5×（英语学习刚需：慢速听清 + 倍速复习） ---------- */
const RATE_KEY = "kc-video-rate";
const RATES = [0.75, 1, 1.25, 1.5] as const;
function readRate(): number {
  try {
    const n = Number(localStorage.getItem(RATE_KEY));
    return (RATES as readonly number[]).includes(n) ? n : 1;
  } catch {
    return 1;
  }
}
const rate = ref(readRate());
function applyRate() {
  const v = videoEl.value;
  if (!v) return;
  v.playbackRate = rate.value;
  // 换片/重载后部分浏览器会把 playbackRate 重置回 defaultPlaybackRate，两个一起设
  v.defaultPlaybackRate = rate.value;
}
function setRate(r: number) {
  rate.value = r;
  applyRate();
  try {
    localStorage.setItem(RATE_KEY, String(r));
  } catch {
    /* 同上 */
  }
}

/* ---------- 画中画（浏览器支持才出现） ---------- */
const pipSupported =
  typeof document !== "undefined" &&
  Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled) &&
  typeof HTMLVideoElement !== "undefined" &&
  "requestPictureInPicture" in HTMLVideoElement.prototype;
const inPip = ref(false);
async function togglePip() {
  const v = videoEl.value;
  const d = document as Document & {
    pictureInPictureElement?: Element | null;
    exitPictureInPicture?: () => Promise<void>;
  };
  if (!v) return;
  try {
    if (d.pictureInPictureElement) await d.exitPictureInPicture?.();
    else
      await (v as HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }).requestPictureInPicture?.();
  } catch {
    /* 被拒 / 不支持：保持当前状态 */
  }
}
function syncPip() {
  inPip.value = Boolean(
    (document as Document & { pictureInPictureElement?: Element | null }).pictureInPictureElement
  );
}

/* ---------- 「设置」浮层：速度 / 循环 / 画中画 ----------
 * 控制条右侧固定三枚工具键（设置、音量、全屏）：小屏宽度只放得下三枚；
 * 循环模式与播放速度收进设置浮层（仍是家长向设置项，不给孩子抢视觉）。 */
const menuOpen = ref(false);
function closePopovers() {
  if (!volOpen.value && !menuOpen.value) return;
  volOpen.value = false;
  menuOpen.value = false;
  scheduleHide();
}
function revealPopover() {
  controlsShown.value = true;
  clearHide(); // 浮层开着时控制条不收（浮层是控制条子元素，收了一起消失）
}
function toggleVolPopover() {
  volOpen.value = !volOpen.value;
  if (volOpen.value) menuOpen.value = false;
  revealPopover();
}
function toggleMenu() {
  menuOpen.value = !menuOpen.value;
  if (menuOpen.value) volOpen.value = false;
  revealPopover();
}
/** 点浮层以外收起（capture 阶段，先于按钮自己的 click） */
function onDocPointerDown(e: PointerEvent) {
  if (!volOpen.value && !menuOpen.value) return;
  const t = e.target as Element | null;
  if (t?.closest?.(".vp-pop, .vp-tool--pop")) return;
  closePopovers();
}

const curSec = ref(0);
const durSec = ref(0);
/** 画面比例：默认 16:9，metadata 到了按真实比例（各课视频比例不一致） */
const ar = ref("16 / 9");
/** 起播/缓冲中：点播放到首帧之间给转圈——孩子知道"在来了"，不会对着静止封面干戳 */
const waiting = ref(false);
/** 加载失败（404/断流）：不黑屏装死，给一个大可点的重试 */
const failed = ref(false);

/* ---------- 真全屏：沉浸式控制条（2026-12-08，对齐主流视频 App） ----------
 * 全屏时控制条/进度条不再常驻：播放中 3 秒后自动收起，点画面唤出；
 * 暂停时保持显示（孩子随时能找到"继续"）。窗口态行为完全不变（常驻）。 */
const isFs = ref(false);
const controlsShown = ref(true);
let hideTimer: ReturnType<typeof setTimeout> | null = null;
function clearHide() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}
function scheduleHide() {
  clearHide();
  if (!isFs.value || !playing.value) return;
  // 浮层开着时控制条不收（浮层挂在控制条里，收起会一起消失）
  if (volOpen.value || menuOpen.value) return;
  hideTimer = setTimeout(() => {
    controlsShown.value = false;
  }, 3000);
}
function revealControls() {
  controlsShown.value = true;
  scheduleHide();
}
function fullscreenEl(): Element | null {
  const d = document as Document & { webkitFullscreenElement?: Element | null };
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}
/** 进全屏先尝试锁横屏：竖屏手机全屏会上下留黑边，横屏才是视频的标准形态（不支持/被拒静默） */
function lockLandscape() {
  try {
    const o = screen.orientation as (ScreenOrientation & { lock?: (mode: string) => Promise<void> }) | undefined;
    if (typeof o?.lock === "function") void Promise.resolve(o.lock("landscape")).catch(() => {});
  } catch {
    /* 桌面/旧内核没有 orientation.lock */
  }
}
function unlockOrientation() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    /* ignore */
  }
}
/** 进出全屏都复位：退出后控制条必须回到常驻，别把"收起"状态带回窗口态 */
function syncFs() {
  const now = Boolean(fullscreenEl());
  if (now && !isFs.value) lockLandscape();
  if (!now && isFs.value) unlockOrientation();
  isFs.value = now;
  controlsShown.value = true;
  scheduleHide();
}

/* ---------- 循环：范围（本课 / 全部课）由外层给，这里只管列表 / 单曲 ----------
 * 2026-11-16 去掉「随机」档：随机会把落点变成不可预测（且靠 localStorage 长期记住），
 * 用户再进视频 tab 直接落到某条随机片子上，主观上就是"视频走丢了"。
 * 2026-12-09 曾在这里加过「全部课程循环」；2026-12-12 把它提到磨耳朵页头，
 * 与歌曲/词句共用同一个「本课 / 全部课」开关（三种形态一个口径）。
 * 所以这里只剩两档：列表循环（循环当前列表，列表由 scope 决定）/ 单曲循环。 */
type VideoMode = "all" | "one";
const MODE_KEY = "kc-video-mode";
const MODE_META: Record<VideoMode, { label: string; icon: unknown }> = {
  all: { label: "列表循环", icon: Repeat },
  one: { label: "单曲循环", icon: Repeat1 },
};
/** 有池子才谈得上"全部课"：唱歌页只传一条片子，scope 给 all 也没得跨 */
const hasPool = computed(() => props.pool.length > 1);
const allScope = computed(() => props.scope === "all" && hasPool.value);
function loadMode(): VideoMode {
  try {
    // 旧值 shuffle / pool 一律按「列表循环」处理
    return localStorage.getItem(MODE_KEY) === "one" ? "one" : "all";
  } catch {
    return "all";
  }
}
const mode = ref<VideoMode>(loadMode());
const MODE_LIST = (Object.keys(MODE_META) as VideoMode[]).map((value) => ({
  value,
  label: MODE_META[value].label,
}));
/** 当前实际在播的列表：「全部课」范围下是全站池，否则本课 */
const list = computed<VideoItem[]>(() => (allScope.value ? props.pool : props.videos));
/** 落点按**条目 id**记，不按下标：池子与本课列表是两套下标，
 *  切范围/重挂时按下标会把落点甩到第 1 课（页头却还在另一课）。 */
const startItemId = props.videos[
  Math.min(Math.max(props.startIndex ?? 0, 0), Math.max(props.videos.length - 1, 0))
]?.id;
const curId = ref(startItemId);
const idx = computed(() => {
  const at = list.value.findIndex((v) => v.id === curId.value);
  return at >= 0 ? at : 0;
});
const cur = computed(() => list.value[idx.value] ?? list.value[0]);
/** 换范围后当前这条若不在新列表里，退到第一条（片源变了 watch 会续播，不会静音） */
watch(
  () => list.value,
  (l) => {
    if (!l.length) return;
    if (!l.some((v) => v.id === curId.value)) curId.value = l[0].id;
  }
);
function setMode(next: VideoMode) {
  mode.value = next;
  try {
    localStorage.setItem(MODE_KEY, next);
  } catch {
    /* 隐私模式写不了就跳过 */
  }
}

/** 课程封面：与磨耳朵视频卡同一张自托管图（资产集外回退 emoji）。
 *  原生 poster 同用——旧 poster 是机构片头（Super Simple Songs 片头），不能再用。 */
const cover = computed(() => cur.value?.cover ?? emojiCoverUrl(cur.value?.emoji));
/** 封面覆盖图挂了（jpg 没产出/404）→ 回退 emoji 大字，不留破图 */
const coverBroken = ref(false);

/** play() 的返回值在 jsdom/旧内核上可能不是 Promise，统一包一层再 catch */
function safePlay(v: HTMLVideoElement | null | undefined) {
  if (!v) return;
  void Promise.resolve(v.play()).catch(() => {});
}

/* ---------- 磨耳朵时长：播放段结算 ---------- */
let segStart = 0;
function segBegin() {
  if (props.listen === false) return;
  if (!segStart) segStart = Date.now();
}
function segSettle() {
  if (props.listen === false) return;
  if (!segStart) return;
  const sec = (Date.now() - segStart) / 1000;
  segStart = 0;
  if (sec > 0.5) progress.addListenActivity(sec);
}

/* ---------- transport ---------- */
function togglePlay() {
  const v = videoEl.value;
  if (!v) return;
  if (v.paused) safePlay(v);
  else v.pause();
}
/** 上一个：播过 3 秒先回开头（与音频 prev 同一习惯），否则上一个（wrap） */
function prev() {
  const v = videoEl.value;
  if (v && v.currentTime > 3) {
    v.currentTime = 0;
    return;
  }
  go(idx.value - 1 < 0 ? list.value.length - 1 : idx.value - 1);
}
function next() {
  go((idx.value + 1) % list.value.length);
}
function onPlay() {
  playing.value = true;
  started.value = true;
  waiting.value = false;
  segBegin();
  scheduleHide();
}
function onPause() {
  playing.value = false;
  waiting.value = false;
  segSettle();
  revealControls(); // 暂停了就把控制条亮出来，别让孩子对着静止画面找按钮
}
function onEnded() {
  playing.value = false;
  waiting.value = false;
  segSettle();
  // 循环/切片之前先发 ended：单视频会自动重播，消费方（如唱歌页"看完一遍"
  // 才能领星）必须赶在循环继续之前拿到这次播完的信号
  emit("ended");
  // 只有一条视频时"列表循环"就等于循环这一条：否则播完停在最后一帧，
  // 孩子以为卡住了（旧实现漏了这个分支）
  if (mode.value === "one" || list.value.length === 1) {
    const v = videoEl.value;
    if (v) {
      v.currentTime = 0;
      safePlay(v);
    }
    return;
  }
  next();
}
/** 加载失败：404/断流不装死——先收掉转圈，再交给"再试一次"的兜底覆盖层 */
function onError() {
  waiting.value = false;
  if (!cur.value?.src) return;
  failed.value = true;
  emit("error");
}
/** 重试：重新拉一遍（断网恢复/资源后补都能救回来），拉到就接着播 */
function retry() {
  const v = videoEl.value;
  failed.value = false;
  if (!v) return;
  v.load();
  safePlay(v);
}
/** 点画面：播放中 = 暂停（孩子最直观的"停一下"），暂停中 = 接着播。
 *  全屏下控制条已收起时，第一次点击只负责唤出控制条——避免孩子想找按钮却误触暂停 */
function onStageTap() {
  if (!started.value) return; // 待播态由封面按钮负责
  if (volOpen.value || menuOpen.value) {
    closePopovers(); // 浮层开着：第一下只收浮层，别顺手把视频停了
    return;
  }
  if (isFs.value && !controlsShown.value) {
    revealControls();
    return;
  }
  togglePlay();
  revealControls();
}
function go(i: number) {
  segSettle();
  curId.value = list.value[i]?.id ?? curId.value;
  // 换片唯一出入口（上一个/下一个/播完推进/随机都走这里）：消费方靠它
  // 让页面跟着视频跨课走（磨耳朵的切换是课程级——页头要落到新课程）
  // 池子与"本课列表"的下标不是一套：把条目一起发出去，消费方按 id 反查课程
  emit("change", i, list.value[i]);
}
/** 换片后自动续播：src 变化不会自动 play，显式续播（与旧版一致） */
watch(() => cur.value?.src, async () => {
  curSec.value = 0;
  durSec.value = 0;
  bufPct.value = 0;
  playing.value = false;
  started.value = false;
  waiting.value = false;
  failed.value = false;
  coverBroken.value = false;
  ar.value = "16 / 9";
  await nextTick();
  applyVolume();
  applyRate();
  safePlay(videoEl.value);
});

const bufPct = ref(0);
function onTime() {
  curSec.value = videoEl.value?.currentTime ?? 0;
}
/** 已缓冲进度：进度条里一块更浅的轨道（行业标准：能看出拖到哪里不用等） */
function onProgress() {
  const v = videoEl.value;
  if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
  let end = 0;
  try {
    for (let i = 0; i < v.buffered.length; i++) {
      if (v.buffered.start(i) <= v.currentTime + 1) end = Math.max(end, v.buffered.end(i));
    }
  } catch {
    /* 无 buffered 的实现：不显示缓冲段 */
  }
  const p = (end / v.duration) * 100;
  bufPct.value = Number.isFinite(p) ? Math.min(100, Math.max(0, p)) : 0;
}
function onMeta() {
  const v = videoEl.value;
  durSec.value = v?.duration ?? 0;
  if (v?.videoWidth && v.videoHeight) ar.value = `${v.videoWidth} / ${v.videoHeight}`;
  applyRate(); // 换片/重载后部分浏览器会把倍速重置回 1
}
function onSeek(e: Event) {
  const el = e.target as HTMLInputElement;
  const v = videoEl.value;
  if (v && durSec.value) v.currentTime = (Number(el.value) / 1000) * durSec.value;
}
const pct = computed(() => (durSec.value ? Math.round((curSec.value / durSec.value) * 1000) : 0));
/** 进度条样式：--p 播放进度（0~100%），--b 已缓冲到哪（不小于 --p） */
const seekStyle = computed(() => {
  const p = pct.value / 10;
  return { "--p": `${p}%`, "--b": `${Math.max(p, bufPct.value)}%` };
});
function fmt(sec: number): string {
  if (!sec || !isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function toggleMute() {
  if (!videoEl.value) return;
  if (effectiveMuted.value) {
    // 当前静音（或音量被拖到 0）：取消静音；音量为 0 时给回一半，
    // 不然"点了取消静音还是没声"（音量为 0 时静音标志本身是 false，不能简单取反）
    muted.value = false;
    if (volume.value === 0) volume.value = 0.5;
  } else {
    muted.value = true;
  }
  applyVolume();
  persistVolume();
}
function toggleFullscreen() {
  const shell = shellEl.value;
  const v = videoEl.value as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
  const d = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => void;
  };
  if (fullscreenEl()) {
    if (typeof d.exitFullscreen === "function") void Promise.resolve(d.exitFullscreen()).catch(() => {});
    else d.webkitExitFullscreen?.();
    return;
  }
  if (shell?.requestFullscreen) {
    void Promise.resolve(shell.requestFullscreen()).catch(() => {});
    return;
  }
  v?.webkitEnterFullscreen?.(); // iOS Safari：只支持 video 元素自己的全屏
}

/* ---------- 键盘快捷键（桌面/外接键盘，业界播放器标配） ---------- */
function seekBy(deltaSec: number) {
  const v = videoEl.value;
  if (!v) return;
  const dur = durSec.value || (Number.isFinite(v.duration) ? v.duration : 0);
  const target = v.currentTime + deltaSec;
  v.currentTime = Math.max(0, dur > 0 ? Math.min(dur, target) : target);
  revealControls();
}
/** 空格/K 播放暂停；←/→ ±5s；↑/↓ 音量 ±5%；M 静音；F 全屏；Esc 关浮层 */
function onKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (!shellEl.value?.isConnected) return; // 已卸载的实例不抢按键
  const t = e.target as HTMLElement | null;
  const tag = t?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t?.isContentEditable) return;
  if (e.key === "Escape") {
    if (volOpen.value || menuOpen.value) {
      e.preventDefault();
      closePopovers();
    }
    return;
  }
  if (!started.value || failed.value || !videoEl.value) return;
  // 焦点在按钮上时，空格/回车交给按钮自己的原生 click（否则会触发两次）
  if ((tag === "BUTTON" || tag === "A") && (e.key === " " || e.key === "Enter")) return;
  switch (e.key) {
    case " ":
    case "k":
    case "K":
      e.preventDefault();
      togglePlay();
      revealControls();
      break;
    case "ArrowLeft":
      e.preventDefault();
      seekBy(-5);
      break;
    case "ArrowRight":
      e.preventDefault();
      seekBy(5);
      break;
    case "ArrowUp":
      e.preventDefault();
      bumpVolume(0.05);
      break;
    case "ArrowDown":
      e.preventDefault();
      bumpVolume(-0.05);
      break;
    case "m":
    case "M":
      toggleMute();
      revealControls();
      break;
    case "f":
    case "F":
      toggleFullscreen();
      break;
  }
}

function close() {
  segSettle();
  emit("close");
}
onMounted(() => {
  document.addEventListener("fullscreenchange", syncFs);
  // 旧 Safari（16.4 前）：事件名带 webkit 前缀，两个都听
  document.addEventListener("webkitfullscreenchange", syncFs as EventListener);
  document.addEventListener("pointerdown", onDocPointerDown, true);
  document.addEventListener("enterpictureinpicture", syncPip);
  document.addEventListener("leavepictureinpicture", syncPip);
  window.addEventListener("keydown", onKeydown);
  applyVolume();
  applyRate();
});
onBeforeUnmount(() => {
  document.removeEventListener("fullscreenchange", syncFs);
  document.removeEventListener("webkitfullscreenchange", syncFs as EventListener);
  document.removeEventListener("pointerdown", onDocPointerDown, true);
  document.removeEventListener("enterpictureinpicture", syncPip);
  document.removeEventListener("leavepictureinpicture", syncPip);
  window.removeEventListener("keydown", onKeydown);
  clearHide();
  segSettle();
  videoEl.value?.pause();
});
</script>

<template>
  <div v-if="cur" ref="shellEl" class="vp" :class="{ 'vp--embedded': embedded }" @click.self="!embedded && close()">
    <BaseButton variant="plain" v-if="!embedded" class="vp-close round" aria-label="关闭视频" @click="close">
      <X class="k-ico" />
    </BaseButton>

    <div class="vp-body">
      <div class="vp-stage" :style="{ '--vp-ar': ar }">
        <video
          ref="videoEl"
          class="vp-video"
          :src="cur.src"
          :poster="cover ?? undefined"
          playsinline
          preload="metadata"
          @play="onPlay"
          @playing="waiting = false"
          @pause="onPause"
          @waiting="waiting = true"
          @canplay="waiting = false"
          @seeked="waiting = false"
          @ended="onEnded"
          @error="onError"
          @timeupdate="onTime"
          @progress="onProgress"
          @volumechange="syncVolumeFromEl"
          @loadedmetadata="onMeta"
          @click="onStageTap"
        />

        <!-- 待播态：封面 + 一个播放键，再无别的控件（不出现进度条） -->
        <BaseButton variant="plain"
          v-if="!started && !failed"
          class="vp-cover"
          :class="'tone-' + cur.tone"
          aria-label="播放视频"
          @click="togglePlay"
        >
          <span class="vp-cover__art" aria-hidden="true">
            <img v-if="cover && !coverBroken" class="vp-cover__img" :src="cover" alt="" @error="coverBroken = true" />
            <template v-else>{{ cur.emoji }}</template>
          </span>
          <span class="vp-cover__text">
            <b class="vp-cover__title">{{ cur.title }}</b>
            <small class="vp-cover__sub">{{ cur.titleZh }}</small>
            <span class="vp-cover__play">
              <Play class="k-ico" />
              <span>播放</span>
            </span>
          </span>
        </BaseButton>

        <!-- 起播/缓冲：点了播放就得有"在来了"的反馈（不挡点击，孩子仍可点画面暂停） -->
        <div v-if="waiting && !failed" class="vp-busy" aria-hidden="true">
          <span class="vp-busy__ring"></span>
        </div>

        <!-- 加载失败兜底：整个覆盖层就是重试键，孩子不用理解"刷新" -->
        <BaseButton variant="plain"
          v-if="failed"
          class="vp-error"
          aria-label="视频没加载出来，点一下再试"
          @click="retry"
        >
          <span class="vp-error__emoji" aria-hidden="true">{{ cur.emoji || "🎬" }}</span>
          <b class="vp-error__title">视频走丢了</b>
          <small class="vp-error__sub">点一下，再试一次</small>
        </BaseButton>
      </div>

      <!-- 播放态控制条：画面下方常驻（全屏时浮到画面底部）。
           失败态整个撤掉：进度/播放键此刻都没有意义，别跟兜底层抢地方 -->
      <div
        v-if="started && !failed"
        class="vp-ui"
        :class="{ 'is-held': isFs && !controlsShown }"
        @pointerdown="clearHide"
        @pointerup="scheduleHide"
      >
        <div class="vp-seek">
          <span class="vp-time">{{ fmt(curSec) }}</span>
          <BaseInput
            class="vp-range"
            type="range"
            min="0"
            max="1000"
            step="1"
            :value="pct"
            :style="seekStyle"
            aria-label="播放进度"
            @input="onSeek"
          />
          <span class="vp-time">{{ fmt(durSec) }}</span>
        </div>
        <div class="vp-controls">
          <div class="vp-transport">
            <BaseButton variant="plain" v-if="list.length > 1" class="vp-btn round" aria-label="上一个视频" @click="prev">
              <SkipBack class="k-ico" />
            </BaseButton>
            <BaseButton variant="plain" class="vp-main round" :aria-label="playing ? '暂停' : '播放'" @click="togglePlay">
              <Pause v-if="playing" class="k-ico" />
              <Play v-else class="k-ico" />
            </BaseButton>
            <BaseButton variant="plain" v-if="list.length > 1" class="vp-btn round" aria-label="下一个视频" @click="next">
              <SkipForward class="k-ico" />
            </BaseButton>
          </div>
          <div class="vp-tools">
            <!-- 设置浮层：播放速度 / 循环模式 / 画中画（小屏只放得下三枚工具键，它们收在浮层里） -->
            <div class="vp-pop-wrap">
              <BaseButton variant="plain"
                class="vp-tool vp-tool--pop round"
                :class="{ on: menuOpen }"
                aria-label="播放设置：速度与循环"
                aria-haspopup="true"
                :aria-expanded="menuOpen"
                @click="toggleMenu"
              >
                <SlidersHorizontal class="k-ico" />
              </BaseButton>
              <div v-if="menuOpen" class="vp-pop vp-pop--menu" role="group" aria-label="播放设置" @click.stop>
                <p class="vp-pop__title">播放速度</p>
                <div class="vp-opts" role="group" aria-label="播放速度">
                  <BaseButton variant="plain"
                    v-for="r in RATES"
                    :key="r"
                    class="vp-opt"
                    :class="{ on: Math.abs(rate - r) < 0.001 }"
                    :aria-pressed="Math.abs(rate - r) < 0.001"
                    @click="setRate(r)"
                  >{{ r }}×</BaseButton>
                </div>
                <template v-if="list.length > 1">
                  <p class="vp-pop__title">循环</p>
                  <div class="vp-opts" role="group" aria-label="循环模式">
                    <BaseButton variant="plain"
                      v-for="m in MODE_LIST"
                      :key="m.value"
                      class="vp-opt"
                      :class="{ on: mode === m.value }"
                      :aria-pressed="mode === m.value"
                      @click="setMode(m.value)"
                    >{{ m.label }}</BaseButton>
                  </div>
                </template>
                <BaseButton variant="plain" v-if="pipSupported" class="vp-pop__row" @click="togglePip">
                  <PictureInPicture2 class="k-ico" />
                  <span>{{ inPip ? "退出画中画" : "画中画播放" }}</span>
                </BaseButton>
              </div>
            </div>

            <!-- 音量浮层：静音 + 0~100 滑块（拖到 0 呈现静音，再拖自动解除） -->
            <div class="vp-pop-wrap">
              <BaseButton variant="plain"
                class="vp-tool vp-tool--pop round"
                :class="{ on: volOpen }"
                :aria-label="effectiveMuted ? '音量（已静音）' : `音量 ${volPct}%`"
                aria-haspopup="true"
                :aria-expanded="volOpen"
                @click="toggleVolPopover"
              >
                <component :is="volIcon" class="k-ico" />
              </BaseButton>
              <div v-if="volOpen" class="vp-pop vp-pop--vol" role="group" aria-label="音量调节" @click.stop>
                <BaseButton variant="plain" class="vp-mute round" :aria-label="effectiveMuted ? '取消静音' : '静音'" @click="toggleMute">
                  <VolumeX v-if="effectiveMuted" class="k-ico" />
                  <Volume2 v-else class="k-ico" />
                </BaseButton>
                <BaseInput
                  class="vp-range vp-range--vol"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  :value="effectiveMuted ? 0 : volPct"
                  :style="{ '--p': (effectiveMuted ? 0 : volPct) + '%' }"
                  aria-label="音量"
                  @input="onVolInput"
                />
                <span class="vp-vol-num">{{ effectiveMuted ? 0 : volPct }}</span>
              </div>
            </div>

            <BaseButton variant="plain" class="vp-tool round" :aria-label="isFs ? '退出全屏' : '全屏'" @click="toggleFullscreen">
              <Minimize v-if="isFs" class="k-ico" />
              <Maximize v-else class="k-ico" />
            </BaseButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vp {
  position: fixed;
  inset: 0;
  z-index: var(--z-mask);
  background: var(--mask-bg);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gap-s);
  padding: var(--gap-m) var(--gap-m) calc(var(--gap-m) + env(safe-area-inset-bottom));
}
.vp:fullscreen {
  background: var(--black);
  padding: 0;
  /* 全屏里绝不允许出现滚动条：画面按视口铺满，多出来的部分直接裁掉。
   * 旧版 body 高度 100% + 安全区内边距会让整层溢出 1~3px，全屏就常驻一条竖滚动条 */
  overflow: hidden;
  overscroll-behavior: none;
}
/* 全屏时退出靠控制条里的"全屏"键：右上角关闭键常驻会挡画面右上角字幕 */
.vp:fullscreen .vp-close {
  display: none;
}
/* 嵌入课程播放页：不再盖住整屏，只占内容区；关闭/标题由外层共用页头承担 */
.vp--embedded {
  position: static;
  inset: auto;
  z-index: auto;
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
  padding: 0;
  background: transparent;
  justify-content: center;
}
.vp--embedded .vp-body {
  width: min(900px, 100%);
}
/* 真全屏：画面占满，控制条浮在画面底部（占最少、且永远是深底白字） */
.vp:fullscreen .vp-body {
  width: 100%;
  height: 100%;
  justify-content: center;
  overflow: hidden;
}
.vp:fullscreen .vp-stage {
  flex: 1 1 0;
  height: auto;
  max-height: none;
  aspect-ratio: auto;
  border-radius: 0;
}
.vp:fullscreen .vp-ui {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  margin: 0;
  padding-bottom: env(safe-area-inset-bottom);
  background: var(--mask-bg);
  border-radius: 0;
}
/* 旧 Safari 前缀（16.4 前不支持无前缀 :fullscreen） */
.vp:-webkit-full-screen {
  background: var(--black);
  padding: 0;
  overflow: hidden;
  overscroll-behavior: none;
}
.vp:-webkit-full-screen .vp-close {
  display: none;
}
.vp:-webkit-full-screen .vp-body {
  width: 100%;
  height: 100%;
  justify-content: center;
}
.vp:-webkit-full-screen .vp-stage {
  flex: 1 1 0;
  height: auto;
  max-height: none;
  aspect-ratio: auto;
  border-radius: 0;
}
.vp:-webkit-full-screen .vp-ui {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  margin: 0;
  background: var(--mask-bg);
  border-radius: 0;
}
.vp-close {
  position: absolute;
  top: var(--gap-m);
  right: var(--gap-m);
  width: var(--tap-min);
  height: var(--tap-min);
  font-size: var(--fs-title);
  background: var(--mask-control);
  color: var(--mask-ink);
  z-index: 1;
}
.vp-body {
  /* 画面 + 控制条同宽一体化：控制条永远正好跨满画面那一行 */
  width: min(560px, 94vw);
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 0;
}
/* 舞台：按视频真实比例（默认 16:9）——旧版封面是 1:1 方形，一开播画面尺寸就跳变 */
.vp-stage {
  position: relative;
  width: 100%;
  aspect-ratio: var(--vp-ar, 16 / 9);
  /* 矮视口（手机横屏 ~390px 高）限高，整列不超高；fixed 浮层超高会两头裁切 */
  max-height: min(58vh, calc(100dvh - 300px));
  border-radius: var(--radius-s);
  overflow: hidden;
  background: var(--black); /* 信箱底：tokens 里 --black 的既定用途 */
}
.vp-video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: var(--black);
}
/* 待播封面：左图右字 + 一枚大播放键（孩子不用找按钮）。
 * 行高必须锁成 cover 自身高度（absolute inset:0，高度确定）：行高 auto 时
 * 封面图按自然尺寸渲染（~300px），max-height:100% 的解析链断了——图溢出舞台、
 * 播放键被挤出可点范围（横屏实测播放键整个在舞台外） */
.vp-cover {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: minmax(0, 38%) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  align-items: center;
  gap: var(--gap-s);
  padding: var(--gap-s) var(--gap-m);
  border: 0;
  border-radius: 0;
  box-shadow: none;
  text-align: left;
  color: var(--on-tone);
}
.vp-cover__art {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  font-size: clamp(40px, 16vw, 88px);
  line-height: 1;
  filter: drop-shadow(0 4px 8px var(--mask-bg));
}
.vp-cover__img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.vp-cover__text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
}
.vp-cover__title {
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
  line-height: 1.15;
  text-shadow: var(--tone-ink-shadow);
  /* 最长的一课标题两行内收住，不把播放键挤出画面 */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.vp-cover__sub {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  opacity: 0.9;
  text-shadow: var(--tone-ink-shadow);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
/* 主播放键：宽胶囊（图标 + 「播放」），比裸三角更好认，也更好按 */
.vp-cover__play {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: calc(var(--tap-min) + 40px);
  height: calc(var(--tap-min) + 8px);
  margin-top: var(--gap-s);
  padding: 0 var(--gap-m);
  border-radius: var(--radius-pill);
  background: var(--brand-grad);
  box-shadow: var(--shadow-chip);
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  color: var(--on-tone);
}
/* 手机矮横屏（≤480 高）：舞台只剩 ~90px，左图右文的信息组装不下——
 * 降级为「封面铺满 + 一枚居中播放胶囊」；课程图由 video 的 poster 铺满（contain），
 * 标题交给页头（磨耳朵页头本来就有课程名，唱歌页同理）。
 * 注意 play 键是 __text 的子元素：只藏标题/中文，__text 保留为透明容器。 */
@media (max-height: 480px) {
  .vp-cover {
    display: block;
    padding: 0;
  }
  .vp-cover__art,
  .vp-cover__title,
  .vp-cover__sub {
    display: none;
  }
  .vp-cover__text {
    display: contents;
  }
  .vp-cover__play {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    margin-top: 0;
    min-width: calc(var(--tap-min) + 24px);
    height: var(--tap-min);
  }
}
/* 缓冲转圈：不挡点击（点画面仍可暂停），只在画面上冒出来 */
.vp-busy {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.vp-busy__ring {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 4px solid var(--mask-control);
  border-top-color: var(--brand);
  animation: vp-spin 0.9s linear infinite;
}
/* 失败兜底：整个覆盖层就是重试键（黑底大字，孩子不用理解"刷新"） */
.vp-error {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gap-xs);
  border: 0;
  border-radius: 0;
  background: var(--black);
  color: var(--mask-ink);
  padding: var(--gap-m);
}
.vp-error__emoji {
  font-size: clamp(44px, 12vw, 72px);
  line-height: 1;
}
.vp-error__title {
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
}
.vp-error__sub {
  margin-top: var(--gap-xs);
  padding: 8px var(--gap-m);
  border-radius: var(--radius-pill);
  background: var(--brand-grad);
  color: var(--on-tone);
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  box-shadow: var(--shadow-chip);
}
/* 控制区：深色圆角卡，常驻在画面下方——不遮画面，按钮也不用跟亮的画面抢对比度 */
.vp-ui {
  display: flex;
  flex-direction: column;
  gap: var(--gap-xs);
  width: 100%;
  margin-top: var(--gap-s);
  padding: var(--gap-s) var(--gap-m);
  border-radius: var(--radius-s);
  background: var(--mask-bg);
  transition: opacity 0.25s ease, transform 0.25s ease;
}
/* 全屏沉浸：播放中静置 3 秒后控制条整体下移淡出，点画面再唤出
 * （is-held 只在真全屏时才可能挂上，窗口态永远常驻） */
.vp-ui.is-held {
  opacity: 0;
  transform: translateY(100%);
  pointer-events: none;
}
/* 手机矮横屏（≤480 高）：两行控制条（进度行 + transport 行 ≈122px）会把画面
 * 整个挤没（stage 被 flex 压到 0，实测 844×390 画面消失）。横屏的行业标准
 * 是单行播放器：进度+时间+全部键合并一行，控制区 ~48px，画面保得住。
 * display:contents 把嵌套结构打散重排为平铺一行，DOM 与竖屏完全一致。 */
@media (max-height: 480px) {
  .vp-ui {
    flex-direction: row;
    align-items: center;
    gap: var(--gap-s);
    padding: var(--gap-xs) var(--gap-m);
  }
  .vp-seek,
  .vp-controls,
  .vp-transport,
  .vp-tools {
    display: contents;
  }
  .vp-time {
    min-width: 2.5em;
    font-size: var(--fs-small);
  }
  /* 嵌入磨耳朵页：页头+tabs+底导航吃掉 ~210px，常规「画面+控制条」两块竖排
   * 怎么排都会把画面挤没（flex 收缩实测把 stage 压到 31px）。矮横屏复用真全屏
   * 的浮层形态：画面拿满内容区，单行控制条浮在画面底部（深底白字不遮主体）。
   * 仅对 embedded 生效——唱歌页的容器高度不受 flex 约束，走默认布局。 */
  .vp--embedded .vp-body {
    position: relative;
    height: 100%;
  }
  .vp--embedded .vp-stage {
    flex: 1 1 0;
    max-height: none;
    min-height: 120px;
  }
  .vp--embedded .vp-ui {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    margin-top: 0;
    border-radius: 0 0 var(--radius-s) var(--radius-s);
    padding: var(--gap-xs) var(--gap-m);
  }
  /* 浮层：横屏高度只有画面那么高——菜单摊成横向胶囊（可换行），不往上顶出画面 */
  .vp-pop--menu {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    min-width: 0;
    width: max-content;
    max-width: min(72vw, 520px);
  }
  .vp-pop__title {
    padding-left: 0;
  }
  /* 矮舞台的失败兜底：竖排三行装不下（实测被裁掉下半截）——行内化成
     「🐻 视频走丢了 [点一下，再试一次]」一行，整体仍居中 */
  .vp-error {
    flex-direction: row;
    gap: var(--gap-s);
  }
  .vp-error__emoji {
    font-size: 30px;
  }
  .vp-error__title {
    font-size: var(--fs-body);
  }
  .vp-error__sub {
    margin-top: 0;
    padding: 6px var(--gap-m);
  }
}
.vp-seek {
  display: flex;
  align-items: center;
  gap: var(--gap-s);
}
.vp-time {
  font-size: var(--fs-small);
  font-variant-numeric: tabular-nums;
  color: var(--mask-ink);
  min-width: 3em;
  text-align: center;
}
/* 进度条：显式轨道 + 大拇指（与音频播放页同一套滑块语言） */
.vp-range {
  flex: 1;
  height: var(--slider-thumb);
  appearance: none;
  -webkit-appearance: none;
  background: transparent;
  cursor: pointer;
}
.vp-range::-webkit-slider-runnable-track {
  height: var(--gap-xs);
  border-radius: var(--radius-pill);
  /* 三段轨道：已播（品牌色）→ 已缓冲（浅一档）→ 未缓冲（底色）。
   * --b 缺省回退到 --p（音量滑块没有缓冲段）。 */
  background: linear-gradient(
    90deg,
    var(--brand) 0 var(--p),
    color-mix(in srgb, var(--mask-ink) 30%, var(--mask-control)) var(--p) var(--b, var(--p)),
    var(--mask-control) var(--b, var(--p)) 100%
  );
}
.vp-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: var(--slider-thumb);
  height: var(--slider-thumb);
  margin-top: calc((var(--gap-xs) - var(--slider-thumb)) / 2);
  border: 3px solid var(--black);
  border-radius: var(--radius-pill);
  background: var(--brand);
  box-shadow: var(--shadow-soft);
}
.vp-range::-moz-range-track {
  height: var(--gap-xs);
  border-radius: var(--radius-pill);
  background: var(--mask-control);
}
.vp-range::-moz-range-progress {
  height: var(--gap-xs);
  border-radius: var(--radius-pill);
  background: var(--brand);
}
.vp-range::-moz-range-thumb {
  width: var(--slider-thumb);
  height: var(--slider-thumb);
  border: 3px solid var(--black);
  border-radius: var(--radius-pill);
  background: var(--brand);
}
/* 主控制居中；次级键靠右、无底色，只在需要时出现（不跟主键抢视线） */
.vp-controls {
  /* 三列网格：主控键落在正中，次级键贴右——加不加次级键都不会把主键挤偏 */
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: var(--gap-xs);
}
.vp-transport {
  grid-column: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap-xs);
}
.vp-tools {
  grid-column: 3;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--gap-xs);
}
/* ---------- 工具浮层（设置 / 音量）：挂在各自触发键上方 ---------- */
.vp-pop-wrap {
  position: relative;
  display: flex;
  align-items: center;
}
.vp-tool--pop.on {
  background: var(--mask-control);
  color: var(--mask-ink);
}
.vp-pop {
  position: absolute;
  right: 0;
  bottom: calc(100% + var(--gap-s));
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: var(--gap-xs);
  padding: var(--gap-s);
  border: 1px solid var(--mask-control);
  border-radius: var(--radius-s);
  background: var(--black);
  color: var(--mask-ink);
  box-shadow: var(--shadow-float);
}
.vp-pop--menu {
  min-width: 196px;
}
.vp-pop--vol {
  flex-direction: row;
  align-items: center;
  gap: var(--gap-s);
  padding: var(--gap-xs) var(--gap-s);
}
.vp-pop__title {
  margin: 0;
  padding-left: 2px;
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--mask-ink-soft);
  white-space: nowrap;
}
.vp-opts {
  display: flex;
  gap: var(--gap-xs);
}
/* 设置项胶囊（家长向次级功能，不抢孩子的主控制键）：高 40px 高于可点下限 */
.vp-opt {
  min-height: 40px;
  padding: 0 var(--gap-s);
  border-radius: var(--radius-pill);
  background: var(--mask-control);
  color: var(--mask-ink);
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  white-space: nowrap;
}
.vp-opt.on {
  background: var(--brand);
  color: var(--on-tone);
}
.vp-pop__row {
  display: flex;
  align-items: center;
  gap: var(--gap-xs);
  min-height: 40px;
  padding: 0 var(--gap-s);
  border-radius: var(--radius-pill);
  background: var(--mask-control);
  color: var(--mask-ink);
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
}
.vp-mute {
  width: 40px;
  height: 40px;
  font-size: var(--fs-body);
  background: transparent;
  color: var(--mask-ink);
}
.vp-vol-num {
  min-width: 2.2em;
  text-align: right;
  font-size: var(--fs-small);
  font-variant-numeric: tabular-nums;
  color: var(--mask-ink);
}
.vp-range--vol {
  width: 100px;
  flex: none;
}
.vp-btn {
  width: var(--tap-min);
  height: var(--tap-min);
  font-size: var(--fs-title);
  background: var(--mask-control);
  color: var(--mask-ink);
}
.vp-tool {
  width: var(--tap-min);
  height: var(--tap-min);
  font-size: var(--fs-title);
  background: transparent;
  color: var(--mask-ink-soft);
}
.vp-main {
  width: calc(var(--tap-min) + 8px);
  height: calc(var(--tap-min) + 8px);
  font-size: calc(var(--fs-title) + 4px);
  background: var(--brand);
  color: var(--on-tone);
}
@keyframes vp-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .vp-busy__ring {
    animation: none;
  }
}
</style>
