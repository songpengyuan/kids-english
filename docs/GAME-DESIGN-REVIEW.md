# 四个试点玩法的设计与动效优化（2026-12-17）

> 范围：`cannon`（单词炮）/ `whack`（打地鼠）/ `catch`（接果子）/ `spot`（找一找）。
> 这份文档把"游戏设计"与"视觉效果 / 动效 / 交互"两份评审合成一份，并标注**每一条现在是什么状态**：
> ✅ 已落地（本仓库代码）｜⏳ 未做（附原因与建议顺序）。

---

## 一、诊断：四个游戏是同一台机器，四种手势

读 `CannonView` / `WhackView` / `CatchView` / `SpotView` 后确认：四者的判定内核完全一致——

**听音 → 四选一 → 选对才推进**（都走 `useQuizSession` + `starsForFirstTry` + 错题加赛）。

差别只在"选中"的手势：瞄准发射 / 拍冒头 / 接果子 / 场景里找。

由此得到两条结论：

1. **不要再加第五、第六个"听音选图"小游戏**。多一个玩法只多一层皮肤，不增加新的学习机制，却要继续摊薄美术与测试预算。要增加变化，应该加**新的动词**（说、拼、排序、对话），而不是新的选图场景。
2. 优化应该花在四个玩法**共用的那部分**：答错之后发生什么、干扰项怎么选、节奏怎么分段、等待能不能打断。

---

## 二、游戏设计：优先级与状态

### P0-1 答错教学 ✅

- 原来：选错 → 图闪一下 → 消失 → 不揭示答案（Duolingo 早期做法），孩子不知道自己错在哪。
- 现在：选错 → 该项**下沉 2px + 褪到 60%（160ms）**，正确答案加**金圈脉冲**（`.teach-ring`）并把该词**读一遍**；
  孩子要自己再点对一次才翻页，这就是"点一下才继续"，没有额外等待。
- 位置：四个玩法的 `onWrong`（`taught` 状态 + `speak(target)`），样式在 `styles/base.css`。
- 错题复现仍走既有"错题加赛"轮（`useQuizSession.startCatchUp`），在主线结束后才出现，
  不会"错完紧跟再考一遍"（那属于 massed practice）。

### P0-2 干扰项 = 最小对立优先 ✅

- 原来：从同课词里**随机**取 3 个干扰项 → 常出现 `cat / train / apple / rabbit`，
  孩子靠"哪个词长得不像"就能排除，没在分辨声音。
- 现在：`buildQuizQuestions` 先算 `confusability(target, cand)`（编辑距离 + 同首音 + 同韵尾 + 等长加减权），
  挑**最像的一个**强制入选项（分数 < 30 才算"像"），其余名额仍从打乱后的候选补齐（保证每题组合不完全一样）。
- 位置：`utils/quizSession.ts`（`editDistance` / `confusability`），单测 `utils/__tests__/quizPairing.test.ts`。

### P1 进度点分浪 ✅

- 24 个点连成一串，5 岁孩子数不清，也看不出节奏。
- 现在：`GameHud` 按每浪 ≤8 步切段（24 → 3×8，12 → 2×6），浪间留 2 倍缝隙；
  孩子看到"三小排"，能说"我做到第二排了"。aria 语义仍由 `Progress` 的 value/max 提供。

### P1 手势兜底：点气球即开炮 ✅

- 单词炮原来只有一条路：转炮管（容差 12°、吸附 7°）→ 发射。不会瞄准 = **假失败**（点对了却没打中）。
- 现在：手指直接落在哪颗气球上，炮口就掰到那颗再发射（`onBalloonTap`），键盘 Enter/Space 同样可用；
  转炮管作为"更精细的玩法"保留。

### P2 奖励口径 / 遥测 ✅

- **奖励口径（2026-12-17 落地，改法比原方案更小更稳）**：宝箱是全站唯一贝壳出水口，
  所以"识别型 +0~1 / 产出型 +2~3"之类**分玩法档位**不成立——宝箱按**关**发，不按题型发。
  实际做法：基础 3~6 不变，按这一关的星级 ±1（3★ 4~7、2★ 3~6、1★ 2~5，无星级上下文的地图箱仍 3~6），
  加成为负时不喊"−1"，只对 1★ 显示"多拿星就多贝壳"（领奖时不该念孩子）。
  满星均值 5.5 vs 1 星 3.5（多约 57%），总量级不动、无通胀；双倍在加成之后算，满星+双倍 = 8~14。
  代码：`stores/rewards.ts` 的 `starBonusOf` / `rollChest(rng, { stars })`、
  `composables/useChestMachine.ts` 的 `ChestMachineOptions.stars`、`ChestReward` 的 `stars` prop、
  `LessonResult.vue` 透传本关星数。
