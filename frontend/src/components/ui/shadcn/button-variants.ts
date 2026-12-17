/**
 * Button 变体（cva）—— shadcn-vue 原语的变体定义。
 *
 * 架构要点：
 * - 所有视觉值仍是 var(--token) 引用（Tailwind arbitrary values），**不写颜色字面值**；
 *   因此暗黑主题自动反转、guard-tokens 继续只认 tokens.css 这一层。
 * - `min-h-tap` 落实「大热区」（--tap-min：手机 52 / 宽屏 64）。
 * - `active:` 按压位移落实「强反馈」的视觉部分；触觉/音效由 useFeedback 按语义叠加。
 * - `audience` 变体落实「双角色隔离」：孩子端大字号强引导，家长端紧凑。
 */
import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-[0.4em]',
    'min-h-tap', // 大热区：≥ --tap-min（原则 2.1）
    'rounded-tile text-on-tone font-mid',
    'transition-[transform,box-shadow] duration-fast',
    'active:translate-y-[calc(var(--press)_-_1px)] active:scale-[var(--sk-press-scale)]',
    // 禁用态对齐原 .k-btn:disabled：明显变灰、去掉下压反馈（不能只靠透明度，
    // 孩子分不清"没点中"还是"不让点"）。
    'disabled:bg-none disabled:bg-[var(--btn-off-bg)] disabled:text-[var(--btn-off-ink)]',
    'disabled:shadow-[0_var(--press)_0_var(--btn-off-deep)] disabled:pointer-events-none',
  ].join(' '),
  {
    variants: {
      variant: {
        // green 是历史名，实际等于品牌蓝（--green 是 --brand 别名），保留契约。
        // 立体面走 .k-surface utility（光效单点维护），这里只切 --surface-* 变量。
        green: 'k-surface [--surface-face:var(--brand)] [--surface-edge:var(--brand-dark)]',
        blue: 'k-surface [--surface-face:var(--blue)] [--surface-edge:var(--blue-dark)]',
        orange: 'k-surface [--surface-face:var(--orange)] [--surface-edge:var(--orange-dark)]',
        gray: 'k-surface [--surface-face:var(--btn-plain-bg)] [--surface-edge:var(--btn-plain-deep)] [--surface-ink:var(--ink)]',
        // 卡片面图标钮（静音/主题切换）：沿用软胶立体投影语言，但不叠高光渐变
        card: 'bg-card text-ink-soft shadow-card',
      },
      size: {
        md: 'text-btn px-[clamp(20px,3vw,32px)] py-[clamp(10px,1.8vh,14px)]',
        lg: 'text-title px-[clamp(28px,4vw,48px)] py-[clamp(14px,2.4vh,20px)]',
        // 正方形图标钮：热区取 --tap-min，圆角胶囊，字号随视口流体缩放
        icon: 'w-[var(--tap-min)] h-[var(--tap-min)] rounded-capsule p-0 text-[clamp(18px,min(3.4vh,2.8vw),26px)]',
      },
      block: {
        true: 'w-full',
        false: '',
      },
      audience: {
        kid: '', // 默认即孩子端（大热区/大字号）
        parent: 'min-h-[38px] text-small rounded-[var(--radius-s)]', // 家长端紧凑，用于表单区
      },
    },
    defaultVariants: {
      variant: 'green',
      size: 'md',
      block: false,
      audience: 'kid',
    },
  }
);

/**
 * 显式声明变体 props（不要写 Parameters<typeof buttonVariants>[0]）：
 * vue-tsc 能解析该索引类型，但 vitest 的 @vue/compiler-sfc 会报
 * "Failed to resolve index type into finite keys"，导致 SFC 无法编译。
 */
export interface ButtonVariantsProps {
  /**
   * `plain` 由 Button.vue 短路：不套 cva 视觉，只保留 `<button>` 语义与热区，
   * 外观交给调用方（游戏靶、关卡格、选项卡、整卡按钮）。
   */
  variant?: "green" | "blue" | "orange" | "gray" | "card" | "plain";
  size?: "md" | "lg" | "icon";
  block?: boolean;
  audience?: "kid" | "parent";
}
