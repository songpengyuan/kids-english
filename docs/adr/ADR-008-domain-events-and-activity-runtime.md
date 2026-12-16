# ADR-008: 领域事件层与玩法运行时（阶段 1）

## Status
Accepted（2026-12-16 落地：`frontend/src/domain/` 事件总线 + 投影器；`QuizView` / `ReviewView` 迁 `useActivityRuntime`；`useLessonFlow` 结算改发 `session_completed`）

## Context

此前的玩法组件（16 个，单个 400–1100 行）在事件回调里**直接调多个 store** 写完所有横切副作用：
`progress.recordWord`（掌握度）、`addDailyActivity` / `addSpeakAttempt`（今日学情）、
`streak.markNewLevel` / `markReview`（连击与每日目标）、`track`（埋点）——
散落在玩法组件里 25 处。这带来三个结构性问题：

1. **口径不可复用**：新增玩法只能照抄某个 800 行组件，漏记掌握度、漏记今日学情、
   漏发连击是"必然"而不是疏忽；`seen` / `correct` / `wrong` 记什么全凭作者记忆。
2. **组件承担了不属于它的职责**：`QuizView` 同时处理出题、判定、音效、朗读、
   飞鸟动画、反馈层、掌握度落库；表现层与领域层不可分开测试。
3. **阶段 2 没有信号输入**：自适应出题/难度校准需要"每一次作答的事实流"
   （词、对错、是否首次、来源玩法、用时），但现状只留下了聚合计数。

阶段 1 的目标不是把 16 个玩法一次改完，而是**建立领域事件层 + 运行时，先试点再铺开**。

## Decision

### 1. 领域事件词汇表（`domain/events.ts`）

只用**过去式事实**命名，只带投影/学习引擎需要的最小载荷，不含 UI 状态：

| 事件 | 载荷 | 语义 |
|---|---|---|
| `item_answered` | lessonId, wordId, correct, firstTry, activity, source(lesson/review) | 答完一题（答对 / 选错） |
| `word_seen` | lessonId, wordId, activity | 看到/探索一个词（只计见过） |
| `speak_attempted` | activity, lessonId?, wordId? | 一次真实张口尝试（鼓励向） |
| `session_completed` | lessonId, activity, stars, durationSec, firstTime | 一次玩法会话结算 |
| `daily_goal_reached`（派生） | date, streak | 每日目标刚达成 |

### 2. 进程内同步事件总线（`domain/bus.ts`）

- 不依赖 Vue / Pinia，约 80 行；单例 `domainBus` 用于应用，`createDomainEventBus()` 供测试隔离。
- **同步派发**：学习行为与落库/连击/埋点在同一个调用栈内完成——既有交互语义与测试不变。
- 遍历订阅快照，允许投影器内部再派发派生事件（`daily_goal_reached`）或退订，不会漏发/重入。
- 单个投影器抛错被隔离（交给 `onError`，默认 `console.error`），不影响其余订阅方。

### 3. 投影器（`domain/projectors/`）：每个域的唯一写入口

| 投影器 | 消费事件 | 调用 store action |
|---|---|---|
| `course` | `session_completed` | `progress.setGameStars` |
| `mastery` | `item_answered` / `word_seen` | `progress.recordWord({correct\|wrong})` / `{seen}` |
| `daily` | `session_completed` / `speak_attempted` | `progress.addDailyActivity` / `addSpeakAttempt` |
| `streak` | `session_completed` / `item_answered(review & correct)` | `streak.markNewLevel` / `markReview`，达标跨越时派生 `daily_goal_reached` |
| `telemetry` | `session_completed`（≥1s） | `track("activity_done", {lesson_id, activity, seconds})` |

- 投影器只声明自己需要的 store 能力（`projectors/types.ts`），单测注入假体，不拉 Pinia。
- 生产依赖**惰性解析**：事件发生时 `useProgressStore()` / `useStreakStore()` 取当前激活 Pinia。
- `ensureDomainProjectors()` 幂等装配：`main.ts` 挂载前显式调用，事件发送辅助函数兜底，
  保证独立挂载的组件/单测里事件不会"没人装配而静默丢失"。
