<script setup lang="ts">
/**
 * 磨耳朵（/listen）：先选课，再进课程播放页。
 *
 * 2026-11 信息架构改造（用户确认）：
 *  · 首页不再按「歌曲 / 视频 / 词句」分三个 tab —— 这三种是同一课的消费方式，
 *    不是三门内容。首页只留课程列表，点课后进同一个播放页。
 *  · 播放页共用一行课程标题（封面 + 课名 + 进度），下面才是「歌曲 / 视频 / 词句」
 *    分段切换；切换不换课，默认落在歌曲。
 *  · 歌曲仍由全局 player store 持有，跨 tab 续播；但播放队列收窄到当前课程，
 *    上一首/下一首不再串到别的课。
 *  · 视频 / 词句播放器改为 embedded 模式：不再各自铺一层浮层和关闭按钮，
 *    共用播放页的页头与模式切换。
 *
 * 历史（2026-10 播放页）：歌词卡拉 OK、当前行自动跟随、歌曲模式单键三档循环；
 * 2026-10-17 起播放页不再隐藏底部导航（下边界抬到底栏之上，底栏常显）。
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import { useRouter } from "vue-router";
import { lessons, type Lesson } from "../../data/lessons";
import { extraSongs, isExtraSongId, type ExtraSong } from "../../data/songs";
import { useProgressStore } from "../../stores/progress";
import { emojiCoverUrl } from "../../utils/emojiCover";
import { trackCover } from "../../utils/trackCover";
import { usePlayerStore, extraSongIndices } from "../../stores/player";
import { useLrc, activeLrcIndex, mapLrcToLyrics } from "../../composables/useLrc";
import { hapticTap } from "../../services/haptics";
import { speak, speakZh } from "../../services/speech";
import BaseInput from "../../components/ui/BaseInput.vue";
import {
  Play, Pause, ChevronDown, ListMusic, Music, Film, SkipBack, SkipForward,
  Repeat, Repeat1, Shuffle, BookOpen,
} from "@lucide/vue";
import BaseDrawer from "../../components/ui/BaseDrawer.vue";
import BaseSegmentedTabs from "../../components/ui/BaseSegmentedTabs.vue";
import BaseEmojiTile from "../../components/ui/BaseEmojiTile.vue";
import BaseEntryRow from "../../components/ui/BaseEntryRow.vue";
import BaseSpeakWave from "../../components/ui/BaseSpeakWave.vue";
import VideoPlayer, { type VideoItem } from "../../components/listen/VideoPlayer.vue";
import LessonClipPlayer from "../../components/listen/LessonClipPlayer.vue";
import type { ListenSubTab } from "../../types";
import BaseButton from "../../components/ui/BaseButton.vue";

const player = usePlayerStore();
const progStore = useProgressStore();
const router = useRouter();

/* ---------- 播放模式：单按钮三档循环（随机 → 列表循环 → 单曲循环 → 随机） ---------- */
const modeIcon = computed(() => {
  if (player.shuffleOn) return Shuffle;
  return player.repeatMode === "one" ? Repeat1 : Repeat;
});
const modeLabel = computed(() => {
  if (player.shuffleOn) return "随机";
  return player.repeatMode === "one" ? "单曲循环" : "列表循环";
});

/* ---------- 播放页的歌词（卡拉 OK，整篇可滚动） ---------- */
const lrcLines = useLrc(computed(() => player.currentSong?.src ?? null));
const lrcMap = computed(() => {
  const lrc = lrcLines.value;
  if (!lrc) return null;
  return mapLrcToLyrics(lrc, player.currentLyrics);
});

/** 当前唱到第几行（0 起；-1 = 这首没有歌词 / 还没开唱） */
const activeLine = computed(() => {
  const map = lrcMap.value;
  if (map && player.duration > 0) {
    const k = activeLrcIndex(lrcLines.value ?? [], player.progress * player.duration);
    return k < 0 ? -1 : map[k];
  }
  const n = player.currentLyrics.length;
  if (!n) return -1;
  return Math.min(n - 1, Math.max(0, Math.round(player.progress * n)));
});

/* ===== 整篇歌词滚动 =====
 * 完整歌词列表 + 当前行高亮 + 自动滚动跟随；家长手动滚动后 3 秒内
 * 不自动抢滚动（看完想看的那段，歌词自己"回来"）。 */
const lyricsEl = ref<HTMLElement | null>(null);
const userScrolling = ref(false);
let userScrollTimer = 0;
let programmaticScrolls = 0;

function followActiveLine() {
  const box = lyricsEl.value;
  if (!box || activeLine.value < 0) return;
  const line = box.querySelector<HTMLElement>(`.pl-line[data-line="${activeLine.value}"]`);
  if (!line) return;
  const target = line.offsetTop - box.clientHeight / 2 + line.offsetHeight / 2;
  if (Math.abs(box.scrollTop - target) < 4) return;
  programmaticScrolls++;
  box.scrollTo({ top: target, behavior: "smooth" });
  window.setTimeout(() => (programmaticScrolls = Math.max(0, programmaticScrolls - 1)), 700);
}

function onLyricsScroll() {
  if (programmaticScrolls > 0) return;
  userScrolling.value = true;
  clearTimeout(userScrollTimer);
  userScrollTimer = window.setTimeout(() => (userScrolling.value = false), 3000);
}

watch(activeLine, () => {
  if (!userScrolling.value) followActiveLine();
});
watch(
  () => player.currentSong?.id,
  () => {
    userScrolling.value = false;
    nextTick(followActiveLine);
  }
);