- **广度宝箱 ✅（2026-12-17）**：本课**每个玩法都练到"算通关"星数**（song/talk ≥1、其余 ≥2）
  → 结算页在「下一关 / 开宝箱」之外多一个「🌟 每个玩法都练到 2 星！开广度宝箱」。
  两箱分工：主箱奖励"都玩过了"（进度），广度箱奖励"都练到位了"（质量），所以两箱并存、互不替换。
  实现要点：
  - 阈值不复制：直接复用 `stores/progress/course.ts` 的 `isCompleted(id, keys)`——
    同一处口径，避免"通关判定"和"广度箱判定"将来各漂一版。
  - 领取态用伪键 `chest:breadth` 塞进 `completed` 数组（`markBreadthChest` / `hasBreadthChest`），
    复用既有云同步与后端 `completed` 并集，**零迁移**；且 `isCompleted` 只按玩法 key 判，
    伪键不会污染通关结果（单测兜住）。
  - `ChestReward` 新增 `flavor` prop，广度箱开箱前的引导语换成"全玩法都练到 2 星，额外奖励！"，
    不再复用主箱那句"都玩过了"。
  - 入口只在结算页（不占地图位）：孩子达标的那一刻就在结算页，不需要他再去地图找；
    避免地图上并排两个宝箱造成"哪个更值"的比较。
- **家长报告首答正确率 ✅（2026-12-17）**：`WordStat` 新增 `answered` / `firstTryRight`，
  由 mastery 投影器按 `item_answered` 写入（答对答错都进分母，只有 `firstTry` 对才进分子），
  后端 `_merge_word` 一并按 max 合并（否则两台设备各玩一半会互相覆盖）。
  报告页展示：掌握度卡片一行"首答正确率 X%（k/n 次）"+ 弱词 chip 上的"首答 k/n"。
  老数据没有 `answered` → 该词不参与统计（不硬算成 0，避免误伤）。
- **每步退出率 ✅（2026-12-17）**：新增 `services/stepTrace.ts`（独立键 `kids-english-steps-v1`，
  按日分桶、只留 14 天），由 `useLessonFlow` 打三个点：
  `openStep()`（`open()`/`boot()` 真正切到某玩法时，同局重入幂等——`boot()` 会被路由 watch 重复调用，
  不幂等就把进入数记成两倍）、`closeStep(true)`（`finishSession`，走到结算）、
  `closeStep(false)`（从玩法离开到 menu/result / 组件卸载 / `pagehide`）。
  **不进进度文档**：`_daily`/`_last`/`_dailyLog` 之外的字段会被后端 `_merge_meta` 静默丢掉，
  要跨设备就得动前端合并 + 后端迁移，先看这个指标值不值得看。
  报告页新增"玩法完成情况（近 7 天）"卡：按进入次数排前 6 个玩法，`进入 N · 玩完 M · 退出 X%`，
  并写明"退出 ≠ 不会，只看玩法之间的差异"。不把 `visibilitychange → hidden` 算退出（家长切走一下不算放弃）。

### 明确不做

- 新的"听音选图"小游戏（理由见诊断）。
- 倒计时、生命值（对 5 岁是压力源，不是难度）。
- 简单 / 普通 / 困难自选（孩子不会选，家长会用它替代陪伴）。

---

## 三、视觉 / 动效 / 交互：优先级与状态

### P0 路由转场 ✅

- 原来 `<router-view>` 直挂，页面硬切（点击 → 白闪一帧 → 新页）。
- 现在：进入 220ms `--ease-out`（`opacity 0→1` + `translateY(8px)→0`），返回 180ms 反向；
  **不用 `mode="out-in"`**（会先等旧页走完，整体 440ms，比硬切更"卡"）；
  旧页离场时 `position: absolute` 叠在新页上——`#app` 是定高 flex 容器，两个 `flex:1` 子元素同时在场会把整页压成两半。
  `prefers-reduced-motion` 下直接不转场。