- 奖励经济**暂不投影**：开箱是带交互状态的命令流（三敲 → RNG 掉落 → `grant`），
  不是事实事件；等阶段 3 规则表 / 服务端权威时再收编（`session_completed` 已留好接口）。

### 4. `useActivityRuntime`（`composables/useActivityRuntime.ts`）

组合 `useQuizSession`（纯逻辑）+ 领域事件上报 + 会话计时与摘要：

- 答对 → `emitItemAnswered`、答错 → `emitItemAnswered(correct:false)`、探索 → `emitWordSeen`；
- 表现层副作用（音效/朗读/飞鸟/吉祥物）仍通过 hooks 注入，运行时本身不碰 DOM / 音频；
- `next()` 完成时返回 `ActivitySummary`（题数/对错数/星级/时长），供结算与后续学习引擎使用。
- **课时级结算不在 runtime 发**：`useLessonFlow.afterGame/afterSong` 收到组件 `done` 后
  统一发一次 `session_completed`——避免组件与页面各结算一次（重复计今日玩法数/重复埋点）。

### 5. 迁移策略（增量、可回退）

- 本批迁移：`QuizView`（使用 `useActivityRuntime`，不再 import progress store）、
  `ReviewView`（`source:"review"`，掌握度与今日复习词数走投影器）、
  `useLessonFlow`（结算改发 `session_completed`，删除直调 `setGameStars` / `addDailyActivity` / `markNewLevel` / `track("activity_done")`）。
- 其余 13 个玩法的直接 store 调用**保持原样**（store API 未变），后续按同一模式逐个迁移；
  未迁玩法与事件入口并存不冲突（都收敛到同一份 store 持久化文档）。

## Consequences

- 新增玩法只要发对事件，掌握度/今日学情/连击/埋点自动获得，口径单点可查。
- 掌握度写入获得唯一入口；有人直接调 `recordWord` 绕过投影器会在 code review / 后续迁移清单里显形。
- 代价与约束：
  - 事件只在当前页面内存中流转，不落盘、不 replay（不是埋点/审计通道；埋点仍走 `telemetry.track` 的离线队列 + 幂等）。
  - 投影器依赖 active Pinia；纯模块单测要 `setActivePinia(createPinia())` 或用假体装配。
  - 阶段 1 期间存在"事件入口 + 旧直调"两套写法，迁移清单需跟踪完成。
  - `session_completed` 的 `firstTime` 由结算发起方（`useLessonFlow`）在发事件前计算——它是结算一瞬的事实，投影器无法在事件之后反推。

## Alternatives considered

- **在 store action 内部互相调用 / Pinia 插件**：store 间耦合、顺序隐式、测试要起全量 Pinia；放弃。
- **Vue provide/inject 事件层**：只在组件树内有效，`useLessonFlow` / 定时结算等非组件路径无法消费；放弃。
- **引入 mitt / tiny-emitter 等第三方事件库**：类型收窄（事件名→载荷的判别联合）与错误隔离仍要自己包一层，80 行原生实现零依赖更合适；放弃。
- **一步到位改完全部 16 个玩法**：回归面大，且当前工作区有并行会话在改 l16 内容/LessonView；先试点 QuizView + ReviewView + 结算通路，验证等价后再铺开。

## 后续（2026-12-16 同日）

ADR-009（阶段 2 学习引擎）已把其余 13 个词级玩法全部迁到领域事件入口（`item_answered` /
`word_seen` / `speak_attempted`），并新增 `memory` 投影器消费 `item_answered` 写维度化掌握度；
"事件入口 + 旧直调两套写法"的迁移债清零。

## 实测结果（2026-12-16）

- 新增 5 个测试文件 28 条用例：`bus.test.ts`（5）、`projectors.test.ts`（9）、
  `integration.test.ts`（8，真实 Pinia + 真实进度文档 + 埋点 spy）、`useActivityRuntime.test.ts`（5）、
  `QuizView.test.ts`（1，点错/点对 → 领域事件 → store 落库接线回归）。
- 既有相关测试：`useLessonFlow.test.ts` 24 条、`ReviewView.test.ts` 1 条、进度/连击 store 测试全部保持通过；
  `vue-tsc`、`guard-tokens`（321 文件）、`validate-data` 通过。