/* ---------- 课程播放页：共用标题 + 页内模式切换 ---------- */
type PlayerMode = ListenSubTab;

/** 模式定义提到 setup 顶层，避免每次渲染新建数组导致子组件 props 反复 diff */
const MODE_TABS = [
  { value: "songs", label: "歌曲", icon: Music },
  { value: "videos", label: "视频", icon: Film },
  { value: "clips", label: "词句", icon: BookOpen },
];
/** 切形态时念形态名（孩子听到自己去哪；speakZh 自带音效开关与音乐门） */
const MODE_LABEL: Record<PlayerMode, string> = { songs: "歌曲", videos: "视频", clips: "词句" };

/** 磨耳朵首页的课程行：素材未到（song.pending）的课不进歌单，避免点进去是空播放器 */
const listenLessons = computed(() => lessons.filter((l) => !l.song.pending));

const activeLesson = ref<Lesson | null>(null);
/** 纯听儿歌：activeLesson 为空时，播放页靠它提供页头（没有课时、只有歌曲） */
const activeSong = ref<ExtraSong | null>(null);

/* ---------- 纯听儿歌歌单（无课时词表，只有音频） ---------- */
const extraEntries = computed(() => {
  const idx = extraSongIndices();
  return extraSongs.map((song, i) => ({ song, index: idx[i] }));
});
function openExtraSong(song: ExtraSong, index: number) {
  hapticTap();
  void speak(song.title, { ttsOnly: true });
  activeLesson.value = null;
  activeSong.value = song;
  mode.value = "songs";
  songWasPlaying.value = false;
  // 队列收窄到整张儿歌歌单：上一首/下一首只在歌单内转，不串进课程歌曲
  player.setQueue(extraSongIndices());
  player.openLyrics(index);
}
const mode = ref<PlayerMode>("songs");
const showPlaylist = ref(false);
/** 离开歌曲模式前是否在播：切回歌曲时恢复，切走时先暂停，避免两路声音叠在一起 */
const songWasPlaying = ref(false);

/** 当前课在全局 SONG_LIST 里的曲目（多轨课会展开成多条） */
function songEntriesFor(l: Lesson | null) {
  if (!l) return [];
  return player.SONG_LIST
    .map((song, index) => ({ song, index }))
    .filter(({ song }) => song.id === l.id || song.id.startsWith(`${l.id}-t`));
}
function songIndicesFor(l: Lesson | null) {
  return songEntriesFor(l).map((e) => e.index);
}
const courseSongs = computed(() => songEntriesFor(activeLesson.value));

function lessonForSongId(id: string | undefined): Lesson | null {
  if (!id) return null;
  const lid = id.replace(/-t\d+$/, "");
  return lessons.find((l) => l.id === lid) ?? null;
}

/** 把播放页落到当前歌所属的课程（从别的 tab 回到磨耳朵时也走这里）。
 *  2026-11-13 课程级口径：不再把播放队列锁进单课——循环/下一首都走全站
 *  SONG_LIST（跨课连续磨），页头靠 currentSong watcher 跟着歌走。 */
function adoptCurrentSong() {
  const s = player.currentSong;
  if (!s) return;
  const l = lessonForSongId(s.id);
  if (l) {
    activeLesson.value = l;
    activeSong.value = null;
    mode.value = "songs";
    syncSongQueue();
    return;
  }
  const extra = extraSongs.find((x) => x.id === s.id);
  if (extra) {
    activeLesson.value = null;
    activeSong.value = extra;
    mode.value = "songs";
    player.setQueue(extraSongIndices());
  }
}

/* ---------- 循环范围：本课 / 全部课（2026-12-12） ----------
 * 「歌曲 / 视频 / 词句」三种形态共用页头这一个开关：家长设一次，三种都按同一范围循环。
 * 为什么要提到页面级：视频那版曾把"全部课程循环"做进播放器内部，结果歌曲和词句
 * 还是各说各话（词句一直是跨课流、歌曲一直被锁在本课），模型没法解释。
 * 默认「本课」：磨耳朵是点某一课进来的，跨课必须先被显式打开——
 * 否则就会重演 11-16 那次"我点的是这节课，播着播着自己跑到别的课"的视频走丢。 */
type ListenScope = "lesson" | "all";
const SCOPE_KEY = "kc-listen-scope";
function loadScope(): ListenScope {
  try {
    return localStorage.getItem(SCOPE_KEY) === "all" ? "all" : "lesson";
  } catch {
    return "lesson";
  }
}
const scope = ref<ListenScope>(loadScope());
const scopeLabel = computed(() => (scope.value === "all" ? "全部课" : "本课"));
/** 词句播放器的课序池：本课 = 只有这一课；全部课 = 所有素材已就位的课 */
const scopeLessons = computed<Lesson[]>(() =>
  scope.value === "all" ? listenLessons.value : activeLesson.value ? [activeLesson.value] : [],
);
/** 全站「课程歌」索引（不含纯听儿歌：那是另一张歌单，不该混进课程循环） */
const allCourseSongIndices = computed(() =>
  player.SONG_LIST.slice(0, Math.max(0, player.SONG_LIST.length - extraSongs.length)).map((_, i) => i),
);
/** 把歌曲队列同步到当前范围（纯听儿歌固定在自己的歌单里，不受范围影响） */
function syncSongQueue() {
  if (activeSong.value) {
    player.setQueue(extraSongIndices());
    return;
  }
  if (!activeLesson.value) return;
  player.setQueue(
    scope.value === "all" ? allCourseSongIndices.value : songIndicesFor(activeLesson.value),
  );
}
function toggleScope() {
  const next: ListenScope = scope.value === "all" ? "lesson" : "all";
  hapticTap();
  scope.value = next;
  try {
    localStorage.setItem(SCOPE_KEY, next);
  } catch {
    /* 隐私模式写不了就跳过 */
  }
  speakZh(next === "all" ? "现在所有课程一起循环" : "只循环这一课");
  syncSongQueue();
  // 词句列表整份换了：重挂回当前课的第一句，别停在一个已经被移出列表的下标上
  if (mode.value === "clips") clipsEpoch.value++;
}

