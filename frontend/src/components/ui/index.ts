/**
 * 组件库统一出口（2026-12-17 立，2026-12-17 命名收口）。
 *
 * 为什么要有这个文件：
 * 组件散在 `components/ui/*.vue` 时，页面只能写相对路径 `../ui/XXX.vue`，
 * 层级一变就全改；也看不出"库里到底有什么"。统一从这里 import，配合
 * `scripts/guard-ui.mjs` 的"出口同步 + 命名"检查，忘登记或名字不合规都会 CI 失败。
 *
 * 命名硬规则：
 * - `ui/*.vue`    —— 项目自有通用件，**一律 `Base*`**（Base = 无业务语义的视觉/交互原语）
 * - `ui/shadcn/*` —— shadcn-vue 原语，保留上游原名（Button / Dialog / Tabs / Popover / Progress），
 *                   加前缀会破坏与 shadcn 文档、CLI、上游 diff 的对照
 * - `ui` 之外     —— 业务组件，按域目录命名（lesson/ game/ rewards/ …），
 *                   禁止 `Base*` / `App*` 前缀，禁止与库内组件重名
 *
 * 用法：import { BaseButton, BaseInput } from "../components/ui";
 */
export { default as BaseButton } from "./BaseButton.vue";
export { default as BaseDialog } from "./BaseDialog.vue";
export { default as BaseDrawer } from "./BaseDrawer.vue";
export { default as BaseEmojiTile } from "./BaseEmojiTile.vue";
export { default as BaseEmptyState } from "./BaseEmptyState.vue";
export { default as BaseEntryRow } from "./BaseEntryRow.vue";
export { default as BaseIconTile } from "./BaseIconTile.vue";
export { default as BaseInput } from "./BaseInput.vue";
export { default as BaseMetricTile } from "./BaseMetricTile.vue";
export { default as BasePageShell } from "./BasePageShell.vue";
export { default as BasePathIcon } from "./BasePathIcon.vue";
export { default as BaseProgress } from "./BaseProgress.vue";
export { default as BaseSectionTitle } from "./BaseSectionTitle.vue";
export { default as BaseSegmentedTabs } from "./BaseSegmentedTabs.vue";
export { default as BaseSkeuoIcon } from "./BaseSkeuoIcon.vue";
export { default as BaseSpeakText } from "./BaseSpeakText.vue";
export { default as BaseSpeakWave } from "./BaseSpeakWave.vue";

/* shadcn 原语层（reka-ui + cva + Tailwind） */
export * from "./shadcn";