### P0 首点击无声 ✅

- 原来：iOS/Safari 里 `AudioContext` 在第一次手势之前是挂起的，第一次合成（rAF / 朗读回调里）拿不到授权，
  第一声"啵"静音，下一题才正常。
- 现在：`App.vue` 挂载后监听**第一次** `pointerdown`（once + capture）→ `unlockAudio()`：
  建 ctx、`resume()`、播一个 0 增益的 1 帧 buffer 把输出管线唤醒。

### P0 等待可打断 ✅

- 原来：答对后 `later(advance, 780/900/980/1100)` 是不可打断的等待，点哪儿都没反应。
- 现在：`useAdvanceSoon(onAdvance)` —— ms 后自动前进，**期间任意 pointerdown 立刻前进**；
  臂延迟 120ms，避开"触发这次结果"的那一下手指；`cancel()` 在切题时撤掉，不会串题。
  只认 `pointerdown`（比 click 早约 60ms）。
- 保留了语音跟读（`useEchoSay`）的等待：那不是动画，是孩子在说话，不能被打断。

### P1 答错语汇：从"抖"改"沉" ✅

- `anim-shake` + `hapticWrong` 是惩罚语汇（"东西被撞坏了/它在生气"）。
- 现在全站统一：`anim-sink`（下沉 2px + 变淡，160ms）+ **不振**；
  `MatchView` / `QuizView` 的答错样式也一并换掉。`sfxWrong()` 不再内置 `hapticWrong`。
- `shake-x` 仍保留给"锁住的关卡"这类**物体**状态，不再用于"人答错了"。

### P1 去全屏闪光 ✅

- 单词炮命中原是 `inset: 0` 的全屏径向白闪（0.45s，峰值 0.9）。
- 现在：`.hit-halo` 局部光晕，跟着被打中的那颗气球（230px、峰值 0.34、180ms）；
  全屏级反馈只留给通关。

### P1 动效预算 + 安静模式 ✅

- 安静模式（家长"我的 → 设置"）：`html[data-calm="1"]` 下所有**非反馈类**动画只播一次、
  `.anim-float` / `.anim-wiggle` 直接停；`boundary` 的礼花在 `calmEffective()` 里拦掉（canvas 不归 CSS 管）。
  结果类反馈（pop / bounce / sink / fade-up）保留——结果必须看得见。
- 切后台自动 `animation-play-state: paused`（`html[data-paused="1"]`），回来续上。
- 系统 `prefers-reduced-motion` 的全局网本来就有（`App.vue` 里的 `*` 规则），这次补上了礼花的 JS 判断。

### P2 触感语义表 / 合成克制 / 合成层收敛 ✅（部分）

- **触感语义表 ✅**：`services/haptics.ts` 新增 `HAPTIC_PATTERNS` 唯一真源
  （tap 12 / success 25-40-25 / wrong 60 / match 15-30-15 / celebrate 30-50-30-50-80 /
  chestOpen 70-50-90 / coin 18-40-30），语义函数只是它的别名，表里带"用在哪 / 谁在调"。
  同时修掉**双震 bug**：`useFeedback` 原来既调 `hapticX()` 又调 `sfxX()`（后者内部已带触感），
  Android 上每次点击嗡两下；现在触感只由 `effects.ts` 的 `sfxXxx()` 负责，`useFeedback` 只挑事件。
  单测：`services/__tests__/haptics.test.ts`（pattern 两两不同 / 每档原样下发 / 强度秩序
  tap<match≤success<celebrate）、`useFeedback.test.ts`（本层 0 次直调 haptic）。
- **合成克制 ✅（连击门槛 + 礼花清点，2026-12-17）**：四个玩法的连击礼花门槛 `combo >= 5`；
  本轮把全部 18 处 `celebrate/bigCelebrate` 调点逐个看过，收敛成一条口径：
  **"整关完成"的彩带只由流程层说一次，玩法组件内不撒**。
  - 修 `useLessonFlow.finishQuestStep()`：原来闯关模式**每关无条件 `bigCelebrate()`**，
    1★ 和 3★ 都是满屏大彩带（庆祝不再携带信息）→ 改成和自由练习同一处口径：满分大彩带、其余小彩带。
  - 删 `LearnStage.finish()` 的 `bigCelebrate()+celebrate()` 同帧两连（一关放两轮花），
    删 `SpinnerView` / `PuzzleView` 在 `emit("done")` 前的前置 `celebrate()`（结算会再撒一次）。
  - 保留的：`LearnStage` 对话全通过（会话内里程碑，不经过结算）、四个玩法的 5 连、
    `ChestReward` 开箱、`ReviewView` 整轮复习完成、`LessonResult` 短冒险谢幕。