function openCourse(l: Lesson) {
  hapticTap();
  // 点读口径（关卡卡同款）：先念课名再进——孩子听到自己点的是哪门课
  void speak(l.title, { ttsOnly: true });
  activeLesson.value = l;
  activeSong.value = null;
  mode.value = "songs";
  songWasPlaying.value = false;
  const indices = songIndicesFor(l);
  if (!indices.length) return;
  const start = indices.includes(player.currentIdx) ? player.currentIdx : indices[0];
  // 队列跟着页头的循环范围走：本课 = 只在这节课里转，全部课 = 整站课程歌连播
  syncSongQueue();
  player.openLyrics(start);
}

function closePlayer() {
  hapticTap();
  player.closeLyrics();
  player.clearQueue();
  activeLesson.value = null;
  activeSong.value = null;
  mode.value = "songs";
  showPlaylist.value = false;
}

function switchMode(next: PlayerMode) {
  if (next === mode.value || !activeLesson.value) return;
  hapticTap();
  speakZh(MODE_LABEL[next]);
  if (mode.value === "songs") {
    songWasPlaying.value = player.playing;
    if (player.playing) player.togglePlay();
    player.closeLyrics();
  }
  if (next === "songs") {
    const indices = songIndicesFor(activeLesson.value);
    const pool = scope.value === "all" ? allCourseSongIndices.value : indices;
    syncSongQueue();
    const start = pool.includes(player.currentIdx) ? player.currentIdx : indices[0];
    if (start !== undefined) player.openLyrics(start);
    if (songWasPlaying.value && !player.playing) player.togglePlay();
  }
  // 主动进入（含换课进入）时 epoch+1 重挂，落到当前课的起点：
  // 视频只在「全部课程循环」下才跨课推进，词句永远是跨课流
  if (next === "videos") videoEpoch.value++;
  if (next === "clips") clipsEpoch.value++;
  mode.value = next;
}

function playTrack(index: number) {
  hapticTap();
  mode.value = "songs";
  songWasPlaying.value = true;
  player.playSong(index);
  showPlaylist.value = false;
}

/** 当前歌所属课时 id（「去这一课」）；纯听儿歌没有课时 → null，按钮隐藏 */
const currentLessonId = computed(() => lessonForSongId(player.currentSong?.id)?.id ?? null);
function goCurrentLesson() {
  hapticTap();
  speakZh("去看看这一课");
  const lid = currentLessonId.value;
  if (lid) router.push(`/course/${lid}`);
}

/* ---------- 视频 / 词句：跨课程连续流（2026-11-13 课程级口径） ----------
 * 循环与上一/下一都在全部课程的池上转，播完一课自动续到下一课；
 * 页头（activeLesson）由播放器的 change 事件跟随落到当前内容所属课程。
 * videoEpoch/clipsEpoch 只在「用户主动进入该形态」时 +1 重挂（起点=当前课），
 * 跨课推进不改 epoch——组件不重挂，播放不中断。 */
function videosOf(l: Lesson): VideoItem[] {
  const first = l.song.video
    ? [{
        id: l.id, title: l.song.title || l.title, titleZh: l.titleZh, emoji: l.emoji,
        tone: l.tone ?? "blue", src: l.song.video,
      }]
    : [];
  const extras = (l.song.tracks || [])
    .filter((t) => t.video)
    .map((t, i) => {
      const cover = trackCover(t.group, l.emoji, l.tone ?? "blue");
      return {
        id: `${l.id}-t${i + 2}`,
        title: t.title,
        titleZh: t.titleZh || l.titleZh,
        emoji: cover.emoji,
        tone: cover.tone,
        src: t.video!,
      };
    });
  return [...first, ...extras];
}
/* ---------- 视频：默认只播本课，可选择「全部课程循环」 ----------
 * 2026-11-16 曾把视频池收窄到只装本课：原先 7 课 8 条视频汇成全局池，
 * 列表循环播完会 next() 到下一课的片子，change 再把页头落过去——用户看到的就是
 * "我点的是这节课，播着播着自己跑到别的课去了"（视频走丢）。
 * 2026-12-09 用户要"磨耳朵就该能一直循环放"，做法是把那件事变成**显式开关**：
 * 默认仍是本课循环（page 头不动），播放器里的循环键多一档「全部课程循环」，
 * 打开后跨课连播、页头跟着走——这时候跳课是用户要的，不再是走丢。
 * videoEpoch 仍保留：用户再次切进「视频」时重挂，回到本课第一条。 */
