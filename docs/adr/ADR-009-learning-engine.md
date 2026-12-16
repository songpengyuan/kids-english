# ADR-009: 学习引擎（阶段 2）—— 技能图、维度化掌握度、FSRS-lite 与自适应选练

## Status
Accepted（2026-12-16 落地：`frontend/src/domain/learning/` 技能图 + FSRS-lite + 自适应选练；
`WordStat.dims` 维度记忆落库与云同步合并；`memory` 投影器；全部词级玩法迁到领域事件入口；
复习页自适应排序；家长报告分项掌握度）

## Context

阶段 1（ADR-008）建立了领域事件层与 `useActivityRuntime`，但只解决了"事件怎么写"：
- 掌握度只有一个词级 `stage/dueAt`（1/3/7/14 天阶梯）：**听懂了**不代表**认得出**、
  **说得出**，不同玩法（听音选图 / 翻牌 / 跟读）的对错全混进同一个计数；
- 学习信号只剩聚合计数，无法回答"这个词的哪个维度弱、下次该在什么时机练"；
- 出题顺序只有随机洗牌，没有"先练最该练的"；
- 阶段性遗留：除 `QuizView` / `ReviewView` 外，其余 13 个词级玩法仍在直调
  `progress.recordWord` / `addSpeakAttempt`，没有事件流，维度掌握度拿不到信号。

真正的学习引擎要回答三个问题：**练什么（skill graph）**、**记住多少（记忆模型）**、
**下一个练哪个（next-item）**。

## Decision

### 1. 技能图（`domain/learning/skills.ts`）

- 把每个词拆成三个可独立度量的维度：
  - `listen` 听一听 = 听音辨义（听音选图 / 戳泡泡 / 打地鼠 / 接果子 / 找一找 / 单词炮 / 拼图 / 复习页）
  - `read` 认一认 = 图文认读（看图学词 / 翻牌记忆 / 连线-图文模式 / 看图填空）
  - `speak` 说一说 = 开口跟读（跟我读 / 转盘 / 亲子对话卡）
- 技能节点 id = `lessonId:wordId:dimension`（跨课同名词不串）；前提边
  `listen → read`、`listen → speak`（先听懂再认读/开口；只表达学习顺序与选练优先级，
  **不硬锁玩法**）。
- `ACTIVITY_DIMENSIONS` 是**玩法口径唯一登记表**：`dimensionsForActivity(activity)`
  支持变体精确键（`match:sound` → listen、`learn:dialog` → speak）与词群复合键回退
  （`learn:colors` → `learn` → read）；`song` / `talk` 等非词级玩法返回空数组。

### 2. 维度化掌握度 + FSRS-lite（`domain/learning/fsrs.ts`）

- 每个 (词, 维度) 独立存一份 `MemoryState`：`stability`（稳定性，天）、`difficulty`（1..10）、
  `dueAt`、`reps`（连续成功）、`lapses`（遗忘次数）、`lastAt`、`lastRating`。
- 记忆模型采用 FSRS-4.5 的幂曲线内核（固定权重，不做参数训练）：
  - 可提取度 `R(t,S) = (1 + 19/81 · t/S)^-0.5`，`t=S` 时 `R=0.9`（目标保持率），
    因此下次间隔（天）= `round(S)`（至少 1 天）；
  - 新词按评分取初始稳定性/难度（good 2.5 天 / hard 1.5 / again 1 / easy 4）；
  - 答对：`S' = S · (1 + ease(评分) · difficultyFactor · (1 + 1.2·(1-R)))`
    （低可提取度下回忆成功增益更大）；难度按评分微调（hard↑ / good↓ / easy↓↓）；
  - 答错（again）：连续成功归零、遗忘 +1、稳定性回落到 ≤2 天、**固定明天再来**；
  - 掌握判定：`reps ≥ 3 且 stability ≥ 14 天`（答错立即打回未掌握）。
- 答题事实 → 评分：`ratingForOutcome`：错 = again(1)；提示后才对 = hard(2)；一次答对 = good(3)。
- 与旧 SRS 并存（不破坏既有数据与测试）：
  - 维度状态存在 `WordStat.dims`（localStorage 同一份进度文档，增量字段，旧数据自动兼容）；
  - `recordWord` 继续写旧计数/`stage`/`dueAt`（今日单词明细、家长报告、老队列依赖）；
  - **只要词有 `dims.listen`，复习队列 / 掌握判定就改以 FSRS 的 listen 到期时间为准**
    （`effectiveSrs`）；没有维度数据的老词继续走旧 SRS（1/3/7/14 天），行为不变。
  - 非 listen 维度（read/speak）答对不会推进 listen 的复习排期，各维度互不串味。

### 3. 写入口：`memory` 投影器 + store `recordDimension`

- `domain/projectors/memory.ts` 订阅 `item_answered` → `dimensionsForActivity(activity)`
  → 对每个维度调用 `progress.recordDimension(lessonId, wordId, dim, rating)`。
- `word_seen` / `speak_attempted` **不带对错证据，不参与记忆排期**（避免"点读一下就涨记忆"），
  仍由 mastery / daily 投影器计数。