- **`blur` / `backdrop-filter` 收敛 ✅（先修最贵的两处）**：`GateView .gb-nebula` 的
  `filter: blur(48px)` 挂在 34s 无限漂移层上（62vmax 面积每帧重模糊，登录页永远在屏）→ 删除，
  径向渐变边缘本来就软；`SongStage .subtitle` 的 `backdrop-filter: blur(2px)` 在
  "视频 + 多个无限动画"页多占一层合成、底色 0.92 实心白看不出效果 → 删除。
  口径写进注释：**模糊只允许出现在静态遮罩/毛玻璃上，不许挂动画**。
  其余 10 处（sticky 顶栏、模态遮罩、GateView 玻璃卡等）都是静态单层，保留。

---

## 四、验收口径（本轮）

- 点击到首帧视觉反馈 < 100ms（本轮所有"读完再走"都变成可打断）。
- 答错后 0 次震动、0 个抖动动画；正确答案有金圈 + 一次朗读。
- 任一 > 300ms 的等待都能被下一次点击跳过（`useAdvanceSoon` 单测覆盖自动/打断/臂延迟/取消/重复 start 五种情况）。
- 门禁：`bash scripts/ci-local.sh --frontend` 全绿（122 个测试文件 / 1070 条；本轮第二批新增后见门禁输出）。
- 奖励可解释：同一次开箱，3★ 比 1★ 多 2 枚且奖励区有"满星 +1"说明；无星级上下文的地图箱口径不变。
- 家长报告：有作答记录的词才计入首答率；弱词 chip 显示"首答 k/n"。
- 触感：任一交互最多震一次（`useFeedback` 0 次直调 haptic 的单测兜住）。

## 五、还没做的（按建议顺序）

1. ~~广度宝箱~~ ✅ 2026-12-17（见第二节）。
2. ~~每步退出率~~ ✅ 2026-12-17（见第二节）。遗留：目前只统计本设备，要跨设备需把计数搬进进度文档
   （前端 `cloudSync` 合并 + 后端 `_merge_meta`），等这个指标证明有用再做。
3. ~~`SongStage` 的无限动画是否该减~~ ✅ 2026-12-17 **量完：不砍**（见第七节）。
4. ~~其余"随手放礼花"位置的清点~~ ✅ 2026-12-17（见第三节"合成克制"）。

---

## 六、iPad 基准（2026-12-17）

主设备是 iPad（768~1366pt 宽，横竖都有人用）。前面几批都是按 iPhone 竖屏 390×844 验证的，
iPad 上"能不能点准、歌词有没有地方"是另一套问题，所以先把量尺做出来再改。

**量尺**：`frontend/scripts/audit-touch-layout.mjs`
（无头 Chrome + CDP，iPhone 竖屏 / iPad 竖屏 / iPad 横屏 / iPad Pro 横屏 × 9 条路由，
每页出图 + 量「横向溢出 / <44pt 触控目标 / <12px 正文」，结论落 `audit.json`）。
关键细节：**必须 `Emulation.setTouchEmulationEnabled`** —— 只设视口尺寸时 `pointer: coarse` 不生效，
量出来的热区会偏乐观；另外首屏要留 3.6s（`.islands` 是异步组件，2.2s 时还没画完，容易被误判成"内容丢了"）。

**量出来的问题与改法**

- **iPad 横屏歌页：视频把歌词挤没了**。16:9 按宽度铺满后吃掉了 68% 的高度，"跟着唱"要看的歌词只剩两行还贴边。
  改：视频区加 `.video-zone--player`，`@media (max-height: 820px) and (orientation: landscape)` 下按高度定画面
  （`flex: 0 1 52vh; max-height: 52vh`，实测 525 → 337pt，歌词拿到 33% 的屏）。
  踩坑：单类选择器写在 `.video-zone { flex: 1 }` 之前会被顶掉，必须写成 `.video-zone.video-zone--player`。