const videoList = computed(() => (activeLesson.value ? videosOf(activeLesson.value) : []));
/** 全站视频池（按磨耳朵首页的课序展平）：只有"全部课程循环"这一档会用到 */
const videoPool = computed(() => listenLessons.value.flatMap((l) => videosOf(l)));
const videoEpoch = ref(0);
const clipsEpoch = ref(0);
/** 视频播到别的课时，页头跟着落到那门课（池子里 item.id 就是课 id / 课id-t2） */
function onVideoChange(_index: number, item?: VideoItem) {
  const l = lessonForSongId(item?.id);
  if (l && l.id !== activeLesson.value?.id) activeLesson.value = l;
}
function onClipChange(lessonId: string) {
  const l = lessons.find((x) => x.id === lessonId);
  if (l) activeLesson.value = l;
}

const lessonMeta = computed(() => {
  const l = activeLesson.value;
  if (!l) return "";
  // 页头这颗胶囊（本课/全部课）占掉约 50px，副标题得留够余量：用短词而不是
  // 「N 个单词 · M 句亲子口语」，否则手机宽度下会被省略号切在"亲子…"上
  return `${l.words.length} 词 · ${l.phrases.length} 句口语`;
});
const currentTrackTitle = computed(() => player.currentSong?.title ?? activeLesson.value?.song.title ?? "");
const currentTrackSub = computed(() => player.currentSong?.titleZh ?? activeLesson.value?.titleZh ?? "");

/* ---------- 播放页页头：课时尾部（有课时）/ 纯听儿歌（无课时）共用一套 ---------- */
const inExtraMode = computed(() => !activeLesson.value && !!activeSong.value);
const headEmoji = computed(() => activeLesson.value?.emoji ?? activeSong.value?.emoji ?? "🎵");
const headTone = computed(() => activeLesson.value?.tone ?? (activeSong.value?.tone as Lesson["tone"] | undefined) ?? "blue");
const headTitle = computed(() => activeLesson.value?.title ?? activeSong.value?.title ?? "");
const headSub = computed(() => {
  if (activeLesson.value) return `${activeLesson.value.titleZh} · ${lessonMeta.value}`;
  if (activeSong.value) return `${activeSong.value.titleZh} · 儿歌歌单`;
  return "";
});
/** 纯听儿歌只有「歌曲」一种形态，不显示视频/词句分段（没有词句可播） */
const modeTabs = computed(() => (inExtraMode.value ? MODE_TABS.filter((t) => t.value === "songs") : MODE_TABS));
/** 播放列表抽屉：课时用本课曲目，纯听用整张儿歌歌单 */
const playlistEntries = computed(() =>
  inExtraMode.value ? extraEntries.value : courseSongs.value,
);

onMounted(() => {
  void progStore.syncFromServer();
  // 从其他 tab 切回来时，有加载过的歌就直接落到正在播的课程播放页（2026-11-08 惯例）。
  // 只展开不重播：同曲 openLyrics 不会重置 audio.src。
  if (player.currentIdx >= 0) {
    adoptCurrentSong();
    if (!player.nowPlaying) player.nowPlaying = true;
    nextTick(followActiveLine);
  }
});

/** 全局 store 被其它入口打开时，同步当前课程（不让播放页停在上一课） */
watch(
  () => player.nowPlaying,
  (on) => {
    if (on && player.currentSong) adoptCurrentSong();
  }
);

/** 歌推进（课时内切轨 / 纯听儿歌歌单）→ 页头跟着歌走 */
watch(
  () => player.currentSong?.id,
  (id) => {
    if (mode.value !== "songs") return;
    if (!id) return;
    if (isExtraSongId(id)) {
      if (!inExtraMode.value) adoptCurrentSong();
      return;
    }
    if (!activeLesson.value) adoptCurrentSong();
    else {
      const l = lessonForSongId(id);
      if (l && l.id !== activeLesson.value.id) activeLesson.value = l;
    }
  }
);

onBeforeUnmount(() => {
  clearTimeout(userScrollTimer);
  player.clearQueue();
});
</script>

