<script setup lang="ts">
/**
 * BasePageShell —— 页面骨架（设计系统第 ③ 层，可复用基础组件）
 *
 * 消掉子页面里重复了 13 遍的样板：
 *   <div class="view"><HeaderBar …/><div class="view-body">…</div></div>
 *
 * 这个组件存在的目的不只是省代码，而是**保证所有子页面的骨架完全一致**：
 * 顶栏高度、内容区收缩行为、底部安全区以前都是各页自己写的，
 * 于是出现了"有的页面滚得动有的滚不动""有的被 Home 条挡住"这类不一致。
 *
 * 用法（子页面）：
 *   <BasePageShell title="我的卡片" icon="me" @back="router.back()">…</BasePageShell>
 * 用法（首页：无顶栏，可滚动）：
 *   <BasePageShell bare scroll>…</BasePageShell>
 * 用法（居中页：空状态 / 结算）：
 *   <BasePageShell center>…</BasePageShell>
 */
import HeaderBar from "../layout/HeaderBar.vue";
import BasePathIcon from "./BasePathIcon.vue";

withDefaults(
  defineProps<{
    title?: string;
    /** BasePathIcon 名称，渲染在标题左侧 */
    icon?: string;
    showBack?: boolean;
    backLabel?: string;
    close?: boolean;
    showBadges?: boolean;
    /** 首页模式：不渲染顶栏（/course /listen /me 三个首页用） */
    bare?: boolean;
    /** 内容超过一屏时允许纵向滚动 */
    scroll?: boolean;
    /** 内容垂直 + 水平居中（空状态 / 结算页） */
    center?: boolean;
    /**
     * 填充模式：内容区交给页面自己撑满整块剩余空间（`display:flex` 列），
     * 用于"内容本身就是一整块"的页面——英雄详情的 3D 翻转卡、游戏闯关的地图。
     * 这类页面需要内容区参与 flex 分配，否则内部的 `flex:1` 不生效。
     * 顶栏与内容之间的间距（--gap-s）保持不变，全站一致。
     */
    fill?: boolean;
  }>(),
  { showBack: true }
);

const emit = defineEmits<{ back: [] }>();
</script>

<template>
  <div class="view">
    <HeaderBar
      v-if="!bare"
      :show-back="showBack"
      :back-label="backLabel"
      :close="close"
      :show-badges="showBadges"
      @back="emit('back')"
    >
      <template #title>
        <slot name="title">
          <BasePathIcon v-if="icon" :name="icon" class="ps-ico text-brand" />
          <span v-if="title">{{ title }}</span>
        </slot>
      </template>
      <template #right><slot name="right" /></template>
    </HeaderBar>

    <div
      class="view-body"
      :class="{ 'view-body--scroll': scroll, 'view-center': center, 'view-body--fill': fill }"
    >
      <slot />
    </div>
  </div>
</template>


<style>
/* 骨架的模式变体改的是 base.css 里的全局类，所以放在非 scoped 块里 */
.view-body--fill {
  display: flex;
  flex-direction: column;
}
</style>
