/**
 * shadcn-vue 原语层统一出口。
 *
 * 这些组件基于 reka-ui（headless 行为）+ cva（变体）+ Tailwind（token 映射的视觉），
 * 是本次 UI 框架迁移的新基座。迁移策略见 docs/UI-FRAMEWORK-MIGRATION.md。
 */
export { default as Button } from "./Button.vue";
export { default as Dialog } from "./Dialog.vue";
export { default as Popover } from "./Popover.vue";
export { default as Progress } from "./Progress.vue";
export { default as Switch } from "./Switch.vue";
export { default as Tabs } from "./Tabs.vue";
export { buttonVariants } from "./button-variants";
export type { ButtonVariantsProps } from "./button-variants";