- **视图切换按钮只有 32pt**（闯关地图 / 学习卡片）。改：36pt 起，`@media (pointer: coarse)` 抬到 44pt
  （图标不变，只放大热区）。
- **歌词词条 34pt 高 / 视频·音乐分段按钮 39pt 高**：点读入口在孩子手指下容易点空。
  改：默认按触屏给 44，`@media (hover: hover) and (pointer: fine)` 下再收窄回 34 / 39。
  **为什么是"默认大、鼠标再小"而不是 `@media (pointer: coarse)`**：`guard-tokens.mjs` 有一张断点白名单
  （布局只按视口档位走，不按设备走），`coarse` 不在里面；反过来写既能表达同一件事，
  又不用扩白名单（扩白名单要求在设计系统文档里同步声明，且四种屏都验）。
- **长按会弹系统菜单**：iPad Safari 上长按图片弹"存储图像 / 拷贝"、长按链接弹预览、拖拽会把图拖出页面，
  在玩法里一按就断一局。改：`base.css` 加 `-webkit-touch-callout: none`，`img` 另加 `-webkit-user-drag: none`。

**量过没问题、不再动的**

- 五个玩法（打地鼠 / 单词炮 / 接果子 / 找一找 / 拼一拼）在 iPad 横竖屏：0 横向溢出、0 个 <44pt 热区，
  3×3 网格与气球在 1024×768 下尺寸充裕 —— 游戏页本来就用 vmin 定尺寸，这一层不用改。
- 首页 / 关卡页在 1024~1366 下是单列居中（内容 1070 宽），下方留白多但**不是 bug**：
  首页只有"今日冒险 + 学习足迹"两块，留白随进度长出来；改成两栏会把"一个入口"变成"要选的东西"。
- 竖屏 768 宽下 iPad 与手机是同一套单列版式，没有错位。

**验收**：`node scripts/audit-touch-layout.mjs --dist <构建产物>` —— 4 视口 × 9 路由 = 36 组，
`hOverflow` 全 0、`小于44` 全 0（含手机竖屏）；页签/词条在鼠标设备上仍保持原来的紧凑尺寸。

---

## 七、动效预算实测（2026-12-17）

量尺：`frontend/scripts/audit-anim-cost.mjs`（无头 Chrome + CDP）。
iPad 竖屏 768×1024 / 横屏 1024×768 × 常态/安静模式 × CPU 1×/4×，
每档数「运行中的动画」并采 2.5s rAF 帧间隔（p50 / p95 / 最大 / >20ms 慢帧数）。

**结论：不砍。** 歌页（l15 动画舞台）常态下 11 个循环动画——
背景 5 个 `twinkle` + 4 个 `bob`，舞台 2 个 `glow`——在 **4× CPU 降速**下仍是
p50/p95 = 16.7/16.8ms、慢帧 ≤ 1。全是 `opacity` / `transform` / `translate` 这类可合成属性，
不掉帧；它们又是这节课"海浪/云/聚光"的辨识度本身，砍掉换不来任何性能，只换来一张死背景。
真正需要的"少动"已经由安静模式给到：`html[data-calm="1"]` 把循环的
`animation-iteration-count` 压成 1（走完一轮停在静止姿势），一次性反馈动画不受影响。

**两个踩坑（脚本注释里也写了）**

1. 只改 hash 不会重载文档。安静模式是启动时 `initCalm()` 读一次 localStorage 写
   `html[data-calm]`；从 `/app/` 跳到 `/app/#/course/l15/song` 是同一个文档，
   属性还停在上一次的值——一度被误判成"安静模式对歌页无效"。量之前必须绕一次 `about:blank`。
2. 动画舞台只在**没有视频的课**上出现（`SongView` 的 `mode === "stage"`，有 mp4 的课默认进视频档）。
   现网 10 课里只有 `l15` 缺 `song.mp4`，所以量尺默认打 l15；量其它课只会量到视频档。

**什么时候复查**：① 加新场景动画（尤其带 `filter`/`box-shadow`/大面积 `backdrop-filter`）；
② 上真机后家长反馈"看着卡"；③ 动画数量翻倍。重跑一条命令即可：
`cd frontend && node scripts/audit-anim-cost.mjs --dist dist`。
