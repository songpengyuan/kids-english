# 玩法变体登记表（ACTIVITY-VARIANTS）

> **这张表回答一个问题：加一节新课，只靠数据能配出什么？**
> 加课前先查本表：目标形态都列在表里 → 纯数据可配；表里没有 → 是代码事件（见文末流程）。
> 维护约定：**任何人给玩法加变体，必须同一笔提交里更新本表**——变体只存在于组件代码里而
> 不在这里，等于下一个加课的人重新踩一遍坑（ADR-007 的配套附件，四条扩展约定见
> `lessons.ts` 类型区注释）。

## 一、课时级数据字段（影响多个玩法）

| 字段 | 效果 | 缺省行为 | validate-data 校验 |
|---|---|---|---|
| `phrases[]` | 决定口语玩法集合：**非空才解锁「拼句子 order」与「亲子对话 talk」**（同在 `activityKeys` 的 phrases 块，顺序 speak → order → talk）；talk 的问答来源；order 题目不直接用 `phrases.en` 整句，而由 `utils/orderSentences` 按 `words[]` 生成 2–4 词亲子短句（仅当词表造不出句时，才回退 phrases 里 ≤4 词陈述句保底） | 缺省 = 该课 6 个基础玩法（无 order/talk） | 口语句引用的单词存在 |
| `wordGroups[]`（≥2 组） | 词群切换：词表按 `word.group` 归组，`learn/quiz/memory/speak/song/talk` 六个玩法只玩当前组的词（LessonView 顶部切换） | 无分组 = 平铺全词表 | 组闭包（词的 group 必须登记、每组非空、并集=全部词） |
| `song.tracks[]` + `group` | 一课多轨音视频：学童谣/磨耳朵按轨切换；`track.group` 把轨道分给对应词群 | 单轨 = 顶层 `song.audio/video/lyrics` | 轨道须有 title + audio/video 至少其一；group 须在 wordGroups 登记；文件真实存在 |
| `word.color`（十六进制） | 词卡显示**小色点**替代大图（WordCard），连一连色圆的取色来源（MatchView.hexById） | 无 color = 正常显示词图 | 色值格式 `#rgb/#rrggbb` |
| `song.pending: true` | 素材未到（新课刚录数据、歌还没来）：唱童谣页显示「这首歌还在准备中，先去别的小游戏吧」且不给星，磨耳朵首页不列该课（避免点进去是空播放器） | 缺省 = 正常要求 `song.audio/video` 至少其一 | pending 时跳过「第一轨缺 audio/video」与文件存在性检查；其余课时字段照常校验 |
| `song.pending: true`（另一处影响） | **「拼一拼 puzzle」历史上靠本课封面 `song.jpg` 作底图**，`pending` 的课因此不出这一关（`activityKeys` 末尾按 `song?.pending !== true` 判定）。2026-12 改版后拼图改拼**词图**、不再依赖封面，这条 gating 只是没动（l15 仍不出） | 有歌 = 出拼图关 | 见上（pending 课跳过） |
| `games[]`（`["whack","catch","spot"]` 的子集） | 追加「动作类游戏关」：`whack` 打地鼠 / `catch` 接果子 / `spot` 找一找。三者都复用 `useQuizSession`（出题、错题加赛、星级同一套），只换「答案怎么出现 + 动作反馈」；都**不设倒计时与失败**，答错只瘪一下/晃一下，不消失、不揭示答案；`lessonGameKeys()` 做白名单清洗 + 去重 + 固定顺序（whack→catch→spot），`activityKeys` 里排在 spinner 之后、puzzle 之前 | 缺省 = 不出这三关（老课仍只有 pop/puzzle 两个游戏关） | 必须是数组；键必须在白名单；不得重复；开启时词表 ≥4（四选一要有干扰项） |
| `spinner: true` | 追加「转盘 spinner」收尾玩法：点按钮转盘旋转，顶部指针停到本课某词后**不自动朗读**，先让孩子点麦克风自己发音；完成一次录音后才进入下一词，一轮遍历全词表后结算；**不判对错**，每词记 `seen`，录音计一次今日开口尝试；喇叭仅作自愿示范 | 缺省/`false` = 不启用转盘 | 必须为布尔；开启时词表非空 |

## 二、玩法级变体（每玩法一行）

