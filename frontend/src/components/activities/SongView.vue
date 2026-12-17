<script setup lang="ts">
import { ref, computed, onBeforeUnmount, watch } from "vue";
import { bigCelebrate } from "../../services/effects";
import { hapticTap } from "../../services/haptics";
import { useProgressStore } from "../../stores/progress";
import { useAudioTransport, fmtDuration } from "../../composables/useAudioTransport";
import { useLrc, activeLrcIndex, mapLrcToLyrics } from "../../composables/useLrc";
import { Clapperboard, Headphones, Music, Pause, Play, Repeat, Sparkles, SkipBack, SkipForward } from "@lucide/vue";
import SongStage from "./SongStage.vue";
import VideoPlayer, { type VideoItem } from "../listen/VideoPlayer.vue";
import SafeBottom from "../layout/SafeBottom.vue";
import BaseButton from "../ui/BaseButton.vue";
import ActivityFrame from "./ActivityFrame.vue";
import { speak, speakText, speakZh } from "../../services/speech";
import type { Lesson, Word } from "../../data/lessons";
import { emojiCoverUrl } from "../../utils/emojiCover";
import { trackCover } from "../../utils/trackCover";

const progress = useProgressStore();

const props = withDefaults(
  defineProps<{
    lesson: Lesson;
    /** 当前词群（l11：colors/animals）：只放该群对应的那一轨歌曲与单词 */
    group?: string;
    /** 进页时先看视频、先听音频，还是先看动画舞台 */
    prefer?: "video" | "audio" | "stage";
  }>(),
  { group: "" }
);
const emit = defineEmits<{ back: []; home: []; "song-done": [] }>();
/** 唱完领星后 HUD 点亮一颗种子 */
const songDone = ref(false);

const audioEl = ref<HTMLAudioElement | null>(null);
// 素材未到（song.pending）时直接进缺失态：没有 src 不会触发 error 事件，
// 否则页面会一直显示「点我开始唱吧」却点不出声
const audioMissing = ref(Boolean(props.lesson.song.pending));

/** 多段音视频轨道：顶层 audio/video/lyrics 是第一轨，tracks 追加后续轨。
 *  配了词群的课（l11）按当前群过滤：Colors 只放颜色歌、Animals 只放 Brown Bear。 */
const allTracks = computed(() => {
  const first = {
    title: props.lesson.song.title || props.lesson.title,
    audio: props.lesson.song.audio,
    video: props.lesson.song.video,
    lyrics: props.lesson.song.lyrics,
    lyricsZh: props.lesson.song.lyricsZh || [],
    group: props.lesson.song.group
  };
  return [first, ...(props.lesson.song.tracks || [])];
});
const tracks = computed(() => {
  if (!props.group) return allTracks.value;
  const picked = allTracks.value.filter((t) => t.group === props.group);
  // 分组数据没配全时退回全部轨，别把歌曲页变成空白
  return picked.length ? picked : allTracks.value;
});
/** 当前群对应的单词（歌词下方词条条也按颜色/动物分开） */
const stripWords = computed(() =>
  props.group
    ? (props.lesson.words || []).filter((w) => w.group === props.group)
    : (props.lesson.words || [])
);
const trackIdx = ref(0);
const curTrack = computed(() => tracks.value[trackIdx.value] || tracks.value[0]);

/* ---------- 点读（P3 一切可点即发声） ----------
 * 歌词行 = 整句、词条 = 单词。此前两处都只有文字没有点击：孩子照着唱到哪句想再听一遍、
 * 或者想单独听某个词，点了屏幕没反应（新增课 l11/l12/l13 的童谣页都受影响）。
 * 歌词行整句走 TTS（ttsOnly）：句子不该被错配成某个单词的预生成音频；
 * 放歌中途点歌词先把歌暂停——TTS 与音轨抢喇叭，不暂停就只能听见歌。
 */
async function speakLine(i: number) {
  const line = curTrack.value?.lyrics?.[i];
  if (!line) return;
  if (playing.value) pause();
  await speakText(line, { rate: 0.8, lang: "en-US" });
}
function speakChip(w: Word) {
  void speak(w.en, { lessonId: w.lessonId, wordId: w.id, rate: 0.85 });
}
/** 当前轨的课程封面：Colors Song 用调色盘，其余沿用本课封面 */
const songCover = computed(
  () => trackCover(curTrack.value.group ?? props.group, props.lesson.emoji, props.lesson.tone).emoji
);
const videoMissing = ref(!curTrack.value.video);

