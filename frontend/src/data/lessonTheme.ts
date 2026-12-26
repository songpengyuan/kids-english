/**
 * 每课的场景主题（课时内页的背景装饰）。
 *
 * 为什么需要：8 节课原本只有 `tone` 和 emoji 在变，进入课时后页面骨架完全一样，
 * 孩子感觉不到"这是另一个世界"。主题层用几枚大号淡 emoji 散在四角 + 一层柔光，
 * 让海、丛林、夜晚动物园各有气氛，同时完全不碰玩法组件。
 *
 * 约束：
 *  - 只做装饰，不承载信息（aria-hidden），不挡点击（pointer-events: none）；
 *  - 装饰位置用百分比相对整页，避开中央玩法区；
 *  - 不在样式里写颜色字面量（仓库设计系统守卫拦截），只用透明度与现有 token。
 */
import type { Lesson } from "./lessons";

export interface SceneDecor {
  emoji: string;
  /** 相对整页的百分比位置（左上角为 0,0） */
  x: number;
  y: number;
  /** 字号（px），配合透明度做"远景色块" */
  size: number;
  opacity: number;
  /** 轻微倾斜，避免整齐划一的人工感 */
  rot?: number;
  /**
   * 配了词 = 这个装饰可点读（点一下朗读该英文词）。只给前 3 个（条内实际显示的）
   * 配词；词取孩子听过或即将学的，点到就是一次"场景点读"。
   */
  word?: string;
}

export interface LessonTheme {
  /** 语义 key，同时是根节点 class 后缀（lt-sea / lt-jungle …） */
  key: string;
  /** 中文场景名（暂未展示，留给地图/详情页复用） */
  name: string;
  decor: SceneDecor[];
}

/** 没有专属主题的课（新加课忘了配）用这一套：只有本课 emoji 淡淡漂在右上。 */
function fallbackTheme(lesson: Lesson): LessonTheme {
  return {
    key: "plain",
    name: "通用",
    decor: [{ emoji: lesson.emoji || "✨", x: 82, y: 10, size: 84, opacity: 0.16, rot: -10 }]
  };
}

