<script setup lang="ts">
/**
 * 自由练习首页（阶段 2-2：从 HomePage 拆分）——课时卡片网格（**上下滚动**）。
 *
 * 2026-09-28：课程列表从"翻页"改为"上下滚动"——后续课程会越加越多，
 * 滚动浏览比翻页轻松，也更贴近 App 首页"往下滑看全部课"的惯用节奏。
 *
 * 2026-10 设计系统统一：
 *  · 删掉三块早已不再渲染的死样式（闯关入口 game-map-entry / 快捷引导 q-link / gme-*），
 *    它们对应的模板此前已移除，只剩 CSS 悬在那里；
 *  · 删掉本页私有的 `.tone-*` 调色板——它和 base.css 的全局同名工具类**撞名**，
 *    而且 scoped 的 `[data-v-*]` 让局部的优先级更高，导致这一页的卡片配色是全站唯一的
 *    （比如 blue 是 #4a90d9，其它页是 #1cb0f6）。删掉后自动落回全站统一色板，
 *    连立体投影/贴纸描边/按下手感也一并统一；
 *  · 色值/字号/圆角/间距全部改回 token；横向 padding 由外层 .view 提供，去掉重复的那一层。
 */
import { computed } from "vue";
import { coreActivityKeys, type Lesson } from "../../../data/lessons";
import { useContentStore } from "../../../stores/content";
import { useProgressStore } from "../../../stores/progress";
import { useRouter } from "vue-router";
import { speak } from "../../../services/speech";
import { Check } from "@lucide/vue";
import { emojiCoverUrl } from "../../../utils/emojiCover";

const content = useContentStore();
const progress = useProgressStore();
/** 课程数据源：后端内容 API 优先（远端详情为准、本地补缺口），离线自动回退本地静态 */
const lessons = content.lessons;
/** 显示顺序：按 date 升序 = 培训班实际上课顺序（无日期的排最后）。
 *  排序事实归数据层——曾经手写 OFFICIAL_ORDER 课时 id 列表，l10 上线时漏改
 *  被排到末尾，新课也会继续漏；改由 date 派生后加课零改动。
 *  注意与 content store 的 id 数值序是两个口径：那个服务"下一课"推进语义。 */
const filteredLessons = computed(() =>
  [...lessons].sort((a, b) => (a.date ?? "9999-12-31").localeCompare(b.date ?? "9999-12-31"))
);
const router = useRouter();

function enter(l: Lesson) {
  speak(l.title, { ttsOnly: true });
  // 课程卡先进课程详情页（介绍 + 进度 + 需加强的词），点“开始学习”再进关卡列表
  router.push(`/course/${l.id}/about`);
}
</script>

<template>
  <div class="practice">
    <!-- 课程列表：竖滑双列大卡片（汽水音乐风） -->
    <div class="stage">
      <div class="course-grid">
        <button
          v-for="(l, i) in filteredLessons"
          :key="l.id"
          class="lesson-card anim-pop"
          :class="'tone-' + l.tone"
          :style="{ animationDelay: i * 0.04 + 's' }"
          @click="enter(l)"
        >
          <!-- 课程封面：原创自托管图（跨端一致），资产集外回退 emoji 文本 -->
          <img
            v-if="emojiCoverUrl(l.emoji)"
            class="card-emoji card-emoji--img"
            :src="emojiCoverUrl(l.emoji)!"
            alt=""
          />
          <span v-else class="card-emoji" aria-hidden="true">{{ l.emoji }}</span>
          <div class="card-text">
            <span class="card-title">{{ l.title }}</span>
            <span class="card-sub">{{ l.titleZh }}</span>
          </div>
          <span v-if="progress.isCompleted(l.id, coreActivityKeys(l))" class="card-done">
            <Check class="k-ico" />
          </span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.practice {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
}

/* 滚动列表：占满剩余高度，课多了往下滑 */
.type-tabs {
  margin: var(--gap-s) 0 var(--gap-m);
}
.stage {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  /* 顶一档间距：首行卡片不贴刘海/状态栏，随内容一起滚走 */
  padding-top: var(--gap-m);
}
.stage::-webkit-scrollbar {
  display: none;
}