| 玩法 | 必需数据 | 变体（选择字段 → 行为） | 缺省行为 |
|---|---|---|---|
| song 唱童谣 | `song.audio` 或 `video` | `song.group`/`track.group` → 只放当前词群的轨；`song-timings.json` → 逐行 KTV 高亮 | 全部轨播放；无时间轴按比例映射高亮 |
| learn 学单词 | `words[]` | `stageStyle: "dialog"` → 亲子口语对话卡（逐轮问录音答，星级=首次通过率） | `cards`：多邻国式网格点读，星级=点读覆盖率 |
| quiz 听音选图 | `words[]` | —（词群过滤由课时级字段驱动）。**喂乐乐鸟皮肤**（2026-11-15，杠杆③ 首例）：答对图卡抛物线飞进舞台鸟嘴（`QuizFeedBird` + `useFlyToEl`），答错鸟垂头；舞台鸟在场时全局吉祥物浮层退位（`useMascot.oopsVoice` 纯语音），纯展示层改动、答题逻辑与星级口径不变 | 听音 4 选 1 图 |
| memory 翻牌记忆 | `words[]`（≥4） | — | 翻牌配对图↔词 |
| match 连一连 | `words[]` | `colorPairs[]` 传入 → **颜色配对模式**：左列色圆 ↔ 右列图（色值取颜色词的 `word.color`） | 图 ↔ 词连线；另有练习方式「认字/听力」切换（localStorage 用户偏好，非课数据） |
| speak 跟我读 | `words[]` | — | 按麦克风跟读打分 |
| order 拼句子 | `words[]`（序列解锁另需 `phrases[]` 非空，与 talk 同块） | `utils/orderSentences` 按词规则生成短句：颜色 `It's X.` / 动词 `I can X.` / 形容词 `I'm X.` / 复数 `I see X.` / 不可数 `I see the X.` / 单数 `It's a/an X.`；只收 2–4 词、非问句、英文去重，多词头衔跳过；总开关 `ORDER_ACTIVITY_ENABLED`；内置「看答案」兜底按钮（`useOrderSession.revealAnswer`）：卡住时一键按正确词序摆出并进入完成态，复用拼对音效与朗读 | 词表造不出句时回退 phrases 中 ≤4 词陈述句；排序/星级契约（0 错 3 星、≤2 错 2 星）由 `useOrderSession` 提供，与素材来源无关；「看答案」不计 `wrongCount`、不额外影响星级，仅作不卡关的兜底 |
| talk 亲子对话 | `phrases[]` | `wordGroups` → 按词群分段对话；问答由 `utils/talkQa` 按当前词从 phrases 推导 | 全词轮次、固定问答 |
| spinner 转盘复习 | `words[]` | 词表 ≥12 词自动进 `dense` 布局（扇区就是 30° 以下，图+词会叠字）：圆盘只画双色扇区 + 每个扇区一个 emoji 动物，具体单词与图片交给下方「停到的词卡」；`<12` 词仍按原样放图+词 | 转盘随机停词 → 孩子先录音发音，完成后点「下一转」；一轮转完全部词后满分 3 星，无对错判定；麦克风不可用时可直接继续 |
| whack 打地鼠（**游戏关，bonus**，`games` 含 `whack`） | `words[]`（≥4） | —（`useQuizSession` 出题；9 个洞口、4 只动物按 `FIELD_SLOTS` 轮换位置） | 听音拍中钻出来的那一只：场景用纸艺贴图（`public/games/whack/` 草地 + 土洞），动物从洞里冒出来；拍中压扁 + 冲击环 + 星屑 + 「+1」+ 连中徽章，拍错缩回洞里再冒出来（不消失）；**拍中后「回声」跟读一次**（`useEchoSay`：先播标准音 → 0.62s 后开麦 → 说对/含糊给正向或温柔提示，3s 无响应自动过，永不扣星）；ASR 不可用则退回 780ms 自动下一题，识别卡住有 5.2s 兜底；横屏（≤480px 高）改「一排九个洞口」并把土堆放宽到 118% |
| catch 接果子（**游戏关，bonus**，`games` 含 `catch`） | `words[]`（≥4） | —（`useQuizSession` 出题；4 条 `LANES`，x=15/38/62/82%，周期 8.0/8.6/7.6/9.0s 均匀错开） | 听音点中往下掉的那一张卡：点中胀一下飞进篮子，点错左右晃一下继续掉（不消失）；**没有"漏接"概念**，果子落到底从顶上再下来 |
| spot 找一找（**游戏关，bonus**，`games` 含 `spot`） | `words[]`（≥4，最多取 9 张候选） | `SCENE_MAX = 9`：候选从 4 扩到 9 张（`session.pick` 只比 id，候选集大小由组件决定），比听音选图更接近「在书页里找动物」；找到后其余卡片 dim 到 0.4，仍是同屏全图 | 听音在藏宝图里找出那张卡：找到亮起 + 金圈，点错卡片晃一下；**找到后同样「回声」跟读一次**（与 whack 共用 `useEchoSay` + `EchoBubble`，ASR 不可用时退回 900ms 自动下一题）；横屏（≤480px 高）改 6 列 2 行（卡片保持自身比例，不被格子拉成薄片） |
| pop 戳泡泡（**游戏关，bonus**） | `words[]` | —（出题/错题加赛/星级复用 `useQuizSession`，只换视觉与动作：答案是池塘里的泡泡，戳对炸开、戳错瘪一下不消失） | 听音 4 选 1，**答对 820ms 自动进下一题**（无「继续」按钮）；位置是 4 个固定泡泡位按题号轮换，不随机；整屏纸艺池塘底（`public/games/pop/pond.webp`）+ 顶上 HUD，泡泡区从 HUD 之下开始算坐标，另有 6 颗环境小气泡缓慢上浮（纯装饰、不可点） |
| puzzle 拼一拼（**游戏关，bonus**） | `words[]` 里**有词图 `image` 的前 6 个**（一只动物一题，不再用封面底图） | `PUZZLE_WORD_COUNT = 6`、`PUZZLE_GRID = 2`（每题 2×2 四块）；四块洗牌进托盘，**格子序固定 0→1→2→3（左上→右上→左下→右下）**；末块落位进 `showcase` 停 1.2s 展示完整动物，再 `next()` 换下一只 | 听词拼这只动物：点发亮那块、或拖进发亮那格（点一下也能放，手抖兜底）；**拖到空白处只弹回不算错**，拖进错格子才算一次错（0 错 3 星 / ≤2 错 2 星，与连一连同口径）；**不给完整图提示**（只留喇叭 + 英文 + 中文）；最后一只撒花结算 |