- 全部词级玩法迁移到领域事件入口（迁移债清零）：
  `SpeakView`（speak）、`SpinnerView`（seen + speak_attempted）、`WordCard`/`LearnStage`
  （word_seen / learn:dialog）、`WhackView`/`CatchView`/`SpotView`/`CannonView`/`PopView`
  （listen）、`MatchView`（match=read / match:sound=listen）、`MemoryView`（read）、
  `PuzzleView`（listen，改为每只拼完记一次，不再每放一块记一次）、`TalkView`（speak_attempted）。
  组件不再 import `recordWord` / `addSpeakAttempt`。

### 4. 云同步合并（多设备）

- 后端 `_merge_word` 增加 `dims` 合并：**逐维度按 `lastAt` 取较新**；一端没有的维度保留/补入，
  旧端上报不会抹掉新维度。`dims` 在既有 `words` 自由 JSON 内，OpenAPI 契约无需变更。
- 前端 `syncFromServer` 维持既有合并策略（本地已有课程以本地为准），无需改动。

### 5. 自适应选练（`domain/learning/adaptive.ts`）

- 优先级（确定性、稳定排序）：未学过 = `0.35`；已掌握 = `0.05`；
  学过 = `1 - R` + 到期奖励 `0.25` + 遗忘次数 `0.04×min(3,lapses)`。
- API：`rankAdaptive` / `planAdaptiveQueue`（可 `limit`）/ `pickNextItem`（next-item，支持排除）/
  `pickNextSkill`（在候选词 × 维度中选下一个技能点）。
- 接入复习页：到期队列经 `planAdaptiveQueue(..., dimensions:["listen"])` 排序；
  队列里**只要有词带 listen 记忆状态**就按自适应顺序出题（`preserveOrder` 不洗牌，最紧迫的先出）；
  全是旧数据时保持原随机洗牌（向后兼容，`ReviewView.test` 仍锁着旧链路）。
- 为此给 `buildQuizQuestions` / `useQuizSession` / `useActivityRuntime` 增加可选
  `preserveOrder` 参数（默认 false，行为不变）。

### 6. 家长报告分项掌握度

- `progress.dimensionSummary()` 按 listen/read/speak 分别统计 `tracked / mastered / due`；
- `ReportView` 掌握度卡片下展示三行分项（已学词中已掌握数 / 已学词数），文案从
  "1/3/7/14 天"改为记忆曲线口径。

## Consequences

- 掌握度从"一个词一个分数"升级为"词 × 维度 × 记忆稳定性"：能区分"听得懂但说不出"，
  复习排期随记忆强度自适应（记得越牢间隔越长）。
- 玩法只发事实事件即可获得维度掌握度；新增玩法在 `ACTIVITY_DIMENSIONS` 登记一行即可。
- 迁移债清零：所有词级玩法不再直接写掌握度/张口计数，store 写入口只剩投影器。
- 代价与新约束：
  - 进度文档体积增加（每词最多 3 个维度状态，约几十字节/维度；当前词量 ≤ 百级，可接受）；
  - 云合并新增 `dims` 维度合并规则，忽略它的旧客户端上报会保留维度但不更新（不会破坏）；
  - 复习页当前只测听辨（listen），read/speak 的到期只进入报告与 next-skill，尚未有
    分维度练习 UI——留给后续阶段（自适应练习模式）；
  - `recordDimension` 依赖 active Pinia；组件测试里 mock progress store 的假体需提供
    `recordDimension`（已同步更新）；
  - 旧 `reviewSchedule.ts`（stage 1/3/7/14）保留给无维度数据的老词兜底，不删除。

## Alternatives considered

- **直接引入 fsrs.js / ts-fsrs**：多一个运行时依赖、参数拟合对本场景没有增益；且需要把
  其卡片状态映射进现有进度文档（跨端合并友好度差）。固定权重的 FSRS-lite 纯函数更可控。
- **彻底废弃 stage/dueAt 旧 SRS，只留维度模型**：会破坏 19 条进度存储测试与老数据语义
  （没有维度数据的历史词会立刻掉出队列/全部未掌握），风险大于收益；并存 + 优先使用维度
  状态可平滑迁移。
- **把维度状态放独立顶层字段 / 新 localStorage 键**：云同步 PUT 只发课程键与 meta 白名单，
  新顶层字段不会随现协议同步，还要改契约；塞进 `WordStat.dims` 自动复用现有合并通道。
- **在组件里直接调 `recordDimension`**：绕过事件层、口径四散（正是阶段 1 要消灭的问题）；
  统一走 `item_answered` → 投影器。
- **复习页全部改自适应顺序（含旧数据）**：会改动已锁定的随机洗牌回归测试与老用户节奏；
  按"有引擎数据才启用"渐进切换，风险最小。
- **`preserveOrder` 做成默认关掉洗牌**：会改变听音选图的既有体验与测试；做成显式选项。

## 实测结果（2026-12-16）

- 新增 4 个纯逻辑测试文件：`fsrs.test.ts`（11）、`skills.test.ts`（8）、`adaptive.test.ts`（8）、
  `stores/__tests__/dimensions.test.ts`（6）；并补 `projectors.test.ts` 记忆投影器 4 条、
  `integration.test.ts` 维度落库 1 条、`ReviewView.test.ts` 自适应出题 1 条、
  `quizSession.test.ts` preserveOrder 1 条；后端 `test_api.py` 新增
  `test_word_dims_merge_per_dimension`。
- 全量前端单测 117 文件 1037 用例通过；`vue-tsc --noEmit` 通过；`guard-tokens`（331 文件）、
  `validate-data`（10 课）通过；后端 pytest 全通过（含新增合并用例）。