<template>
  <div class="listen view">
    <!-- ===== 课程播放页：共用页头 + 页内模式切换 =====
         一屏三问：这一课是什么 → 现在用哪种方式磨 → 播到哪 / 我要干嘛。 -->
    <Transition name="lyrics">
      <div v-if="activeLesson || activeSong" class="player">
        <div class="lp-head">
          <BaseButton variant="plain" class="pl-chip round" aria-label="收起播放页" @click="closePlayer">
            <ChevronDown class="k-ico" />
          </BaseButton>
          <span class="lp-course">
            <span class="lp-cover"><BaseEmojiTile :emoji="headEmoji" :tone="headTone" /></span>
            <span class="lp-course-text">
              <span class="lp-title">{{ headTitle }}</span>
              <span class="lp-sub">{{ headSub }}</span>
            </span>
          </span>
          <span class="lp-head-actions">
            <!-- 循环范围：本课 / 全部课，歌曲/视频/词句共用（家长设一次就够） -->
            <BaseButton variant="plain"
              v-if="!inExtraMode"
              class="pl-scope"
              :class="{ on: scope === 'all' }"
              :aria-label="`循环范围：${scopeLabel}，点一下换成${scope === 'all' ? '本课' : '全部课'}`"
              :title="`循环范围：${scopeLabel}`"
              @click="toggleScope"
            >
              <Repeat class="k-ico" />
              <span>{{ scopeLabel }}</span>
            </BaseButton>
            <BaseButton variant="plain"
              v-if="currentLessonId"
              class="pl-chip round"
              aria-label="去这一课"
              title="去这一课"
              @click="goCurrentLesson"
            >
              <BookOpen class="k-ico" />
            </BaseButton>
            <BaseButton variant="plain"
              v-if="mode === 'songs' && playlistEntries.length > 1"
              class="pl-chip round"
              aria-label="打开播放列表"
              @click="showPlaylist = true"
            >
              <ListMusic class="k-ico" />
            </BaseButton>
          </span>
        </div>

        <div v-if="modeTabs.length > 1" class="lp-tabs">
          <BaseSegmentedTabs
            :model-value="mode"
            :items="modeTabs"
            @update:model-value="(v: string) => switchMode(v as PlayerMode)"
          />
        </div>

        <!-- 歌曲：宽屏左侧当前曲目 / 右侧整篇歌词；手机只留歌词，把高度让给内容 -->
        <template v-if="mode === 'songs'">
          <div class="lp-song">
            <div class="lp-art">
              <BaseEmojiTile :emoji="player.currentSong?.emoji ?? headEmoji" :tone="player.currentSong?.tone ?? headTone" size="xl" />
              <p class="lp-art-title">{{ currentTrackTitle }}</p>
              <p class="lp-art-sub">{{ currentTrackSub }}</p>
            </div>

            <div class="pl-lyrics" ref="lyricsEl" @scroll.passive="onLyricsScroll">
              <div class="pl-lines">
                <template v-if="player.currentLyrics.length">
                  <p
                    v-for="(line, i) in player.currentLyrics"
                    :key="i"
                    class="pl-line"
                    :class="{ on: i === activeLine }"
                    :data-line="i"
                  >{{ line }}<span v-if="player.currentLyricsZh[i]" class="pl-zh">{{ player.currentLyricsZh[i] }}</span></p>
                </template>
                <!-- 纯听儿歌是多首小曲串成的合集，没有可信的逐句歌词：
                     与其硬塞标准版歌词（对不上音频），不如老实说"跟着哼"。 -->
                <div v-else class="pl-empty">
                  <p class="pl-empty-emoji">🎵</p>
                  <p class="pl-empty-tip">这首歌没有逐句歌词</p>
                  <p class="pl-empty-sub">跟着节奏一起哼，听整首就好</p>
                </div>
              </div>
            </div>
          </div>

          <div class="pl-transport">
            <BaseButton variant="plain" class="pl-mode on" :aria-label="`播放模式：${modeLabel}，点击切换`" @click="player.cycleMode()">
              <component :is="modeIcon" class="k-ico" />
              <span class="pl-mode-label">{{ modeLabel }}</span>
            </BaseButton>
            <span class="pl-transport-gap" aria-hidden="true" />
            <BaseButton variant="plain" class="pl-side round" aria-label="上一首" @click="player.prev()">
              <SkipBack class="k-ico" />
            </BaseButton>
            <BaseButton variant="plain" class="pl-main round" :aria-label="player.playing ? '暂停' : '播放'" @click="player.togglePlay()">
              <Pause v-if="player.playing" class="k-ico" /><Play v-else class="k-ico" />
            </BaseButton>
            <BaseButton variant="plain" class="pl-side round" aria-label="下一首" @click="player.next()">
              <SkipForward class="k-ico" />
            </BaseButton>
          </div>

          <div class="pl-progress-row">
            <span class="pl-time">{{ player.formatTime(player.progress * player.duration) }}</span>
            <BaseInput class="pl-progress" type="range" aria-label="播放进度"
              :style="{ '--p': Math.round(player.progress * 100) + '%' }"
              :value="Math.round(player.progress * 100)" @input="player.seek" min="0" max="100" />
            <span class="pl-time">{{ player.formatTime(player.duration) }}</span>
          </div>
        </template>

        <!-- 视频：默认只播本课（播完在本课内循环），循环键可切到「全部课程循环」跨课连播 -->
        <div v-else-if="mode === 'videos'" class="lp-media">
          <VideoPlayer
            v-if="videoList.length"
            :key="videoEpoch"
            :videos="videoList"
            :pool="videoPool"
            :scope="scope"
            embedded
            @change="onVideoChange"
          />
          <div v-else class="lp-empty">
            <BaseEmojiTile :emoji="headEmoji" :tone="headTone" size="xl" />
            <p class="lp-empty-title">还没有课程视频</p>
            <p class="lp-empty-sub">先听歌曲，或者切到词句跟读吧</p>
          </div>
        </div>

        <!-- 词句：跨课程连续流（逐课 词→句 衔接），共用页头随 change 落到新课程 -->
        <div v-else class="lp-media lp-clips">
          <LessonClipPlayer
            :key="clipsEpoch"
            :lessons="scopeLessons"
            :start-lesson-id="activeLesson?.id ?? ''"
            embedded
            @change="onClipChange"
          />
        </div>
      </div>
    </Transition>

    <!-- ===== 磨耳朵首页：只按课程列，格式入口不在这里 =====
         纯听儿歌也有自己的播放页（activeSong），所以两者都不在时才显示首页 —
         只判断 activeLesson 会让首页留在播放页底下透出来。 -->
    <template v-if="!activeLesson && !activeSong">
      <div class="today-chip">🎵 今天听了 <b>{{ Math.floor((progStore.todayStats.listenSec ?? 0) / 60) }}</b> 分钟啦</div>
      <div class="view-body body">
        <BaseEntryRow
          v-for="l in listenLessons"
          :key="l.id"
          class="course-row"
          :title="l.title"
          :arrow="false"
          @click="openCourse(l)"
        >
          <template #icon><BaseEmojiTile :emoji="l.emoji" :tone="l.tone" size="md" /></template>
          <template #title>
            <span class="sr-title-row">
              <span class="sr-title">{{ l.title }}</span>
              <BaseSpeakWave
                v-if="songEntriesFor(l).some(({ song }) => player.currentSong?.id === song.id) && player.playing"
                size="sm"
                tone="var(--brand)"
              />
            </span>
          </template>
          <template #desc>
            {{ l.titleZh }} · 歌曲 · 视频 · {{ l.words.length }} 词 / {{ l.phrases.length }} 句
          </template>
          <template #right><span class="course-play"><Play class="k-ico" /></span></template>
        </BaseEntryRow>

        <!-- 纯听儿歌歌单：没有课时词表，只在磨耳朵里听（不进关卡/单词玩法） -->
        <template v-if="extraEntries.length">
          <p class="playlist-head">🎧 儿歌歌单 · 纯听 {{ extraEntries.length }} 首</p>
          <BaseEntryRow
            v-for="entry in extraEntries"
            :key="entry.song.id"
            class="course-row extra-row"
            :title="entry.song.title"
            :arrow="false"
            @click="openExtraSong(entry.song, entry.index)"
          >
            <template #icon>
              <BaseEmojiTile :emoji="entry.song.emoji" :tone="entry.song.tone as Lesson['tone']" size="md" />
            </template>
            <template #title>
              <span class="sr-title-row">
                <span class="sr-title">{{ entry.song.title }}</span>
                <BaseSpeakWave
                  v-if="player.currentIdx === entry.index && player.playing"
                  size="sm"
                  tone="var(--brand)"
                />
              </span>
            </template>
            <template #desc>{{ entry.song.titleZh }} · 儿歌 · 纯听</template>
            <template #right><span class="course-play"><Play class="k-ico" /></span></template>
          </BaseEntryRow>
        </template>
      </div>
    </template>

    <!-- 播放列表抽屉：课时多轨时列本课歌曲，纯听儿歌时列整张歌单 -->
    <BaseDrawer :open="showPlaylist" :title="`${inExtraMode ? '儿歌歌单' : '本课歌曲'}（${playlistEntries.length}）`" @close="showPlaylist = false">
      <div class="drawer-list">
        <BaseButton variant="plain" v-for="entry in playlistEntries" :key="entry.song.id" class="drawer-item"
          :class="{ on: player.currentIdx === entry.index }" @click="playTrack(entry.index)">
          <span class="di-idx">{{ entry.index + 1 }}</span>
          <span class="di-emoji" aria-hidden="true">
            <img v-if="emojiCoverUrl(entry.song.emoji)" class="di-emoji__img" :src="emojiCoverUrl(entry.song.emoji)!" alt="" />
            <template v-else>{{ entry.song.emoji }}</template>
          </span>
          <span class="di-info">
            <span class="di-title">{{ entry.song.title }}</span>
            <span class="di-sub">{{ entry.song.titleZh }}</span>
          </span>
          <BaseSpeakWave v-if="player.currentIdx === entry.index && player.playing" size="sm" tone="var(--brand)" />
        </BaseButton>
      </div>
    </BaseDrawer>
  </div>
