/**
 * 领域事件（Domain Events）—— 学习行为的事实记录（阶段 1 · 2026-12-16，见 ADR-008）
 *
 * 设计约定：
 * - **过去式命名**：事件表达"已经发生了什么"（item_answered / session_completed），
 *   不是"请做什么"的命令。命令（开箱、兑换）仍由 store / 交互流程承担。
 * - **只描述事实，不携带 UI 状态**：没有动画类名、DOM、组件引用；表现层通过
 *   useActivityRuntime 的 hooks 注入。同一份事件既能驱动本地投影，也能原样
 *   作为阶段 2 自适应出题的信号源。
 * - **载荷最小化**：只带投影器与学习引擎需要的最小字段；课时/词面信息由消费方
 *   按 id 查数据层，不把整个 Word 对象塞进事件。
 */

/** 会话场景：课内玩法 vs 到期复习（复习答对额外计入今日目标「复习 N 词」） */
export type ActivitySource = "lesson" | "review";

/** 答完一题（答对 / 答错选错选项） */
export interface ItemAnsweredPayload {
  /** 词所属课时（跨课同 id 词靠 lessonId + wordId 定位） */
  lessonId: string;
  wordId: string;
  /** 是否答对；答错 = 选了错误选项（探索/反复听不算错，走 word_seen） */
  correct: boolean;
  /** 是否第一下就答对（星级依据；阶段 2 难度校准也要用） */
  firstTry: boolean;
  /** 来源玩法 key（quiz / review / ...） */
  activity: string;
  /** 会话场景 */
  source: ActivitySource;
}

/** 看到/探索一个词（看图学词、答对后再点其他图卡等），只计「见过」不计对错 */
export interface WordSeenPayload {
  lessonId: string;
  wordId: string;
  activity: string;
}

/** 一次真实张口尝试（跟读 / 亲子对话语音尝试，鼓励向、不计对错） */
export interface SpeakAttemptedPayload {
  activity: string;
  lessonId?: string;
  wordId?: string;
}

/** 一次玩法会话结算完成（课时级：星数、今日学情、连击新学关卡、埋点） */
export interface SessionCompletedPayload {
  lessonId: string;
  /** 玩法 key（可能是复合键，如 learn:colors） */
  activity: string;
  /** 本次会话获得的星数（0~3） */
  stars: number;
  /** 本次会话时长（秒，可带小数；各投影器按自己的口径取整） */
  durationSec: number;
  /** 是否该玩法首次通关（连击「新学 1 关」的依据） */
  firstTime: boolean;
}

/** 每日目标刚刚达成（由连击投影器派生，供庆祝/成就等下游消费） */
export interface DailyGoalReachedPayload {
  /** 本地日期 YYYY-MM-DD */
  date: string;
  /** 达成时的连续学习天数 */
  streak: number;
}

/** 事件名 → 载荷类型（新增事件在这里登记，全链路类型自动收口） */
export interface DomainEventPayloads {
  item_answered: ItemAnsweredPayload;
  word_seen: WordSeenPayload;
  speak_attempted: SpeakAttemptedPayload;
  session_completed: SessionCompletedPayload;
  daily_goal_reached: DailyGoalReachedPayload;
}

export type DomainEventType = keyof DomainEventPayloads;

/** 总线内流转的事件信封：类型 + 载荷 + 发生时间 */
export interface DomainEvent<K extends DomainEventType = DomainEventType> {
  type: K;
  payload: DomainEventPayloads[K];
  /** 事件产生时间（毫秒时间戳，由总线统一打点） */
  at: number;
}