/* 双列大卡片网格 */
.course-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--gap-s);
}
/* 彩色卡片的背景/投影/文字色由全局 .tone-* 工具类注入，这里只描述"卡片自己的形状" */
.lesson-card {
  position: relative;
  border-radius: var(--radius);
  aspect-ratio: 4 / 5;
  padding: var(--gap-l);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  overflow: hidden;
  text-align: left;
  transition: transform var(--dur-fast) var(--ease-out);
  /* 让下面的 emoji 能按「卡片宽度」而不是「视口宽度」定字号 */
  container-type: inline-size;
}
/* 大 emoji 作为背景装饰 */
.card-emoji {
  position: absolute;
  right: 3%;
  top: 5%;
  /* 兜底：不支持容器查询单位（cqw）的旧浏览器仍用视口钳制 */
  font-size: clamp(56px, 12vw, 96px);
  /* 按卡片宽度取 40%：2 列手机卡 / 3 列 iPad 卡 / 4 列方卡都保持同一占比。
     之前用 vw（clamp 80~130px）在 4 列方卡上会涨到 130px，直接压住标题文字；
     在 2 列窄卡上又顶到 80px 下限，显得过大。 */
  font-size: 52cqw;
  line-height: 1;
  opacity: 0.95;
  /* 这里**不能**加 filter: drop-shadow —— 彩色 emoji 走 COLRv1 字形，
     Chrome 取整块字形栅格做阴影形状，会在卡面上留下一块方形色晕
     （手机 2 列窄卡尤其明显，看起来像一张方图糊在封面上）。
     要立体感请用卡片自身的投影，别给 emoji 加 filter。 */
}
/* 封面图版：与文本 emoji 同位同占比（SVG 方形，宽度即高度）。
 * SVG 是 img 元素（透明底），drop-shadow 阴影贴形——与 COLRv1 字形 emoji
 * 的方形色晕问题不同，这里安全；亮色卡上浅色图标（如 l5 小号）不再发飘 */
.card-emoji--img {
  width: 52cqw;
  height: 52cqw;
  object-fit: contain;
  filter: drop-shadow(0 3px 5px rgba(0, 0, 0, 0.14));
}
.card-text {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: var(--gap-xs);
}
.card-title {
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  text-shadow: var(--tone-ink-shadow);
  line-height: 1.2;
}
.card-sub {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  opacity: 0.85;
  text-shadow: var(--tone-ink-shadow);
}
/* 已完成角标：白底绿勾，取全局覆盖层色与语义成功色 */
.card-done {
  position: absolute;
  top: var(--gap-s);
  right: var(--gap-s);
  font-size: var(--fs-small);
  width: 2em;
  height: 2em;
  border-radius: var(--radius-pill);
  background: var(--overlay);
  color: var(--ok);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
}

/* 3 列：宽屏档边界 600（与 tokens.css / useViewport.isNarrow 同刀口），
 * iPad mini 竖屏 744 也能拿到 3 列而不是手机档的 2 列。 */
@media (min-width: 600px) {
  .course-grid {
    grid-template-columns: 1fr 1fr 1fr;
    gap: var(--gap-m);
  }
}

/* iPad 横屏 / 桌面宽窗：4:5 竖版卡在高约 540px 的滚动容器里一行都放不下第二张，
 * 第二行只露半截又没有滚动提示，孩子以为只有 3 课。
 * 改 4 列方形卡：8 课以内两行正好一屏放完，课再多滚动也只差一点点。
 *
 * 这一条**故意留在 768**（不跟值档降到 600）：4 列是结构改动，需要真实横向余量。
 * 若降到 600，iPhone SE 横屏（667×375）会命中它——可用高只剩约 275px，
 * 4 列方形卡（约 160px）只能露 1.5 行且无滚动提示，正好复现上面那个"以为只有 3 课"的 bug。 */
@media (min-width: 768px) and (orientation: landscape) {
  .course-grid {
    grid-template-columns: repeat(4, 1fr);
  }
  .lesson-card {
    aspect-ratio: 1 / 1;
  }
}
</style>