/* ---------- 播放机芯：transport composable（进度/缓冲/循环/拖动条） ---------- */
const lyricsEl = ref<HTMLElement | null>(null);
const seekEl = ref<HTMLElement | null>(null);
/** 完整听过一遍（音频或视频）→ 才有资格领星；与"是否循环"无关 */
const watched = ref(false);

const {
  playing, duration, currentTime, loop, playedPct, bufPct,
  play: transportPlay, pause: transportPause, reset: transportReset,
  toggleLoop, handleEnded, handleLoadedMeta, handleTimeUpdate,
  handleError: onAudioError, onSeekDown,
} = useAudioTransport(audioEl, seekEl, {
  onEnded: () => {
    watched.value = true;
    finishSong();
  },
  onMissing: () => {
    audioMissing.value = true;
  },
  // 循环回到开头也要落"听过"的标记，否则默认循环就永远领不到星
  onLoopRestart: () => {
    watched.value = true;
    lyricsEl.value?.scrollTo?.({ top: 0 });
  },
});

/** 点播放：音频缺失时别去 play（避免无意义的报错） */
function play() {
  if (audioMissing.value) return;
  transportPlay();
}
function pause() {
  transportPause();
}

/** 切词群 = 换歌：停播、回到第一轨、重算素材状态（组件通常由上层 key 重挂载，这里兜底） */
watch(
  () => props.group,
  () => {
    pause();
    trackIdx.value = 0;
    watched.value = false;
    audioMissing.value = false;
    videoMissing.value = !curTrack.value.video;
    transportReset();
    resetLyricsFollow();
  }
);

/* ---------- 动画 / 视频 / 音乐 Tab ---------- */
/* 没有视频文件 → 第一个 Tab 是内置动画舞台 */
const hasVideo = computed(() => !!curTrack.value.video);
const firstTab = computed(() => (hasVideo.value ? "video" : "stage"));
function openingMode(): "video" | "audio" | "stage" {
  if (props.prefer === "audio") return "audio";
  if (props.prefer === "video" && hasVideo.value) return "video";
  if (props.prefer === "stage") return "stage";
  return firstTab.value;
}
const mode = ref(openingMode());
/** 视频封面：optimize-videos.mjs 与 mp4 成对产出的同名 jpg（缺失时通用播放器回退课程 emoji） */
function posterOf(src: string | null): string | undefined {
  return src ? src.replace(/\.mp4$/, ".jpg") : undefined;
}

/** 视频收编进通用播放器（2026-11-13）：单条列表 = 播放器自动收掉上一个/下一个/循环键，
 *  待播封面/缓冲反馈/失败重试/进度条全部沿用同一套孩子交互，不再用裸 <video controls>。
 *  key 绑条目 id：换轨/换群时重挂载回待播态。时长不记磨耳朵（listen=false）——
 *  本页有自己的"听完一遍领星"闭环，磨耳朵口径仍归磨耳朵页。 */
const videoItem = computed<VideoItem>(() => ({
  id: `${props.lesson.id}-song-${trackIdx.value}`,
  title: curTrack.value.title || props.lesson.title,
  titleZh: props.lesson.titleZh,
  emoji: songCover.value,
  tone: props.lesson.tone ?? "blue",
  src: curTrack.value.video!,
  cover: posterOf(curTrack.value.video ?? null),
}));

/** 离开本页（回菜单 / 换课）必须停播：脱离 DOM 的媒体元素在部分浏览器会继续出声。
 *  视频的停播由通用播放器自己的卸载钩子负责（它还顺手结算自己的播放段） */
onBeforeUnmount(() => {
  audioEl.value?.pause();
});

/** 完整听过一遍（音频或视频）→ 才有资格领星；与"是否循环"无关（watched 在 transport 回调里落） */
// 素材未到（pending）时不能结算：否则孩子什么都没听就领到一颗星
const canFinish = computed(
  () => watched.value || (!props.lesson.song.pending && videoMissing.value && audioMissing.value)
);

