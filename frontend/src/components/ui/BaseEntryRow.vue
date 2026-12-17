<script setup lang="ts">
/**
 * BaseEntryRow —— 入口行（设计系统第 ③ 层）
 *
 * 迁移（2026-12-16）：布局/配色从 base.css 全局类迁到 Tailwind token 工具类；
 * 保留 `.entry-row*` 作为语义标记（pages.smoke 断言 `.entry-row--primary` 唯一，
 * ListenView 的 `.course-row .entry-row__body` 微调仍命中）。
 *
 * 两种视觉档位：
 *   - 默认：白底卡片（次要入口）
 *   - primary：品牌蓝实底（**一页只允许一个**，承载"下一步该干嘛"）
 */
import { computed } from "vue";
import { ChevronRight } from "@lucide/vue";
import { useRouter } from "vue-router";

const props = withDefaults(
  defineProps<{
    title: string;
    desc?: string;
    /** 右侧补充说明（如"3 个词"） */
    extra?: string;
    /** 传入则点击直接跳路由 */
    to?: string;
    /** 主行动变体：品牌蓝实底 */
    primary?: boolean;
    arrow?: boolean;
  }>(),
  { arrow: true }
);

const emit = defineEmits<{ click: [] }>();
const router = useRouter();

function onClick() {
  if (props.to) router.push(props.to);
  emit("click");
}

const rootClass = computed(() => [
  "entry-row flex items-center gap-s w-full min-h-tap px-m py-s rounded-card text-left",
  "transition-[transform,box-shadow] duration-fast ease-poppy",
  "active:translate-y-[calc(var(--press)_-_1px)] active:scale-[0.98]",
  props.primary
    ? "entry-row--primary bg-brand text-on-tone shadow-[0_var(--press)_0_var(--brand-dark)] active:shadow-[0_1px_0_var(--brand-dark)]"
    : "bg-card text-ink shadow-card",
]);
</script>

<template>
  <button type="button" :class="rootClass" @click="onClick">
    <slot name="icon" />
    <span class="entry-row__body flex-1 min-w-0 flex flex-col gap-[2px]">
      <span class="entry-row__title block text-body font-heavy text-inherit">
        <slot name="title">{{ title }}</slot>
      </span>
      <span
        v-if="desc || $slots.desc"
        class="entry-row__desc text-small font-mid"
        :class="primary ? 'text-on-tone opacity-[0.85]' : 'text-ink-faint'"
      >
        <slot name="desc">{{ desc }}</slot>
      </span>
    </span>
    <span v-if="extra" class="entry-row__extra flex-none text-small font-mid text-ink-soft">{{ extra }}</span>
    <slot name="right" />
    <ChevronRight
      v-if="arrow"
      class="k-ico entry-row__arrow flex-none text-body"
      :class="primary ? 'text-on-tone opacity-[0.85]' : 'text-ink-faint'"
    />
  </button>
</template>

<style scoped>
/* 主行动是实底蓝，里面的图标砖改成半透明块，避免"色块叠色块" */
.entry-row--primary :deep(.icon-tile) {
  background: color-mix(in srgb, var(--white) 24%, transparent);
  box-shadow: none;
  color: var(--on-tone);
}
</style>
