# ADR-010: Kid-First UI —— 面向 5 岁孩子的导航、首页与玩法统一骨架（P0–P2）

## Status

Accepted（2026-12-17 落地：P0 儿童 token + 乐乐鸟语音导览、P1 新首页与两键托盘、P2 `ActivityFrame` 玩法统一骨架；P3–P4 待做）

## Context

应用已有一套儿童化的视觉底子（暖纸底、软胶玩具质感、大圆角、乐乐鸟、今日冒险门、开宝箱三击），
但结构上仍有一段**讲给大人听的东西**留在孩子的路径上：

- 底部三 tab 是三个要读、要猜的词（「学习 / 磨耳朵 / 我的」），而「我的」里一半是家长内容；
- 首页首屏是说明文式的岛链文案，主行动（今天玩哪课）不够突出；
- 奖励以数字为主展示（星星/贝壳/连击），5 岁孩子对数字无感；
- 家长入口与孩子内容混在同一页。

真实受众是**不识字、手指粗、只有 3–5 分钟注意力**的 5 岁孩子：界面必须一屏一主物、
不认字也能走通主流程、语音带路、家长区退到孩子路径之外。完整设计稿见
`docs/UI-KID-FIRST-REDESIGN.md` 与 `docs/design/kid-first-redesign.html`。

## Decision

按 P0–P4 分阶段落地，本轮完成 **P0（地基）+ P1（新首页与导航）+ P2（玩法统一骨架）**：

1. **儿童 token（P0）**：`tokens.css` 新增 `--tap-kid`（88px / 宽屏 112px）、`--tap-gap`、
   `--radius-toy`、`--fs-word` / `--fs-word-label` / `--fs-kid` / `--fs-kid-btn`、
   `--sticker-border`、`--tray-face`、`--sleep-face`，亮/暗双值；`guard-tokens` 通过。
2. **乐乐鸟语音导览（P0）**：`speech.ts` 新增 `speakGuide(text)`（固定角色音色
   `GUIDE_VOICE = { rate: 1.05, pitch: 1.4 }`，受音效总开关与背景音乐门约束，返回是否真的出声）；
   `useMascot` 新增 `guide / guideText / replayGuide / clearGuide / guideMuted / setGuideMuted /
   toggleGuideMuted / replay`；静音持久化 `localStorage["kids-english-guide-muted-v1"]`，
   静音后**字幕照常显示**、只不开口；`MascotToucan` 气泡加「再听一次」喇叭钮（静音时显示静音态）。
3. **新首页（P1，`PracticeView.vue`）**：从上到下只有一件事——一按进门：
   - 顶栏：左上**宝箱**圆键（贴纸数徽章 → `/me/treasure`）· 右上低对比「家长」小门（→ 算术门 → `/me/parent`）；
   - **乐乐鸟导览条**：头像 +「今天去 XXX 家！」字幕 + 喇叭重听（600ms 后开口，1.2s 内说完一句）；
   - **今日冒险门**（`AdventureDoor.vue` 重写）：全页唯一主目标，金色大门 + 圆形舷窗封面 + 玩法引子 + 课名；
   - **我的脚印**：最多 4 个走过的课（`LessonIsland.vue` 无字化：封面 + 勾章/蓝点）+ 一格虚线「?」剪影；
   - **两把玩具钥匙**（`BottomNav.vue` 重写）：学习 `/course` / 听歌 `/listen`，删除「我的」tab；
   - 一级屏可点目标 ≤ 4（宝箱、主门、两键托盘；家长小门为低对比次要入口）。
4. **宝箱替代「我的」（P1）**：`TreasureView.vue` 升为一级页「宝箱」，收编旧 `MyView.vue`
   的孩子层入口（收藏册 / 学习日历 / 复习）与家长角（速览条、家长中心、夜间模式、
   乐乐鸟语音导览静音开关、添加到桌面）；`MyView.vue` 删除。
5. **路由（P1）**：`/me` → `/me/treasure` 重定向（旧书签/旧链接不 404）；
   `parentGuard` 未解锁时重定向 `/course?parentGate=1`，由首页弹 `ParentGate`（原 `/me?parentGate=1`）。
6. **原语补齐**：新增 `ui/shadcn/Switch.vue`（reka-ui `SwitchRoot`，`role=switch` + `aria-checked`），
   供宝箱家长角的导览静音开关使用；`guard-ui` 强制手写 `role="switch"` 改用该原语。
7. **玩法统一骨架（P2，`ActivityFrame.vue` + `utils/activityStars.ts`）**：
   - `ActivityFrame` 收编 13 个玩法（16 个 stage key）的「头」：顶栏 = 44px ✕ 回家（只 `emit home`）
     + **固定 4 颗星星路**（`starPathStates(done,total)`，点亮数 = `floor(done*4/total)`，封顶 4；
     不画数字计数、不放第二进度条，玩法名只进 `aria-label`）+ 可选 `#right` 控件；
     题干 = 乐乐鸟头像 + 一句话气泡（`hint` 或 `#hint` 插槽）+ 喇叭钮（父级监听 `@replay`
     就交玩法重播目标音/整句；没监听回退 `speakZh(hint)`）；可选 `#bar`；舞台默认插槽，
     场景沿用 `scene / tone / scenePos / flush` 的世界语言。
   - 15 个 stage 组件（learn/memory/quiz/match/speak/order/song/talk/spinner/pop/puzzle/cannon/
     whack/catch/spot）全部改为根节点包 `ActivityFrame`，**删除旧外壳**：
     `GameScene.vue`、`GameHud.vue`、`StageHead.vue`、`LessonProgressHeader.vue`。
     `TalkView` 等玩法内部舞台/触点/状态机保持原样，反馈层仍是全局 `FeedbackLayer`
     （`useGameFeedback`，`LessonView` 在 `isPlay` 时挂一份）。
   - `LessonView`：`HeaderBar` 只留给 `menu` / `result` 等非玩法阶段（玩法局顶栏完全由
     `ActivityFrame` 承担）；不再挂 `LessonProgressHeader`、不再读 `playPct/playTotal`。
     退出挽留升级为乐乐鸟「要回家了吗？」（`leave-mascot` + `leave-title` / `leave-sub`），
     两枚大键「继续玩」（留在玩法）/「回家」（才真正 `back()`）；`onBack()` 弹窗前先 `speakZh("要回家了吗？")`。
   - 玩法仍按统一契约 `emit("progress")` / `emit("total")`（结算/流程层用），只是不再上屏。