</template>

<style scoped>
.body {
  display: flex;
  flex-direction: column;
  /* 课程卡之间要留出明确间隙：--gap-s 在 390 宽会被压到 6px，卡片会贴成一堵墙 */
  gap: calc(var(--gap-l) + var(--gap-xs));
  width: 100%;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}
/* 滚动容器里的行不允许被压扁：否则 7 张卡会均分视口高度，
 * 行高小于封面高度，封面溢出到行间，看起来就像卡片粘在一起。 */
.body > * {
  flex-shrink: 0;
}
.today-chip {
  align-self: center;
  margin-top: max(var(--gap-s), env(safe-area-inset-top));
  padding: 5px var(--gap-m);
  border-radius: 999px;
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
  color: var(--listen-key-ink);
  background: var(--sk-gloss), var(--listen-well-face);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--listen-well-edge);
}
.today-chip b {
  color: var(--brand);
  font-size: var(--fs-body);
}
/* 课程行 = 软胶曲目键（L2）：高光顶面 + 实心底座 + 落地投影；按下厚度塌陷 */
.course-row {
  padding-block: var(--gap-s);
  text-align: left;
  cursor: pointer;
  min-height: clamp(68px, 11vh, 92px);
  color: var(--listen-key-ink);
  background: var(--sk-gloss), var(--listen-key-face);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--listen-key-edge),
    var(--sk-shadow);
  transition:
    transform var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
}
.course-row:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--listen-key-edge), var(--sk-shadow);
}
/* 列表封面单独封顶：BaseEmojiTile 的 md/lg 在桌面会被 vh/vw 推到 100px+，
 * 放进课程行会把每张卡撑成一块高墙。48–64px 足够辨认，又不挤压列表。 */