/** 按课时 id 配主题。新加课时在这里补一行即可（不写就走 fallback，不会白屏）。 */
const THEMES: Record<string, LessonTheme> = {
  l4: {
    key: "sea",
    name: "海上航行",
    decor: [
      { emoji: "⛵", x: 84, y: 12, size: 92, opacity: 0.2, rot: -6, word: "boat" },
      { emoji: "🌊", x: 12, y: 88, size: 96, opacity: 0.18, rot: 4, word: "sea" },
      { emoji: "🐚", x: 88, y: 82, size: 64, opacity: 0.16, rot: 12, word: "shell" }, 
      { emoji: "☁️", x: 16, y: 14, size: 76, opacity: 0.14 }
    ]
  },
  l5: {
    key: "band",
    name: "小乐队",
    decor: [
      { emoji: "🎵", x: 10, y: 16, size: 78, opacity: 0.18, rot: -12, word: "music" },
      { emoji: "🎶", x: 86, y: 20, size: 84, opacity: 0.16, rot: 8, word: "song" },
      { emoji: "🎺", x: 90, y: 84, size: 70, opacity: 0.16, word: "trumpet" }, 
      { emoji: "🥁", x: 8, y: 82, size: 66, opacity: 0.14, rot: -8 }
    ]
  },
  l9: {
    key: "body",
    name: "身体小游戏",
    decor: [
      { emoji: "✋", x: 12, y: 18, size: 84, opacity: 0.16, rot: -10, word: "hand" },
      { emoji: "👆", x: 88, y: 16, size: 76, opacity: 0.18, rot: 10, word: "finger" },
      { emoji: "✨", x: 86, y: 84, size: 70, opacity: 0.16, word: "star" }, 
      { emoji: "🎈", x: 10, y: 86, size: 66, opacity: 0.14, rot: 6 }
    ]
  },
  l10: {
    key: "jungle",
    name: "丛林探险",
    decor: [
      { emoji: "🌴", x: 8, y: 12, size: 96, opacity: 0.2, rot: -6, word: "tree" },
      { emoji: "🌿", x: 90, y: 24, size: 88, opacity: 0.18, rot: 10, word: "leaf" },
      { emoji: "🍃", x: 86, y: 86, size: 74, opacity: 0.16, word: "leaf" }, 
      { emoji: "🐾", x: 14, y: 88, size: 66, opacity: 0.14, rot: -8 }
    ]
  },
  l11: {
    key: "forest",
    name: "森林朋友",
    decor: [
      { emoji: "🌲", x: 10, y: 14, size: 92, opacity: 0.18, rot: -4, word: "tree" },
      { emoji: "🍂", x: 88, y: 18, size: 80, opacity: 0.16, rot: 14, word: "leaf" },
      { emoji: "🍄", x: 88, y: 88, size: 66, opacity: 0.16, word: "mushroom" }, 
      { emoji: "🐾", x: 12, y: 84, size: 62, opacity: 0.14 }
    ]
  },
  l12: {
    key: "city",
    name: "城市巴士",
    decor: [
      { emoji: "🏙️", x: 10, y: 14, size: 86, opacity: 0.16, rot: -4, word: "city" },
      { emoji: "🚦", x: 88, y: 18, size: 72, opacity: 0.18, rot: 8, word: "light" },
      { emoji: "🚏", x: 88, y: 86, size: 70, opacity: 0.16, word: "stop" }, 
      { emoji: "☁️", x: 16, y: 86, size: 72, opacity: 0.13 }
    ]
  },
  l13: {
    key: "night",
    name: "夜晚动物园",
    decor: [
      { emoji: "🌙", x: 84, y: 12, size: 88, opacity: 0.2, rot: -8, word: "moon" },
      { emoji: "⭐", x: 14, y: 16, size: 64, opacity: 0.18, word: "star" },
      { emoji: "⭐", x: 92, y: 44, size: 48, opacity: 0.14 }, 
      { emoji: "🦜", x: 12, y: 86, size: 70, opacity: 0.16, rot: 8 }
    ]
  },
  l15: {
    key: "mothers",
    name: "动物妈妈",
    decor: [
      { emoji: "🦘", x: 10, y: 16, size: 90, opacity: 0.18, rot: -5, word: "kangaroo" },
      { emoji: "🐧", x: 88, y: 20, size: 80, opacity: 0.16, rot: 6, word: "penguin" },
      { emoji: "🐬", x: 90, y: 86, size: 68, opacity: 0.16, rot: -8, word: "dolphin" },
      { emoji: "💗", x: 12, y: 86, size: 66, opacity: 0.16 }
    ]
  },
  l14: {
    key: "zoo",
    name: "动物园",
    decor: [
      { emoji: "🐘", x: 10, y: 16, size: 90, opacity: 0.18, rot: -5, word: "elephant" },
      { emoji: "🦒", x: 88, y: 20, size: 88, opacity: 0.16, rot: 6, word: "giraffe" },
      { emoji: "🐍", x: 90, y: 86, size: 66, opacity: 0.15, rot: -10, word: "snake" }, 
      { emoji: "🐸", x: 12, y: 86, size: 62, opacity: 0.15, rot: 8 }
    ]
  },
  // l17 绘本《Go Away, Big Green Monster》：黑底平涂怪物的世界，
  // 装饰只用课内词（eyes / teeth）点读，第三枚留怪物脸本身
  l17: {
    key: "monster",
    name: "怪物森林",
    decor: [
      { emoji: "👀", x: 86, y: 14, size: 88, opacity: 0.18, rot: -6, word: "eyes" },
      { emoji: "🦷", x: 12, y: 86, size: 80, opacity: 0.16, rot: 6, word: "teeth" },
      { emoji: "👹", x: 90, y: 84, size: 72, opacity: 0.15, rot: 10 }
    ]
  }
};

export function lessonThemeOf(lesson: Lesson | null | undefined): LessonTheme {
  if (!lesson) return { key: "plain", name: "通用", decor: [] };
  return THEMES[lesson.id] ?? fallbackTheme(lesson);
}