/** 切 Tab：互斥播放（切走的一路立刻暂停），避免两个声音叠在一起。
 *  视频 tab 切走时通用播放器随 v-if 卸载、自停——不用手动 pause */
function setMode(m: "video" | "stage" | "audio") {
  if (m === mode.value) return;
  hapticTap();
  speakZh(m === "audio" ? "音乐" : "视频");
  if (m === "video" && playing.value) pause();
  mode.value = m;
}

/** 切轨道：停播、重置进度、换素材 */
function switchTrack(i: number) {
  if (i < 0 || i >= tracks.value.length || i === trackIdx.value) return;
  hapticTap();
  pause();
  trackIdx.value = i;
  watched.value = false;
  audioMissing.value = false;
  videoMissing.value = !curTrack.value.video;
  transportReset();
  resetLyricsFollow();
}

/** 视频也计入"看过一遍"（原来视频路径没有任何 @ended，导致看完视频领不到星） */
function onVideoEnded() {
  watched.value = true;
}

/* ---------- 卡拉OK逐行高亮（2026-10-25 接入 LRC 时间轴） ----------
 * public/lessons/<id>/<音频同名>.lrc（gen-lrc.py 产出）拉得到就按秒精确高亮；
 * 拉不到/与当前轨歌词对不上（LRC 过期）→ 不高亮，保持普通歌词列表。 */
const lrcLines = useLrc(computed(() => curTrack.value?.audio || null));
const lrcMap = computed(() => {
  const lrc = lrcLines.value;
  if (!lrc || !curTrack.value?.lyrics?.length) return null;
  return mapLrcToLyrics(lrc, curTrack.value.lyrics);
});
const activeLine = computed(() => {
  const lrc = lrcLines.value;
  const map = lrcMap.value;
  if (lrc && map) {
    const k = activeLrcIndex(lrc, currentTime.value);
    return k < 0 ? -1 : map[k];
  }
  return -1;
});

/* 当前行自动滚到歌词窗口正中（家长手动滚后 3 秒内不抢，逻辑与磨耳朵歌词页一致） */
function followActiveLine() {
  const box = lyricsEl.value;
  if (!box || activeLine.value < 0) return;
  const line = box.querySelector<HTMLElement>(`.line[data-line="${activeLine.value}"]`);
  if (!line) return;
  const target = line.offsetTop - box.clientHeight / 2 + line.offsetHeight / 2;
  if (Math.abs(box.scrollTop - target) < 4) return;
  programmaticScrolls++;
  box.scrollTo({ top: target, behavior: "smooth" });
  setTimeout(() => (programmaticScrolls = Math.max(0, programmaticScrolls - 1)), 700);
}
const userScrolling = ref(false);
let userScrollTimer = 0;
let programmaticScrolls = 0;
function onLyricsScroll() {
  if (programmaticScrolls > 0) return;
  userScrolling.value = true;
  clearTimeout(userScrollTimer);
  userScrollTimer = window.setTimeout(() => (userScrolling.value = false), 3000);
}
watch(activeLine, () => {
  if (!userScrolling.value) followActiveLine();
});
/** 切轨道/词群后跟随状态重来 */
function resetLyricsFollow() {
  userScrolling.value = false;
}

/** 收尾：停播、撒花、记进度、离开本页。循环模式下这是本页唯一的出口 */
function finishSong() {
  pause();
  bigCelebrate();
  progress.markSong(props.lesson.id);
  songDone.value = true;
  emit("song-done");
}
function onVideoError() {
  videoMissing.value = true;
}

</script>