.course-row .emoji-tile {
  width: clamp(48px, 7vh, 64px);
  height: clamp(48px, 7vh, 64px);
  font-size: clamp(26px, 4vh, 34px);
}
.course-row .entry-row__body {
  gap: var(--gap-s);
}
.course-row .entry-row__title {
  line-height: 1.4;
}
.course-row .entry-row__desc {
  line-height: 1.5;
  color: var(--listen-key-ink);
  opacity: 0.72;
}
.course-play {
  flex: none;
  color: var(--brand);
  font-size: var(--fs-title);
}
.sr-title-row {
  display: flex;
  align-items: center;
  gap: var(--gap-xs);
  min-width: 0;
}
.sr-title {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 儿歌歌单小标题：把"课程"和"纯听歌单"分成两个语义区块 */
.playlist-head {
  margin-top: var(--gap-l);
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
  color: var(--ink-soft);
  text-align: left;
}

/* ===== 课程播放页 =====
 * 浮层只占底栏以上的空间：底栏常显，播着歌也能切 tab。
 * 层级上底栏 --z-floating(40) > 浮层 --z-bar(30)，边界算错也是底栏压在上面。
 */
.player {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: calc(var(--nav-h) + env(safe-area-inset-bottom));
  z-index: var(--z-bar);
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
  padding:
    max(var(--gap-s), env(safe-area-inset-top))
    var(--pad-x)
    var(--gap-m);
}
/* 共用页头：返回 + 课程封面/标题 + 页面级动作，三模式共用同一行 */
.lp-head {
  display: flex;
  align-items: center;
  gap: var(--gap-xs);
  width: 100%;
  max-width: 1040px;
  margin-inline: auto;
}
.lp-course {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--gap-xs);
}
.lp-cover {
  display: inline-flex;
  flex: none;
}
.lp-cover :deep(.emoji-tile) {
  font-size: 22px;
  border-radius: var(--radius-s);
}
.lp-course-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.lp-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  line-height: 1.25;
}
.lp-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-soft);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  line-height: 1.2;
}
.lp-head-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--gap-xs);
  flex: none;
}
.pl-chip {
  width: 40px;
  height: 40px;
  background: var(--sk-gloss), var(--listen-key-face);
  color: var(--listen-key-ink);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--listen-key-edge), var(--sk-shadow);
  font-size: var(--fs-body);
}
/* 循环范围开关：常显文字（家长一眼看出现在是本课还是全部课），
   开启"全部课"时用品牌色底，避免和旁边两个纯图标 chip 混淆成第三个图标键 */
.pl-scope {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 40px;
  padding: 0 var(--gap-s);
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sk-gloss), var(--listen-key-face);
  color: var(--listen-key-ink);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--listen-key-edge);
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  white-space: nowrap;
}
.pl-scope .k-ico {
  width: 1em;
  height: 1em;
}
.pl-scope.on {
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--brand-dark), var(--sk-shadow);
}
.lp-tabs {
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
}

/* 歌曲：默认手机单列（歌词占满剩余高）；宽屏下图左文右 */
.lp-song {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1040px;
  margin-inline: auto;
}
.lp-art {
  display: none;
}
.pl-lyrics {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  padding: var(--gap-m) var(--gap-s);
  background: var(--card-bg);
  border-radius: var(--radius);
  box-shadow: var(--shadow-hard);
  text-align: left;
}
.pl-lyrics::-webkit-scrollbar {
  display: none;
}
.pl-lines {
  margin-block: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pl-line {
  margin: 0;
  padding: var(--gap-xs) var(--gap-m);
  border-radius: var(--radius-pill);
  color: var(--ink);
  font-weight: var(--fw-mid);
  font-size: var(--fs-body);
  line-height: 1.6;
  opacity: 0.45;
  transition: opacity var(--dur-base), background var(--dur-base);
}
.pl-line.on {
  background: var(--brand-soft);
  font-weight: var(--fw-strong);
  opacity: 1;
}
.pl-zh {
  display: block;  margin-top: 2px;
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  line-height: 1.4;
  color: var(--ink-soft);
  opacity: 0.85;
}
.pl-line.on .pl-zh {
  color: var(--brand);
  opacity: 0.9;
}
/* 无歌词（纯听儿歌）时的空态：别只剩一个 emoji 漂在空白里 */
.pl-empty {
  margin: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gap-xs);
  padding: var(--gap-l) var(--gap-m);
  text-align: center;
}
.pl-empty-emoji {
  margin: 0;
  font-size: 44px;
  line-height: 1.2;
  opacity: 0.55;
}
.pl-empty-tip {
  margin: 0;
  font-size: var(--fs-body);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
}
.pl-empty-sub {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--ink-soft);
  opacity: 0.7;
}
.lp-art-title {
  margin: var(--gap-xs) 0 0;
  max-width: 100%;
  text-align: center;
  color: var(--ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
}
.lp-art-sub {
  margin: 0;
  text-align: center;
  color: var(--ink-soft);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
}

/* 播放模式：图标 + 中文，三档循环状态靠文字区分 */
.pl-mode {
  display: inline-flex;
  align-items: center;
  gap: var(--gap-2xs, 4px);
  padding: 4px 12px;
  border-radius: var(--radius-pill);
  background: var(--sk-gloss), var(--listen-key-face);
  color: var(--listen-key-ink);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--listen-key-edge);
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
}
.pl-mode.on {
  background: var(--sk-gloss), var(--brand-soft);
  color: var(--brand);
  font-weight: var(--fw-strong);
}
.pl-mode-label {
  line-height: 1;
}
.pl-transport {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap-s);
  width: 100%;
  max-width: 1040px;
  margin-inline: auto;
}
.pl-transport-gap {
  flex: 0 0 var(--gap-xs);
}
.pl-side {
  width: 44px;
  height: 44px;
  background: var(--sk-gloss), var(--listen-key-face);
  color: var(--listen-key-ink);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--listen-key-edge), var(--sk-shadow);
  font-size: var(--fs-body);
}
.pl-side:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--listen-key-edge), var(--sk-shadow);
}
/* 玩具唱机主键：整页唯一最大落点，任何档位都不小于 --play-btn（≥64px） */
.pl-main {
  width: var(--play-btn);
  height: var(--play-btn);
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--brand-dark),
    var(--sk-shadow);
  font-size: var(--fs-title);
}
.pl-main:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--brand-dark), var(--sk-shadow);
}
.pl-progress-row {
  display: flex;
  align-items: center;
  gap: var(--gap-s);
  width: 100%;
  max-width: 1040px;
  margin-inline: auto;
}
/* 进度：显式画轨道与拇指，跨浏览器一致，也把拇指做大给孩子按 */
.pl-progress {
  flex: 1;
  height: var(--slider-thumb);
  appearance: none;
  -webkit-appearance: none;
  background: transparent;
}
.pl-progress::-webkit-slider-runnable-track {
  height: var(--gap-xs);
  border-radius: var(--radius-pill);
  background: linear-gradient(90deg, var(--brand) 0 var(--p), var(--line) var(--p) 100%);
}
.pl-progress::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: var(--slider-thumb);
  height: var(--slider-thumb);
  margin-top: calc((var(--gap-xs) - var(--slider-thumb)) / 2);
  border: 3px solid var(--card-bg);
  border-radius: var(--radius-pill);
  background: var(--brand);
  box-shadow: var(--shadow-soft);
}
.pl-progress::-moz-range-track {
  height: var(--gap-xs);
  border-radius: var(--radius-pill);
  background: var(--line);
}
.pl-progress::-moz-range-progress {
  height: var(--gap-xs);
  border-radius: var(--radius-pill);
  background: var(--brand);
}
.pl-progress::-moz-range-thumb {
  width: var(--slider-thumb);
  height: var(--slider-thumb);
  border: 3px solid var(--card-bg);
  border-radius: var(--radius-pill);
  background: var(--brand);
}
.pl-time {
  min-width: 3em;
  text-align: center;
  color: var(--ink-faint);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  font-variant-numeric: tabular-nums;
}

