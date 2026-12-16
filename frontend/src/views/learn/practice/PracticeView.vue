<script setup lang="ts">
/**
 * 乐园首页（#/course）—— 「今日冒险岛」逐个铺开（动线 2026-12-16）。
 *
 * 旧版把 10 门课的小岛排成 5×2 一屏全摊给孩子（家长反馈"动线有点问题"）。
 * 现在参考叽里呱啦 / 学而思的「今天学什么 + 学习路径」：
 *  - 首屏一颗最大软胶主门：今天这一课（继续玩 / 开始玩 / 今日冒险），点它直达 #/course/:id；
 *  - 下面「学习足迹」只列已经走过的课（学完 = done、学过一半 = walked，可点回去接着玩）
 *    + 一格下一课虚线剪影（不可点、不露封面和标题）；
 *  - 其余课时藏在后面，只告诉孩子「后面还有 N 课」，不把入口一次全铺出来。
 * 选哪一课 / 下一课是谁的规则见 utils/journey.ts（单测 journey.test.ts）。
 *
 * 色彩全部走 tokens.css 的 --home-* / --adv-* / --sk-*，暗色随 data-theme=dark 切换。
 */
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { Lesson } from "../../../data/lessons";
import { useContentStore } from "../../../stores/content";
import { useProgressStore } from "../../../stores/progress";
import { speak } from "../../../services/speech";
import { buildHomeJourney } from "../../../utils/journey";
import AdventureDoor from "../../../components/home/AdventureDoor.vue";
import LessonIsland from "../../../components/home/LessonIsland.vue";

const content = useContentStore();
const progress = useProgressStore();
const router = useRouter();

/** 课程数据源：后端内容 API 优先（远端详情为准、本地补缺口），离线自动回退本地静态 */
const lessons = content.lessons;

/** 显示顺序：按 date 升序 = 培训班实际上课顺序（无日期的排最后）。 */
const orderedLessons = computed(() =>
  [...lessons].sort((a, b) => (a.date ?? "9999-12-31").localeCompare(b.date ?? "9999-12-31"))
);

/** 首页学习旅程：今日课 + 已走过 + 一格下一课剪影 + 藏在后面的课数 */
const journey = computed(() =>
  buildHomeJourney(orderedLessons.value, {
    record: (id) => progress.progress[id] as Record<string, unknown> | undefined,
    played: (id) => progress.isPlayed(id),
    lastLessonId: progress.lastLesson ?? null,
  })
);

/** 主门指向的课（今天学这一课） */
const mainLesson = computed<Lesson | null>(() => journey.value.current);

/** 主行动文案：有短冒险的课（games 含 cannon）叫「今日冒险」；玩过叫「继续玩」；全新叫「开始玩」 */
const mainLabel = computed(() => {
  const l = mainLesson.value;
  if (!l) return "";
  if (l.games?.includes("cannon")) return "今日冒险";
  return journey.value.currentPlayed ? "继续玩" : "开始玩";
});

/** 点主门 / 已走过的小岛：都直接进本课关卡世界（#/course/:id），不新路由、不进介绍长文 */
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

      <section v-if="journey.walked.length || journey.next" class="islands" aria-label="学习足迹">
        <header class="islands-head">
          <h2 class="islands-title">学习足迹</h2>
          <p v-if="journey.hiddenCount > 0" class="islands-note">
            后面还有 <b>{{ journey.hiddenCount }}</b> 课，学完这一课再铺开
          </p>
          <p v-else-if="journey.allDone" class="islands-note islands-note--done">全部学完啦，真棒！</p>
          <p v-else class="islands-note">学过的课，点回去再玩</p>
        </header>
        <div class="island-rail">
          <LessonIsland
            v-for="step in journey.walked"
            :key="step.lesson.id"
            :lesson="step.lesson"
            :played="true"
            :done="step.status === 'done'"
            :current="false"
            @open="enter(step.lesson)"
          />
          <div v-if="journey.next" class="island-ghost" role="img" aria-label="下一课，还没解锁">
            <span class="island-ghost__cover" aria-hidden="true">?</span>
            <span class="island-ghost__title">下一课</span>
            <span class="island-ghost__sub">学完这一课就亮</span>
          </div>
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
  /* 氛围优先 CSS：清晨的岛（柔光 + 天空 + 远山），不铺整屏大图；暖光只做淡淡一抹 */
  background:
    radial-gradient(90% 52% at 50% 0%, color-mix(in srgb, var(--home-lamp-on) 30%, transparent) 0%, transparent 62%),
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
    calc(var(--gap-l) + 76px);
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
.islands-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px var(--gap-s);
  padding-inline: 2px;
}
.islands-title {
  margin: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--home-island-ink);
  /* 天空是浅蓝/深蓝渐变，标题叠在场景上：用场景底色的柔和对比 */
  text-shadow: 0 1px 0 color-mix(in srgb, var(--home-sky-top) 60%, transparent);
}
.islands-note {
  margin: 0;
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  color: var(--home-island-ink);
  opacity: 0.78;
}
.islands-note b {
  color: var(--brand);
  font-weight: var(--fw-strong);
}
.islands-note--done {
  color: var(--gold);
  font-weight: var(--fw-strong);
  opacity: 1;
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

/* 下一课剪影：虚线壳，不可点、不露封面/标题 */
.island-ghost {
  flex: none;
  width: clamp(104px, 27vw, 148px);
  min-height: clamp(128px, 22vh, 172px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gap-xs);
  padding: var(--gap-s) var(--gap-xs);
  border-radius: var(--radius);
  border: 3px dashed color-mix(in srgb, var(--home-island-edge) 80%, transparent);
  background: color-mix(in srgb, var(--home-island-face) 38%, transparent);
  color: var(--home-island-soft);
  text-align: center;
  user-select: none;
  -webkit-user-select: none;
}
.island-ghost__cover {
  display: grid;
  place-items: center;
  width: clamp(54px, 14vw, 84px);
  height: clamp(54px, 14vw, 84px);
  border-radius: var(--radius-s);
  background: color-mix(in srgb, var(--home-lamp-off) 45%, transparent);
  font-size: clamp(28px, 7vw, 40px);
  font-weight: var(--fw-strong);
  line-height: 1;
}
.island-ghost__title {
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  line-height: 1.18;
}
.island-ghost__sub {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  opacity: 0.85;
  line-height: 1.2;
}

/* 平板/桌面：足迹只露已走过的几颗，横向流式排列（不再 5×2 把所有课铺满） */
@media (min-width: 600px) {
  .home-scroll {
    padding-inline: calc(var(--pad-x) + var(--gap-m));
    /* 左下角常驻乐乐鸟 dock：底部多留一截避免压住最后一行小岛 */
    padding-bottom: max(calc(var(--gap-m) + 64px), calc(env(safe-area-inset-bottom) + 64px));
  }
  .islands-title {
    font-size: var(--fs-body);
  }
  .islands-note {
    font-size: var(--fs-small);
  }
  .island-rail {
    flex-wrap: wrap;
    overflow: visible;
    gap: var(--gap-m);
    margin-inline: 0;
    padding: 0;
  }
  .island-rail > * {
    width: clamp(112px, 11vw, 148px);
    scroll-snap-align: none;
  }
}
</style>