<template>
  <ActivityFrame
    label="唱童谣"
    :done="songDone ? 1 : 0"
    :total="1"
    tone="stage"
    hint="跟着唱，点歌词可以再听一遍"
    @home="emit('home')"
  >
  <div class="song">
    <audio
      ref="audioEl"
      :src="curTrack.audio || undefined"
      preload="metadata"
      @error="onAudioError"
      @ended="handleEnded"
      @timeupdate="handleTimeUpdate"
      @loadedmetadata="handleLoadedMeta"
    />

    <!-- 动画 / 视频 / 音乐切换 -->
    <div class="tabs" role="tablist">
      <BaseButton variant="plain"
        class="tab"
        :class="{ on: mode === firstTab }"
        role="tab"
        :aria-selected="mode === firstTab"
        data-haptic
        @click="setMode(firstTab)"
      >
        <Clapperboard class="k-ico" />{{ hasVideo ? "视频" : "动画" }}
      </BaseButton>
      <BaseButton variant="plain"
        class="tab"
        :class="{ on: mode === 'audio' }"
        role="tab"
        :aria-selected="mode === 'audio'"
        data-haptic
        @click="setMode('audio')"
      >
        <Music class="k-ico" />音乐
      </BaseButton>
    </div>

    <!-- ===== 视频模式（课时放了 song.mp4 时才有）：通用播放器 embedded 形态，
         待播封面+播放键 / 缓冲转圈 / 失败重试 / 进度条开播后才出现，与磨耳朵同一套交互 -->
    <div v-if="mode === 'video' && hasVideo" class="video-zone video-zone--player view-body">
      <VideoPlayer
        :key="videoItem.id"
        :videos="[videoItem]"
        embedded
        :listen="false"
        @ended="onVideoEnded"
        @error="onVideoError"
      />
    </div>

    <!-- ===== 动画舞台：随节拍弹跳的角色 ===== -->
    <div v-else-if="mode === 'stage'" class="video-zone view-body">
      <!-- 卡拉OK逐行字幕（props.line）随音频对拍的能力已随 transport 下沉删除：
           舞台只做氛围动画，逐行高亮在"音乐"tab 的歌词区 -->
      <SongStage
        :lesson="lesson"
        :audio="audioEl"
        :playing="playing"
        :idle="audioMissing ? (lesson.song.pending ? '这首歌还在准备中，先去别的小游戏吧' : '童谣音频还没上传哦') : '点我开始唱吧'"
        @tap="playing ? pause() : play()"
      />
    </div>

    <!-- ===== 音频模式：播放器 + 完整歌词 ===== -->
    <template v-else>
      <div class="audio-bar" data-haptic @click="playing ? pause() : play()">
        <BaseButton variant="plain" v-if="!audioMissing" class="play-btn anim-pop" :aria-label="playing ? '暂停' : '播放'">
          <Play v-if="!playing" class="k-ico" />
          <Pause v-else class="k-ico" />
        </BaseButton>
        <div class="audio-text">
          <template v-if="!audioMissing">
            <p class="audio-title">
              <span class="audio-cover" aria-hidden="true">
                <img v-if="emojiCoverUrl(songCover)" class="audio-cover__img" :src="emojiCoverUrl(songCover)!" alt="" />
                <template v-else>{{ songCover }}</template>
              </span>
              {{ curTrack.title }}
            </p>
            <p class="audio-sub">{{ playing ? "正在播放，看着歌词一起唱吧～" : "点我播放童谣音乐" }}</p>
          </template>
          <p v-else class="miss">
            童谣视频/音频还没有上传<br />（把 mp3/mp4 放进对应课时目录就能响）
          </p>
        </div>
      </div>

      <!-- 多轨切换 -->
      <div v-if="tracks.length > 1" class="track-switch">
        <BaseButton variant="plain" class="track-btn" :disabled="trackIdx === 0" data-haptic aria-label="上一首" @click="switchTrack(trackIdx - 1)">
          <SkipBack class="k-ico" />
        </BaseButton>
        <span class="track-pos">{{ trackIdx + 1 }} / {{ tracks.length }}</span>
        <BaseButton variant="plain" class="track-btn" :disabled="trackIdx === tracks.length - 1" data-haptic aria-label="下一首" @click="switchTrack(trackIdx + 1)">
          <SkipForward class="k-ico" />
        </BaseButton>
      </div>

      <!-- 播放进度条 + 循环播放（不能挂 data-haptic：透明开关的 touch-action:none 会吃掉拖动） -->
      <div v-if="!audioMissing" class="transport">
        <span class="t-time">{{ fmtDuration(currentTime) }}</span>
        <div
          class="seek"
          ref="seekEl"
          role="slider"
          tabindex="0"
          aria-label="播放进度"
          :aria-valuemin="0"
          :aria-valuemax="Math.round(duration)"
          :aria-valuenow="Math.round(currentTime)"
          @pointerdown="onSeekDown"
        >
          <div class="seek-track">
            <div class="seek-buf" :style="{ width: bufPct }"></div>
            <div class="seek-fill" :style="{ width: playedPct }"></div>
          </div>
          <span class="seek-knob" :style="{ left: playedPct }"></span>
        </div>
        <span class="t-time">{{ fmtDuration(duration) }}</span>
        <BaseButton variant="plain"
          class="loop-btn"
          :class="{ on: loop }"
          :aria-pressed="loop"
          :aria-label="'循环播放：' + (loop ? '已开启' : '已关闭')"
          :title="loop ? '循环播放：开' : '循环播放：关'"
          @click="toggleLoop"
        >
          <Repeat class="k-ico" />
        </BaseButton>
      </div>

      <div
        class="lyrics view-body"
        :class="{ empty: !curTrack.lyrics || !curTrack.lyrics.length }"
        ref="lyricsEl"
        @scroll.passive="onLyricsScroll"
      >
        <template v-if="curTrack.lyrics && curTrack.lyrics.length">
          <p
            v-for="(line, i) in curTrack.lyrics"
            :key="i"
            class="line"
            :class="{ blank: !line, on: i === activeLine }"
            :data-line="i"
            :role="line ? 'button' : undefined"
            :tabindex="line ? 0 : undefined"
            :aria-label="line ? `再听一遍：${line}` : undefined"
            @click="speakLine(i)"
            @keydown.enter.prevent="speakLine(i)"
          >
            {{ line }}<span v-if="curTrack.lyricsZh && curTrack.lyricsZh[i]" class="line-zh">{{ curTrack.lyricsZh[i] }}</span>
          </p>
        </template>
        <p v-else class="miss">这一段还没录入歌词</p>
      </div>
    </template>

    <div v-if="mode !== 'audio'" class="words-strip">
      <BaseButton variant="plain"
        v-for="w in stripWords"
        :key="w.id"
        type="button"
        class="chip anim-pop"
        :aria-label="`听一听 ${w.en}`"
        @click="speakChip(w)"
      >
        {{ w.emoji }} {{ w.en }}
      </BaseButton>
    </div>
    <p v-if="mode !== 'audio'" class="under-tip">听完一遍，就能领小星星啦</p>

    <!-- 收尾：完整听过一遍才可领星（循环模式下这是本页唯一出口）。
         SafeBottom：按钮不再直贴视口底（全面屏 Home 条会压住它） -->
    <SafeBottom class="finish-zone" :gap="14">
      <BaseButton v-if="canFinish" class="finish" @click="finishSong">
        <Sparkles class="k-ico" />领到小星星
      </BaseButton>
      <!-- 未听完：灰色次级态（曾用 disabled 的绿色主键——一大块死灰板压在歌词上，像坏了） -->
      <BaseButton v-else class="finish" variant="gray" disabled>
        <Headphones class="k-ico" />听完一遍就能领星星
      </BaseButton>
    </SafeBottom>
  </div>
  </ActivityFrame>
