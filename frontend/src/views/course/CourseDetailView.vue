<script setup lang="ts">
/**
 * 课程详情页（#/course/:id 课时本位，?view=game|menu 切地图/卡片）——统一入口。
 *
 * 两个视图共用同一个 header（标题/返回/资源 badges），右上角切换：
 *  - game：本课关卡卡片列表（孩子主入口，默认；2026-11 由蛇形地图重设计为大卡列表）
 *  - menu：学习卡片目录（家长陪练视角，按玩法选）
 *
 * 点玩法卡跳闯关玩法页（/course/:id/game/quest?step=），做完回此页（默认落列表视图）。
 */
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import BasePageShell from "../../components/ui/BasePageShell.vue";
import LessonLevelList from "../../components/game/LessonLevelList.vue";
import LessonMenu from "../../components/lesson/LessonMenu.vue";
import LessonThemeBanner from "../../components/lesson/LessonThemeBanner.vue";
import { activityKeys, actDisplayName, getLesson as getLocalLesson, splitActKey, type Lesson } from "../../data/lessons";
import type { QuestAct } from "../../composables/useQuest";
import { useContentStore } from "../../stores/content";
import { speak, speakZh } from "../../services/speech";
import { useProgressStore } from "../../stores/progress";
import { BookOpen, Headphones, Layers, Link2, MessageCircle, Mic, Music, PenLine, RotateCw } from "@lucide/vue";
import { emojiCoverUrl } from "../../utils/emojiCover";
import BaseButton from "../../components/ui/BaseButton.vue";

const route = useRoute();
const router = useRouter();
const content = useContentStore();
const progress = useProgressStore();

// KeepAlive include 需要稳定组件名（缓存后回地图才有解锁闪光动画）
defineOptions({ name: "CourseDetailView" });

const lessonId = computed(() => route.params.id as string);
const lesson = ref<Lesson | null>(getLocalLesson(lessonId.value));
watch(
  lessonId,
  async (id) => {
    lesson.value = getLocalLesson(id) ?? null;
    const remote = await content.getLesson(id);
    if (remote && lessonId.value === id) lesson.value = remote;
  },
  { immediate: true }
);

/* 进课详情时静默预取该课词音（几 KB 小文件，首次点读零延迟；重复访问时
   SW 缓存命中零网络，无成本）。离线包下载入口统一收在家长中心设置区。 */
watch(lesson, (l) => {
  if (!l) return;
  for (const w of l.words) {
    if (w.audio) fetch(w.audio).catch(() => {});
  }
});

/** 视图：game=关卡世界（默认），menu=卡片目录。全课统一一套关卡世界（旧的 l12 路径原型已并回） */
const view = ref<"game" | "menu">(
  route.query.view === "menu" ? "menu" : "game"
);
watch(view, (v) => {
  router.replace({ query: { ...route.query, view: v } });
});
// 本页被 KeepAlive 缓存：从玩法回跳（?view=game 重定向进来）时组件不重建，
// 必须跟着路由 query 同步视图，否则停留在上次离开时的视图上
watch(
  () => route.query.view,
  (v) => {
    if (v === "menu" || v === "game") view.value = v;
  }
);

function goBack() {
  void router.push("/course");
}

/** 标题点读英文课名（孩子看到的都能发音） */
function speakTitle() {
  if (lesson.value) void speak(lesson.value.title, { ttsOnly: true });
}

/** 玩法清单（与 LessonView 同源：activityKeys 是唯一顺序来源）。
 *  图标用 lucide 组件（曾经传 "ear" 之类字符串，<component :is> 渲染不出 → 瓷片空白）；
 *  星数取进度 store（曾经不传，玩过的玩法也看不到星标）。 */
const ACT_META: Record<string, { name: string; tone: string; icon: unknown }> = {
  song: { name: "唱童谣", tone: "green", icon: Music },
  learn: { name: "学单词", tone: "orange", icon: BookOpen },
  quiz: { name: "听音选图", tone: "blue", icon: Headphones },
  memory: { name: "翻牌记忆", tone: "blue", icon: Layers },
  match: { name: "连一连", tone: "purple", icon: Link2 },
  speak: { name: "跟读", tone: "pink", icon: Mic },
  order: { name: "拼句子", tone: "teal", icon: PenLine },
  talk: { name: "亲子对话", tone: "teal", icon: MessageCircle },
  spinner: { name: "转盘", tone: "orange", icon: RotateCw },
};
const activities = computed<(QuestAct & { stars?: number })[]>(() => {
  const l = lesson.value;
  if (!l) return [];
  const p = progress.progress[l.id];
  return activityKeys(l).map((key) => {
    // 词群入口化：key 可能是复合键（learn:colors），图标/色调按裸玩法查，
    // 显示名用 actDisplayName（学单词·颜色）
    const m = ACT_META[splitActKey(key).act] || { name: key, tone: "blue", icon: Music };
    return {
      key,
      name: actDisplayName(key, l),
      tone: m.tone,
      icon: m.icon,
      game: splitActKey(key).act,
      stars: (p?.[key as keyof typeof p] as number) || 0,
    } as QuestAct & { stars?: number };
  });
});