## Consequences

**变容易的**
- 一级导航只剩两枚图标键 + 一个宝箱，不识字也能走「进门 → 玩 → 收集 → 回家」；
- 语音与字幕同文案（导览条 / 气泡都可重听），静音后仍可读，公共场合与睡前可用；
- 家长内容从孩子路径退到首页右上角小门 + 宝箱家长角，双重算术门保护；
- 旧的 `/me` 书签、家长门回跳路径全部兼容重定向，不 404。

**变难的 / 新债**
- 首页不再是「10 个岛全摊开」的地图，**走过的课只在脚印里、其余课不可直达**——
  这是刻意的（一屏一主物），但「找某一课重玩」的路径变长，后续 P3 可考虑在宝箱里给课表；
- 导览句依赖 `mainLesson.title` 拼装（「今天去 X 家！」），标题过长会换行，需要保持课名短；
- **星星路折算按里程向下取整**：5–6 步的局在 1/4 里程前（如 5 题答对 1 题 = 20%、
  6 轮拼完 1 只 = 16.7%）不会点亮第一颗星，只在第一颗显示「进行中」；这是「看大段进度而非计步」
  的刻意代价，若试玩反馈「动得太慢」，先考虑把公式改成 `ceil`/四舍五入，而非退回一排种子点；
- 玩法页不再显示数字计数（进度/第几题），家长要看细粒度数据得进结算/家长区；
- 新玩法必须包 `ActivityFrame`（`label / done / total / hint / @replay / @home`），
  **不许再另造顶栏/进度条**；其单测若 mock `services/speech`，必须带 `speakZh`
  （气泡喇叭在父级没监听 `@replay` 时回退调用它，已多次绊倒旧 mock）；
- 测试网需要同步：`BottomNav` 两键语义、`MascotToucan` dock 规则（首页不再 dock）、
  宝箱页收编后的 `pages.smoke` 断言、`/me` 重定向与 `parentGate` 落点；
  以及 P2 的 7 个外壳断言测试（`ActivityFrame / PopView / PuzzleView / CannonView / TalkView /
  OrderView / LessonLeaveConfirm`）改写到星星路与乐乐鸟挽留契约；
- 新增中文文案需要重跑 `frontend/scripts/subset-font.py` 更新子集字体。

**边界与失效条件**
- 静音开关只管「乐乐鸟开口」（气泡语音、导览、`oopsVoice`、`cheerEn`），
  不影响音效总开关（单词发音 mp3 / 童谣仍是独立通道）；
- 背景音乐播放期间导览让位（iOS TTS 会暂停 `<audio>`），此时只有字幕；
- 家长区继续保持「非拟物、低对比」（`docs/UI-KID-FIRST-REDESIGN.md` §8），
  不要把玩具质感带进家长小屋。

## Alternatives considered

- **保留三 tab，只把「我的」改名为「宝箱」**：仍然是三个要读的词，且宝箱是"偶尔进一次"的口袋，
  不配占用一级导航；改为首页左上角圆键 + 两键托盘，一级目标从 6+ 降到 4。
- **首页继续用乐乐鸟 dock 常驻 + 页内导览**：会同时出现两只鸟；P1 起首页不挂 dock，
  导览条里的鸟承担带路，dock 只在宝箱/收藏册/课程详情保留。
- **导览用独立音频文件**：需要为每句话预生成 mp3 且课名动态变化，维护成本高；
  复用 `speechSynthesis` + 角色音色参数（1.05 / 1.4）即可与全站中文 TTS 区分，且零资源。
- **宝箱保留旧「我的」页的「荣誉三数」与唯一主行动「继续玩」**：宝箱是口袋不是今日决策页，
  主行动只应该出现在首页主门；宝箱聚焦「宝贝 + 家长角」。
- **手写 `role="switch"` 开关**：`guard-ui` 明确禁止手写开关语义（键盘/焦点/ARIA 会各写一份）；
  按 shadcn 约定重建 `ui/shadcn/Switch.vue`，并由宝箱真实使用（原语不留死代码）。
- **P2 先在 `ActivityFrame` 内做灰度开关（一个玩法先切、通过再推广）**：
  设计稿风险表里预留了这条；实际落地改为**一次把 13 个玩法全切到 `ActivityFrame` 并删除旧外壳**
  （`GameScene/GameHud/StageHead/LessonProgressHeader`），靠全量单测（1132 例）与
  `guard:tokens / guard:ui / guard:ts / validate-data` 门禁兜底。理由：保留开关意味着两套壳
  长期并存、测试也要双写，反而扩大 P2 的风险面；统一骨架本身就是「一处改、处处一致」。
- **星星路照旧按题数画一排种子/圆点**：那会回到「数不清还剩几个」的问题；固定 4 颗里程碑星
  用位置表达"做到哪一段"，折算细节集中到 `utils/activityStars.ts` 一个纯函数里，改口径只动一处。