</template>

<style scoped>
.song {
  flex: 1;
  /* ActivityFrame 的舞台是横向 flex（align-items:center）：只写 flex:1 时高度按内容撑开，
     iPad 横屏歌词+词条+完成键会超出舞台 46px 把完成键裁掉。锁死 100% 高度让歌词区自己缩。 */
  align-self: stretch;
  height: 100%;
  max-height: 100%;
  min-height: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gap-s);
}

/* ---------- Tab ---------- */
.tabs {
  display: flex;
  gap: var(--gap-xs);
  background: var(--card-bg);
  border-radius: var(--radius-pill);
  box-shadow: var(--shadow-soft);
  padding: 4px;
  flex: none;
}
.tab {
  border-radius: var(--radius-pill);
  /* 视频/音乐分段按钮：触屏上 39 高偏小，直接按 44 起（鼠标设备由 fine 断点收窄） */
  padding: clamp(5px, 1.1vh, 9px) clamp(14px, 2.4vw, 26px);
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  color: var(--ink-soft);
  background: transparent;
  transition: background 0.15s, color 0.15s;
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  min-height: 44px;
}
@media (hover: hover) and (pointer: fine) {
  .tab {
    min-height: 39px;
  }
}
.tab.on {
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow: 0 2px 0 var(--brand-dark);
}
.tab.on:active {
  transform: translateY(1px) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--brand-dark);
}