> **统一玩法骨架口径（Kid-First P2，2026-12-17 起替代旧 GameScene/GameHud/StageHead）**：13 个玩法
> （16 个 stage key：learn/memory/quiz/match/speak/order/song/talk/spinner/pop/puzzle/cannon/
> whack/catch/spot）的根节点**一律包 `components/activities/ActivityFrame.vue`**；旧外壳
> `GameScene` / `GameHud` / `StageHead` / `LessonProgressHeader` 已删除。`ActivityFrame` 提供：
> 顶栏 = 44px ✕ 回家（只 `emit home`，由 `LessonView` 弹乐乐鸟「要回家了吗？」：继续玩 / 回家）
> + **固定 4 颗星星路**（`utils/activityStars.ts`，点亮数 `floor(done*4/total)`；唯一进度，不画数字
> 计数/第二进度条，玩法名只进 `aria-label`）+ `#right`；题干 = 乐乐鸟头像 + 一句话题干
> （`hint` 或 `#hint` 插槽）+ 喇叭钮（监听 `@replay` 就交玩法重播目标音/整句；没监听回退
> `speakZh(hint)`）；`#bar` 可选、默认插槽是舞台，场景沿用 `scene / tone / scenePos / flush`；
> 反馈层仍是全局 `FeedbackLayer`（`LessonView` 在 `isPlay` 时挂载）。
> **新玩法接入**：① 根节点写 `<ActivityFrame label="…" :done :total :hint :speaking @replay @home="emit('home')">`
> （整屏氛围可给一张 `/games/<玩法>/<名字>.webp` 或纯 CSS `tone`；`flush` 去掉舞台内边距）、
> ② 在 `LessonView` 的 `STAGE_BINDINGS` 注册 + 需要隐藏 `HeaderBar` 时写进 `IMMERSIVE_STAGES`、
> ③ 变体登记本表；若整屏，注意 `HeaderBar` 只在非玩法阶段出现，别在玩法里另造顶栏/进度条。
> 单测若 mock `services/speech`，记得带上 `speakZh`（喇叭钮无 `@replay` 时的回退朗读）。
> 别在玩法页里再塞页面级卡片/大标题。
> **卡片配色**：场景是固定浅面插画，卡面/文字必须用固定浅色 token（`--quiz-card`/`--memory-card`/
> `--spot-card` 这类），不能用 `--card-bg`/`--ink`——暗色主题下会变成深蓝卡、浅字，整块像洞。
> **试点**：`quiz`（林间空地，答对自动进下一题，保留喂乐乐鸟）、`memory`（林地翻牌，配对盖章）、
> `order`（纸艺桌面：句子纸摊在纸上、词图卡散在木纹桌面，答对后纸边泛绿 + Next）。
> 其余关（learn/song/speak/talk/spinner/match）按第二节的分档意见逐步推进。
> **口径提醒**：quiz/memory/order 都是全局重绘（老课也跟着变），不是课时级开关。

