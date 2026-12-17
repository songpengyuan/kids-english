/**
 * 组件库统一出口（2026-12-17 立）。
 *
 * 为什么要有这个文件：
 * 组件散在 `components/ui/*.vue` 时，页面只能写相对路径 `../ui/XXX.vue`，
 * 层级一变就全改；也看不出"库里到底有什么"。统一从这里 import，配合
 * `scripts/guard-ui.mjs` 的"出口同步"检查，新增组件忘登记会 CI 失败。
 *
 * 分层：
 * - `ui/*.vue`           —— 项目自有的通用件（Base* 为原语壳，其余为业务中立件）
 * - `ui/shadcn/*`        —— shadcn-vue 原语（reka-ui 行为 + cva 变体 + Tailwind 视觉）
 *
 * 用法：import { BaseButton, BaseInput } from "../components/ui";
 */
export { default as AddToHomeDialog } from "./AddToHomeDialog.vue";
export { default as AppDialog } from "./AppDialog.vue";
export { default as BaseButton } from "./BaseButton.vue";
export { default as BaseDrawer } from "./BaseDrawer.vue";
export { default as BaseInput } from "./BaseInput.vue";
export { default as EmojiTile } from "./EmojiTile.vue";
export { default as EmptyState } from "./EmptyState.vue";
export { default as EntryRow } from "./EntryRow.vue";
export { default as IconTile } from "./IconTile.vue";
export { default as MetricTile } from "./MetricTile.vue";
export { default as PageShell } from "./PageShell.vue";
export { default as SectionTitle } from "./SectionTitle.vue";
export { default as SegmentedTabs } from "./SegmentedTabs.vue";
export { default as SkIcon } from "./SkIcon.vue";
export { default as SpeakText } from "./SpeakText.vue";
export { default as SpeakWave } from "./SpeakWave.vue";

/* shadcn 原语层（reka-ui + cva + Tailwind） */
export * from "./shadcn";