/* ---------- 视频模式（通用播放器 embedded 形态：画面比例/限高由组件自管） ---------- */
.video-zone {
  width: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
/**
 * iPad 横放 / 手机横屏：高度是硬约束。视频按 16:9 吃满宽度后能占掉 2/3 屏，
 * 把"跟着唱"真正要看的歌词挤成两行还贴边。这里改由高度定画面（上下留黑是播放器本来就有的舞台色），
 * 上限 52vh —— 歌词区至少能拿到一屏的三分之一。
 */
@media (min-width: 768px) and (orientation: landscape) {
  /* 两个类名叠着写：基础 `.video-zone { flex: 1 }` 在本段之后，单类选择器会被它顶掉 */
  .video-zone.video-zone--player {
    flex: 0 1 52vh;
    max-height: 52vh;
  }
}
/* 播放器嵌在深色舞台上：待播封面（.vp-cover 带 .tone-green）原先是一整块高饱和亮绿，
   在紫色舞台里又刺又平。改成品牌靛蓝渐变卡片 + 悬浮投影 + 封面图托在奶油小方卡上，
   视频舞台本身也收成圆角浮起的卡片，与整套软胶/纸张语言协调。 */
.video-zone :deep(.vp-body) {
  height: 100%;
  justify-content: center;
}
.video-zone :deep(.vp-stage) {
  max-height: 100%;
  border-radius: var(--radius);
  box-shadow: var(--shadow-float);
}
.video-zone :deep(.vp-cover) {
  background:
    radial-gradient(120% 95% at 100% 0%, color-mix(in srgb, var(--brand-bright) 55%, transparent) 0%, transparent 62%),
    var(--brand-grad);
  color: var(--on-tone);
  padding: var(--gap-m) var(--gap-l);
}
/* 封面图自带白底：不再铺满左半栏整块白板，而是让图本身成为一张圆角小卡浮在渐变上
   （无图时的 emoji 兜底直接落在品牌渐变上，不再垫白块） */
.video-zone :deep(.vp-cover__art) {
  background: transparent;
  padding: 6%;
  box-shadow: none;
  filter: none;
}
.video-zone :deep(.vp-cover__img) {
  border-radius: var(--radius);
  background: var(--white);
  box-shadow: var(--shadow-float);
}
/* 播放键：品牌渐变上用暖白面 + 品牌深字，明暗两套主题都保持高对比（原先跟 --card-bg 走，
   暗色下成了深蓝底深蓝字，整枚键发暗） */
.video-zone :deep(.vp-cover__play) {
  background: var(--sk-gloss), var(--on-tone);
  color: var(--brand-deep);
  box-shadow:
    0 var(--sk-depth-sm) 0 color-mix(in srgb, var(--brand-deep) 55%, var(--line)),
    var(--shadow-chip);
}

/* ---------- 动画舞台 ---------- */

/* ---------- 音频模式 ---------- */
.audio-bar {
  flex: none;
  width: 100%;
  display: flex;
  align-items: center;
  gap: var(--gap-m);
  background: var(--sk-gloss), var(--card-bg);
  border-radius: var(--radius);
  box-shadow: 0 var(--sk-depth-sm) 0 color-mix(in srgb, var(--line) 80%, transparent), var(--sk-shadow);
  padding: var(--gap-s) var(--gap-m);
  padding-bottom: calc(var(--gap-s) + var(--sk-depth-sm));
  cursor: pointer;
  min-height: clamp(64px, 12vh, 96px);
  transition: transform 0.1s, box-shadow 0.1s;
}
.audio-bar:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--line);
}
.audio-text {
  min-width: 0;
  text-align: left;
}
.audio-text p {
  margin: 0;
}
.audio-title {
  font-weight: var(--fw-strong);
  font-size: var(--fs-title);
  color: var(--ink);
}
.audio-cover {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.2em;
  height: 1.2em;
  margin-right: 4px;
  vertical-align: -0.18em;
}
.audio-cover__img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.audio-sub {
  font-size: var(--fs-small);
  color: var(--ink-soft);
  font-weight: var(--fw-mid);
  margin-top: 2px;
}

