/**
 * ===== 全局共享类型 =====
 * 跨组件复用的 Props / Emits / 枚举类型放这里，避免每个文件重复定义。
 */

/** 卡片色调（与 tokens.css 的 7 色卡片色调板一一对应，是唯一的彩色来源） */
export type Tone = "blue" | "green" | "orange" | "purple" | "pink" | "teal" | "gold";

/**
 * 按钮变体。
 * - `green`/`blue`/`orange`/`gray`：组件库自带的软胶立体面（视觉由 cva 决定）；
 * - `plain`：**只给语义与热区，不加任何库视觉**——用于外观已由自身 scoped 样式
 *   定义的可点块（关卡格、游戏靶、选项卡、整卡按钮）。DOM 仍是原生 `<button>`，
 *   全局 reset（透明底/继承字色/去边框）继续生效，视觉零变化。
 */
export type ButtonVariant = "green" | "blue" | "orange" | "gray" | "plain";

/** 播放循环模式 */
export type RepeatMode = "off" | "all" | "one";

/** 磨耳朵子 tab */
export type ListenSubTab = "songs" | "videos" | "clips";

/** 答题反馈类型 */
export type FeedbackType = "correct" | "wrong" | null;

/** 录音评分 */
export type SpeakGrade = "perfect" | "good" | "retry";

/** 卡片稀有度 */
export type CardRarity = "N" | "R" | "SR" | "SSR";

/** 孩子档案（后端返回） */
export interface Child {
  id: number;
  name: string;
  avatar?: string | null;
  /** 出生日期 YYYY-MM-DD（可空=未填写） */
  birthDate?: string | null;
}

/** 课程概要（内容 API 列表项） */
export interface LessonSummary {
  id: string;
  order_no: number;
  title: string;
  title_zh: string;
  emoji: string;
  tone: string;
  type: string;
  date?: string | null;
}

/**
 * 课内玩法的统一对外事件契约（2026-12-17 由 `defineEmits(["done","progress","total","home"])`
 * 的数组式声明收口而来）。
 *
 * 数组式声明等于放弃类型：模板里 `$emit("progess", …)` 拼错、载荷传错都编译通过。
 * 这里用**元组载荷**表达：`done` 关星、`progress` 进度百分比、`total` 总量、`home` 无载荷回首页。
 */
export type ActivityEmits = {
  done: [stars: number];
  progress: [percent: number];
  total: [count: number];
  home: [];
};