/* 视频 / 词句内容区：吃掉页头与模式条以外的整块剩余高度 */
.lp-media {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1040px;
  margin-inline: auto;
}
.lp-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gap-s);
  padding: var(--gap-l);
  border-radius: var(--radius);
  background: var(--card-bg);
  box-shadow: var(--shadow-hard);
  text-align: center;
}
.lp-empty-title {
  margin: var(--gap-s) 0 0;
  color: var(--ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-title);
}
.lp-empty-sub {
  margin: 0;
  color: var(--ink-soft);
  font-size: var(--fs-small);
}

/* 宽屏：歌曲图左文右；视频与词句保持组件自己的宽屏布局 */
@media (min-width: 600px) {
  .pl-chip { width: var(--tap-min); height: var(--tap-min); font-size: var(--fs-title); }
  .pl-side { width: var(--tap-min); height: var(--tap-min); font-size: var(--fs-title); }
  .pl-main { width: var(--play-btn); height: var(--play-btn); font-size: var(--fs-hero); }
  .pl-transport { gap: var(--gap-l); }
  .pl-transport-gap { flex: 0 0 clamp(var(--gap-s), 4vw, var(--gap-l)); }
  .pl-mode { padding: var(--gap-xs) var(--gap-m); }
  .lp-cover :deep(.emoji-tile) { font-size: 30px; }
  .lp-title { font-size: var(--fs-title); }
  .lp-song {
    display: grid;
    grid-template-columns: minmax(0, 0.72fr) minmax(0, 1.28fr);
    column-gap: var(--gap-l);
  }
  .lp-art {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--gap-xs);
    min-width: 0;
    padding: var(--gap-m);
  }
  .pl-lyrics { padding: var(--gap-m) var(--gap-s); height: 100%; }
  .pl-line { padding: var(--gap-s) var(--gap-m); }
}

/* 手机横屏：高度只有 290px 左右，砍掉封面与模式胶囊，先保歌词和主键 */
@media (max-height: 480px) {
  .player { gap: var(--gap-s); overflow-y: auto; }
  .lp-art,
  .pl-mode,
  .pl-sub {
    display: none;
  }
  .pl-transport-gap { display: none; }
  .lp-song { display: flex; }
}

/* 歌词页入场/收起：从底部滑出 */
.lyrics-enter-active {
  transition: transform var(--dur-slow) var(--ease-out), opacity var(--dur-slow) ease;
}
.lyrics-leave-active {
  transition: transform var(--dur-base) var(--ease-in-out), opacity var(--dur-base) ease;
}
.lyrics-enter-from,
.lyrics-leave-to {
  transform: translateY(100%);
  opacity: 0;
}

/* 播放列表抽屉内容 */
.drawer-list {
  padding: var(--gap-s) 0;
}
.drawer-item {
  display: flex;
  align-items: center;
  gap: var(--gap-s);
  width: 100%;
  padding: var(--gap-s) var(--gap-m);
  text-align: left;
  background: transparent;
}
.drawer-item:active {
  background: var(--tint-green);
}
.drawer-item.on .di-title {
  color: var(--brand);
}
.di-idx {
  width: 1.6em;
  text-align: center;
  color: var(--ink-faint);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  flex: none;
}
.di-emoji {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.5em;
  height: 1.5em;
  font-size: var(--fs-title);
  line-height: 1;
  flex: none;
}
.di-emoji__img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.di-info {
  flex: 1;
  min-width: 0;
}
.di-title {
  display: block;
  color: var(--ink);
  font-weight: var(--fw-mid);
  font-size: var(--fs-body);
}
.di-sub {
  display: block;
  color: var(--ink-faint);
  font-size: var(--fs-small);
}
</style>