/* ---------- 播放进度条 + 循环 ---------- */
.transport {
  flex: none;
  width: 100%;
  display: flex;
  align-items: center;
  gap: var(--gap-s);
  padding: 0 2px;
}
.t-time {
  flex: none;
  min-width: 40px;
  text-align: center;
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--ink-soft);
  font-variant-numeric: tabular-nums;
}
/* 触摸热区靠外层撑高，视觉细条交给内部 track */
.seek {
  position: relative;
  flex: 1;
  min-width: 0;
  height: clamp(30px, 5.4vh, 40px);
  display: flex;
  align-items: center;
  cursor: pointer;
  touch-action: none; /* 拖进度条时不要连带滚动歌词 */
}
.seek-track {
  position: relative;
  width: 100%;
  height: clamp(8px, 1.7vh, 13px);
  background: var(--line);
  border-radius: var(--radius-pill);
  overflow: hidden;
}
.seek-buf {
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--tint-yellow);
  border-radius: var(--radius-pill);
}
.seek-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, var(--blue), var(--brand));
  border-radius: var(--radius-pill);
}
.seek-knob {
  position: absolute;
  top: 50%;
  width: clamp(18px, 3.2vh, 24px);
  height: clamp(18px, 3.2vh, 24px);
  background: var(--card-bg);
  border: 3px solid var(--blue);
  border-radius: 50%;
  transform: translate(-50%, -50%);
  box-shadow: var(--shadow-soft);
  pointer-events: none;
}
.loop-btn {
  flex: none;
  width: clamp(36px, 6.2vh, 46px);
  height: clamp(36px, 6.2vh, 46px);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: clamp(15px, 2.6vh, 21px);
  background: var(--card-bg);
  box-shadow: var(--shadow-hard);
  opacity: 0.5; /* 关闭态压暗，开启态亮起 */
  transition: opacity 0.15s, background 0.15s, box-shadow 0.15s, transform 0.12s;
}
.loop-btn.on {
  opacity: 1;
  background: var(--sk-gloss), var(--brand);
  box-shadow: 0 var(--press) 0 var(--brand-dark), var(--sk-shadow);
}
.loop-btn:active {
  transform: translateY(calc(var(--press) - 1px)) scale(var(--sk-press-scale));
}

/* 歌词：固定高度窗口，始终可滚（KTV 式跟随 + 手动滑动均可） */
.lyrics {
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  text-align: center;
  padding: var(--gap-m) var(--pad-x);
  /* 底部留白：最后一行歌词能滚出按钮区，不被盖住 */
  padding-bottom: clamp(24px, 6vh, 56px);
  mask-image: linear-gradient(180deg, transparent, var(--black) 15%, var(--black) 85%, transparent);
  -webkit-mask-image: linear-gradient(180deg, transparent, var(--black) 15%, var(--black) 85%, transparent);
}
.lyrics::-webkit-scrollbar { display: none; }
.lyrics { scrollbar-width: none; }
.line {
  margin: 0;
  font-size: clamp(18px, min(3.5vh, 3vw), 26px);
  font-weight: var(--fw-strong);
  color: var(--ink-faint);
  line-height: 1.8;
  transition: color 0.2s, transform 0.2s;
  border-radius: var(--radius-s);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.line:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 2px;
}
/* 点下去有一点点缩，孩子才知道"这行点到了"（朗读本身是主反馈） */
.line:active {
  transform: scale(0.98);
}
.line.blank { height: var(--gap-m); }
.line.on {
  color: var(--ink);
  transform: scale(1.05);
}
/* 逐行中文翻译：英文下方小字，弱强调；高亮行随主体转为墨色 */
.line-zh {
  display: block;
  font-size: clamp(12px, min(2.2vh, 2vw), 16px);
  font-weight: var(--fw-mid);
  color: var(--ink-faint);
  opacity: 0.75;
  line-height: 1.5;
}
.line.on .line-zh {
  color: var(--ink-soft);
  opacity: 0.9;
}

