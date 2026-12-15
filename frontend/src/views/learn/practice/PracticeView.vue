<script setup lang="ts">
/**
 * 乐园首页（#/course）—— 「今日冒险岛」（2026-12-15 全站游戏化 · 波 A）
 *
 * 孩子第一眼看到的是「今天玩什么」，不是课程列表网页：
 *  - 首屏一颗最大软胶主门：「继续玩」或「今日冒险」；
 *       有进行中的课 → 进那课地图；没有 → 进度里最近一课（_last）；没有进度 → 第一课。
 *  - 下面横向课时小岛（图 + 英文短标题 + 指示灯）：点岛直达 #/course/:id 关卡世界，
 *       不再经过 #/course/:id/about 介绍长文（介绍页降为家长/次入口）。
 *  - 色彩全部走 tokens.css 的 --home-* / --adv-* / --sk-*，暗色随 data-theme=dark 切换。
 *
 * 历史：2026-09-28 起是上下滚动双列课程卡；课程进度键/奖励口径不在本文件。
 */
import { computed } from "vue";
import { useRouter } from "vue-router";
import { activityKeys, type Lesson } from "../../../data/lessons";
import { useContentStore } from "../../../stores/content";
import { useProgressStore } from "../../../stores/progress";
import { speak } from "../../../services/speech";
import AdventureDoor from "../../../components/home/AdventureDoor.vue";
import LessonIsland from "../../../components/home/LessonIsland.vue";

const content = useContentStore();
const progress = useProgressStore();
const router = useRouter();

/** 课程数据源：后端内容 API 优先（远端详情为准、本地补缺口），离线自动回退本地静态 */
const lessons = content.lessons;

/** 显示顺序：按 date 升序 = 培训班实际上课顺序（无日期的排最后）。
 *  排序事实归数据层——曾经手写 OFFICIAL_ORDER 课时 id 列表，l10 上线时漏改
 *  被排到末尾，新课也会继续漏；改由 date 派生后加课零改动。 */
const orderedLessons = computed(() =>
  [...lessons].sort((a, b) => (a.date ?? "9999-12-31").localeCompare(b.date ?? "9999-12-31"))
);

/** 有进度但尚未整课通关（短冒险完成 ≠ 整课通关：仍按 activityKeys 口径判定） */
function inProgress(l: Lesson): boolean {
  return progress.isPlayed(l.id) && !progress.isCompleted(l.id, activityKeys(l));
}

/** 主门指向的课：进行中 → 最近（_last）→ 玩过的课 → 第一课 */
const mainLesson = computed<Lesson | null>(() => {
  const ordered = orderedLessons.value;
  if (!ordered.length) return null;
  const last = progress.lastLesson ? ordered.find((l) => l.id === progress.lastLesson) ?? null : null;
  if (last && inProgress(last)) return last;
  const doing = ordered.find((l) => inProgress(l));
  if (doing) return doing;
  if (last) return last;
  return ordered.find((l) => progress.isPlayed(l.id)) ?? ordered[0];
});

/** 主行动文案：有短冒险的课（games 含 cannon）叫「今日冒险」，其余叫「继续玩」 */
const mainLabel = computed(() =>
  mainLesson.value?.games?.includes("cannon") ? "今日冒险" : "继续玩"
);

function isPlayed(l: Lesson): boolean {
  return progress.isPlayed(l.id);
}
function isDone(l: Lesson): boolean {
  return progress.isCompleted(l.id, activityKeys(l));
}

/** 点主门 / 小岛：都直接进本课地图（#/course/:id），不新路由、不进介绍长文 */
function enter(l: Lesson | null) {
  if (!l) return;
  speak(l.title, { ttsOnly: true });
  void router.push(`/course/${l.id}`);
}
</script>

<template>
  <div class="home">
    <div class="home-scroll">
      <div v-if="mainLesson" class="home-hero">
        <AdventureDoor :lesson="mainLesson" :label="mainLabel" @open="enter(mainLesson)" />
      </div>

      <section class="islands" aria-label="课时小岛">
        <h2 class="islands-title">课时小岛</h2>
        <div class="island-rail">
          <LessonIsland
            v-for="l in orderedLessons"
            :key="l.id"
            :lesson="l"
            :played="isPlayed(l)"
            :done="isDone(l)"
            :current="l.id === mainLesson?.id"
            @open="enter(l)"
          />
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin-inline: calc(var(--pad-x) * -1);
  /* 氛围优先 CSS：玩具岛天空 + 远山，不铺整屏大图 */
  background:
    radial-gradient(120% 70% at 50% 0%, var(--home-lamp-on) 0%, transparent 46%),
    linear-gradient(180deg, var(--home-sky-top) 0%, var(--home-sky-bottom) 58%, var(--home-hill) 100%);
  border-radius: var(--radius) var(--radius) 0 0;
  overflow: hidden;
}
.home-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  display: flex;
  flex-direction: column;
  gap: var(--gap-m);
  padding:
    max(var(--gap-m), env(safe-area-inset-top))
    var(--pad-x)
    var(--gap-l);
}
.home-scroll::-webkit-scrollbar {
  display: none;
}
.home-hero {
  flex: none;
}
.islands {
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
  min-height: 0;
}
.islands-title {
  margin: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--home-island-ink);
  /* 天空是浅蓝/深蓝渐变，标题叠在场景上：用场景底色的柔和对比 */
  text-shadow: 0 1px 0 color-mix(in srgb, var(--home-sky-top) 60%, transparent);
}
.island-rail {
  display: flex;
  gap: var(--gap-s);
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x proximity;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  /* 左右出血到页面边：横滑时小岛能从屏幕边滑出去 */
  margin-inline: calc(var(--pad-x) * -1);
  padding: var(--gap-xs) var(--pad-x) calc(var(--gap-m) + var(--sk-depth-sm));
}
.island-rail::-webkit-scrollbar {
  display: none;
}
.island-rail > * {
  scroll-snap-align: start;
}

@media (min-width: 600px) {
  .home-scroll {
    padding-inline: calc(var(--pad-x) + var(--gap-m));
  }
  .island-rail {
    margin-inline: 0;
    padding-inline: 0;
  }
}
</style>