/** 课程完成度（与闯关地图同一口径：玩过的玩法数 / 总玩法数） */
const lessonProgress = computed(() => {
  const l = lesson.value;
  if (!l) return 0;
  const p = progress.progress[l.id];
  const keys = activityKeys(l);
  const completed = (p?.completed as string[] | undefined) || [];
  const done = keys.filter((k) => completed.includes(k)).length;
  return Math.min(100, Math.round((done / keys.length) * 100));
});

function openActivity(key: string) {
  // 词群入口化：复合键（learn:colors）跳裸玩法路径 + ?group= 锁群
  const { act, group } = splitActKey(key);
  const path = `/course/${lessonId.value}/${act === "quiz" ? "hear" : act}`;
  void router.push(group ? { path, query: { group } } : { path });
}
</script>

<template>
  <!-- 不显示星/贝壳/连击徽章（2026-10-25 用户口径）：右上角已有地图/卡片切换，
       数据徽章挤在一起抢注意力，孩子看数据去「我的」页 -->
  <BasePageShell
    fill
    back-label="返回"
    @back="goBack"
  >
    <template #title>
      <BaseButton variant="plain"
        v-if="lesson"
        type="button"
        class="hdr-title-tap"
        aria-label="朗读课程名"
        @click="speakTitle"
      >
        <span class="hdr-title-emoji">
          <!-- 课程小封面：自托管图优先（跨端一致），资产集外回退 emoji 文本 -->
          <img
            v-if="emojiCoverUrl(lesson.emoji)"
            class="hdr-emoji-img"
            :src="emojiCoverUrl(lesson.emoji)!"
            alt=""
          />
          <template v-else>{{ lesson.emoji }}</template>
        </span>
        {{ lesson.title || "课程" }}
      </BaseButton>
      <span v-else>课程</span>
    </template>
    <!-- 右上角：地图 / 卡片目录 切换 -->
    <template #right>
      <div class="view-switch">
        <BaseButton variant="plain"
          class="view-switch__btn"
          :class="{ on: view === 'game' }"
          @click="view = 'game'"
          aria-label="闯关地图"
          title="闯关地图"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h6a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8h6"/></svg>
        </BaseButton>
        <BaseButton variant="plain"
          class="view-switch__btn"
          :class="{ on: view === 'menu' }"
          @click="view = 'menu'"
          aria-label="学习卡片"
          title="学习卡片"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
        </BaseButton>
      </div>
    </template>

    <!-- 每课主题条：本课的场景名 + 主题色，先于内容出现，让孩子知道进了哪个世界 -->
    <LessonThemeBanner v-if="lesson" :lesson="lesson" />

    <!-- game 视图：关卡世界（分站纵向旅程，iPad 横屏两列不裁切） -->
    <LessonLevelList v-if="lesson && view === 'game'" :lesson="lesson" />

    <!-- 卡片目录视图 -->
    <div v-else-if="view === 'menu'" class="menu-wrap">
      <LessonMenu
        :activities="activities"
        :progress="lessonProgress"
        @open-song="speakZh('唱童谣'); openActivity('song')"
        @open-learn="speakZh('学单词'); openActivity('learn')"
        @open-activity="(a) => { speakZh(a.name); openActivity(a.key); }"
      />
    </div>
  </BasePageShell>
</template>

<style scoped>
/* 顶栏行内课程小封面：跟字号缩放（原创自托管封面图，跨端一致） */
.hdr-emoji-img {
  width: 1.2em;
  height: 1.2em;
  object-fit: contain;
  vertical-align: -0.18em;
}
.hdr-title-tap {
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: var(--gap-xs) var(--gap-s);
  border-radius: var(--radius);
  cursor: pointer;
}
.hdr-title-tap:active {
  background: color-mix(in srgb, var(--ink) 10%, transparent);
}

.view-switch {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: var(--brand-soft);
}
.view-switch__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* 默认按触屏给 44（iPad 是主设备，孩子的指尖点不准 32）；
     鼠标设备在下方 fine 断点里收窄回 36，省出标题空间。 */
  width: 44px;
  height: 44px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
  transition: all 0.15s;
}
.view-switch__btn.on {
  background: var(--brand);
  color: var(--on-tone);
}
/* 鼠标/触控板：图标 18px 配 36 的正方形已经够点，不必占 44 */
@media (hover: hover) and (pointer: fine) {
  .view-switch__btn {
    width: 36px;
    height: 36px;
  }
}
.menu-wrap {
  padding: var(--gap-m);
  overflow-y: auto;
}
</style>