.play-btn {
  width: clamp(52px, min(11vh, 9vw), 76px);
  height: clamp(52px, min(11vh, 9vw), 76px);
  border-radius: 50%;
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  font-size: clamp(20px, min(4.4vh, 3.6vw), 30px);
  box-shadow: 0 var(--press) 0 var(--brand-dark), var(--sk-shadow);
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
}
/* 播放三角/暂停双条填实，比描边更像"按键" */
.play-btn .k-ico {
  fill: currentColor;
}
.play-btn:active {
  transform: translateY(calc(var(--press) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--brand-dark);
}
.miss {
  font-size: var(--fs-small);
  color: var(--panel-ink-soft);
  font-weight: var(--fw-mid);
  line-height: 1.6;
  margin: 0;
}

/* 单词条：最多两行高度，超出裁掉，避免和视频抢空间 */
.words-strip {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gap-xs);
  justify-content: center;
  flex: none;
  /* 词条多时最多三行：l14/l16 这类 12+ 词的课按原 96px 会把第三行切一半
     （chip 底边被 overflow 吃掉），这里放宽到能容 3 行；歌词区是 flex:1，
     让出的高度从它身上扣，短词表的课（1~2 行）高度仍由内容决定、观感不变 */
  max-height: min(24vh, 132px);
  overflow: hidden;
  width: 100%;
}
.chip {
  background: var(--sk-gloss), var(--card-bg);
  border-radius: var(--radius-s);
  padding: clamp(3px, 0.8vh, 6px) clamp(8px, 1.2vw, 12px);
  font-weight: var(--fw-strong);
  box-shadow: 0 2px 0 var(--line), var(--sk-shadow);
  font-size: var(--fs-small);
  white-space: nowrap;
  color: var(--ink);
  /* 词条是点读入口（点一下读这个单词）：软胶小键，保留原胶囊的样子。
     默认按触屏给 44 热区（iPad 是主设备，34 高在孩子手指下容易点空），
     鼠标设备在下面 fine 断点里收窄回 34。 */
  border: none;
  font-family: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  min-height: 44px;
}
/* 鼠标/触控板：热区不必占 44，收窄回 34 好让一屏放下更多词 */
@media (hover: hover) and (pointer: fine) {
  .chip {
    min-height: 34px;
  }
}
.chip:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 2px;
}
.chip:active {
  transform: translateY(1px);
}

.finish-zone {
  width: 100%;
  display: flex;
  justify-content: center;
  flex: none;
}
.finish {
  flex: none;
  width: 100%;
  max-width: 460px;
}

.track-switch {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--gap-m);
}
.track-btn {
  width: clamp(40px, 7vh, 52px);
  height: clamp(40px, 7vh, 52px);
  border-radius: 50%;
  background: var(--sk-gloss), var(--card-bg);
  box-shadow: 0 2px 0 var(--line), var(--sk-shadow);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink);
}
.track-btn:active:not(:disabled) {
  transform: translateY(1px) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--line);
}
.track-btn:disabled { opacity: 0.4; }
.track-pos {
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--ink-soft);
  min-width: 40px;
  text-align: center;
}

/**
 * 手机横屏：高度是硬约束（约 300~400px）。
 */
@media (max-height: 480px) {
  /* 短横屏高度硬约束：题干气泡已由 ActivityFrame 收紧凑，这里再把歌曲页的
     「非必要留白/说明行」压掉，保证底部领星键（finish-zone）始终在屏内。 */
  .song {
    gap: 4px;
  }
  .tabs {
    padding: 2px;
  }
  .under-tip {
    display: none;
  }
  .words-strip {
    max-height: 34px;
    overflow: hidden;
  }
  .chip {
    font-size: 11px;
    padding: 2px 7px;
    min-height: 32px;
  }
  .audio-bar {
    min-height: 48px;
    padding: 4px var(--gap-s);
  }
  /* 横屏高度紧张：进度条收窄、时间隐藏，留空间给歌词与领星键 */
  .transport {
    gap: var(--gap-xs);
  }
  .seek {
    height: 26px;
  }
  .t-time {
    display: none;
  }
  .loop-btn {
    width: 30px;
    height: 30px;
    font-size: 13px;
  }
  .lyrics {
    max-height: 34vh;
    min-height: 48px;
    padding: 6px var(--pad-x);
    padding-bottom: 10px;
  }
  .line {
    font-size: 13px;
  }
}
</style>