> **游戏关（bonus）口径（2026-12-09，2026-11 补 `whack`/`catch`/`spot`）**：`pop` / `puzzle` / `whack` / `catch` / `spot` 只**增加可玩内容**，不进「全部通关」与宝箱解锁
> （`isBonusActivity` 过滤，`lessonReadyForChest` / `isCompleted` 都不看它们）。原因：若计入，所有老课会从
> 「已通关」倒退、已开的宝箱重新上锁 —— 加内容反而扣奖励。它们照样出现在关卡地图与菜单里（多两关可玩）。

星级口径（非变体，全局规则）：song/talk 结算封顶 1 星，其余 0-3 星；「全部通关」= 全玩法玩过且 song/talk ≥1、其余 ≥2 星（`isCompleted`）。

## 三、现有课的配置速览（哪些课在用哪些变体）

| 课 | 用到的变体 |
|---|---|
| l4 水手 / l5 音乐人 / l9 手指 | `spinner: true`（转盘复习）+ phrases（解锁 order 拼句子 + talk 亲子对话） |
| l10 丛林里散步 | `stageStyle: dialog`（对话卡）+ `spinner: true` + phrases（解锁 order 拼句子 + talk 亲子对话） |
| l11 棕熊 | `wordGroups`（颜色/动物）+ `song.tracks` 分轨 + `colorPairs` 颜色配对 + 颜色词 `word.color` + `spinner: true` + phrases（解锁 order 拼句子 + talk 亲子对话） |
| l12 公交车轮子 | `spinner: true`（转盘复习）+ phrases（解锁 order 拼句子 + talk 亲子对话） |
| l13 晚安，大猩猩 | `spinner: true`（转盘复习）+ phrases ×9（解锁 order 拼句子 + talk 亲子对话） |
| l14 亲爱的动物园 | `spinner: true`（转盘复习）+ phrases ×8（解锁 order 拼句子 + talk 亲子对话） |
| l15 袋鼠也有妈妈吗 | `song.pending`（歌声未到，唱童谣页显示准备中）+ `spinner: true` + phrases ×24（11 种动物一问一答 + 结尾「动物妈妈爱宝宝」，解锁 order 拼句子 + talk 亲子对话）；**`pending` 的课仍不出 puzzle 关卡**（历史 gating，拼图改版后已不依赖封面） |
| l16 从头到脚 | `spinner: true`（转盘复习，12 词）+ `games: ["whack","catch","spot"]`（动作类游戏三关试点，14 关）+ phrases ×24（12 组「Can you … like a X? / I am a X. I can …」一问一答，每词各命中自己那组，解锁 order 拼句子 + talk 亲子对话） |

> 全部课都带 `pop`（选项 2）；除 l15 外都带 `puzzle`（收尾）。这两关由 `activityKeys` 自动追加，无需课时数据。
> `whack`/`catch`/`spot` 是**课时级开关**：目前只有 l16 开着，先看孩子反应再决定是否铺开（不铺开就什么都不用改）。

## 四、加课决策流程

```
新课素材到手
  │
  ├─ 查第二节表：目标形态 = 现有玩法 + 现有变体？
  │     └─ 是 → 纯数据：改 lessons.json（+资源文件）→ pnpm export:lessons → CI 绿 = 收工
  │           （标准新课 = 组件零改动，这是验收线）
  │
  └─ 需要新玩法 / 现有玩法的新形态？
        └─ 代码事件（三步，缺一不可）：
           ① 数据字段按 ADR-007 四约定落 lessons 类型（通用命名/可缺省/可校验/进后端契约）
           ② 组件实现变体分支（首例直写，不预造抽象；第二个使用者出现才泛化）
           ③ 本表登记一行 + validate-data 补组合校验 + 同笔提交
```

> 与 ADR-007 的关系：ADR-007 定了「能力字段怎么进 schema」；本表定「已有哪些能力」。
> 表里没有的能力就是不存在——别靠翻组件代码回忆。
