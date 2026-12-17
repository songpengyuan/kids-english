# 组件库规范（Component Library）

> 目标：**沉淀可复用的 UI，杜绝"手写第二份"**。
> 阅读对象：AI 生成者、开发者、走查者。与 [DESIGN-GUIDELINES.md](./DESIGN-GUIDELINES.md)（设计总纲）、`src/styles/tokens.css`（视觉 token）配套使用。
>
> **一句话原则**：先找组件，再写代码；新组件进库要过门槛，页面里出现的 UI 只允许"用组件"和"造新组件"两种来源，不允许"复制样式重写一遍"。

---

## 1. 目录约定（组件进哪里）

| 目录 | 放什么 | 例子 |
|---|---|---|
| `src/components/layout/` | 全局框架件：顶栏、底栏、全局开关 | `AppHeader`、`HeaderBar`、`BottomNav`、`SoundToggle`、`ThemeToggle` |
| `src/components/activities/` | 学习玩法（一课内的子玩法/环节） | `LearnView`、`QuizView`、`MatchView`、`SpeakView`、`SongView`、`WordCard`、`Pager`、`LessonFooter` |
| `src/components/game/` | 游戏闯关模式专属 | `GamePath` |
| `src/components/lesson/` | 课内流程件（菜单/结算等） | `LessonResult` |
| `src/components/rewards/` | 奖励反馈（开箱/庆祝） | `ChestReward` |
| `src/components/treasure/` | 宝藏/英雄图鉴 | `HeroFormCard` |
| `src/components/report/` | 家长报告图表 | `MasteryTrend` |
| `src/components/ui/` | 跨页面复用的通用件（按钮、卡片、徽章等） | `AppDialog`、`CuteBackdrop`（逐步把高复用件收进来） |
| `src/components/ui/shadcn/` | **shadcn-vue 原语层**（reka-ui 行为 + cva 变体 + Tailwind 视觉） | `Button`、`Dialog`、`Tabs`、`Switch`；统一出口 `index.ts` |
| `src/services/` | 带全局状态的**服务单例**（语音/音效/震动/主题/PWA），非纯函数 | `speech`、`sound`、`effects`、`haptics`、`theme`、`pwa` |
| `src/views/` | 页面（路由级），**不放可复用件** | `HomeView`、`MyView`、`HeroDetailView`… |

## 2. 现有组件清单（先查这里，再决定造不造）

**顶栏/导航（页面头部一律从这里选，禁止手写 topbar）**
- `AppHeader` —— **主 tab 页**顶栏（学习/游戏/我的）：左侧 tab 名 + 右侧⭐🐚🔥徽章，无返回按钮。
- `HeaderBar` —— **子页面**顶栏：返回按钮（左）+ 标题（**绝对居中**，与右侧徽章无关）+ 右侧插槽。子页面返回去向由父组件决定。
- `BottomNav` —— 底部三 tab 导航（学习/游戏/我的）；子页面隐藏（见 `App.vue` 的 `no-bottom-nav`）。

**全局开关（"我的"页设置区）**
- `SoundToggle` —— 静音开关（只关音效+中文提示语，单词发音保留）。
- `ThemeToggle` —— 亮/暗主题开关。

**活动组件（activities）**：`LearnView`(看图学词)、`QuizView`(听音选图)、`MatchView`(图词连线)、`SpeakView`(跟我读)、`SongView`/`SongStage`(童谣)、`TalkView`(亲子对话)、`WordCard`(词卡)、`Pager`(翻页控件)、`LessonFooter`(课内底部栏)。

**其它通用件**：`PathIcon`(路径图标集)、`ShellIcon`(贝壳图标)、`CuteBackdrop`(背景)。
- `VideoPlayer`（`components/listen/`）—— 通用视频播放器（磨耳朵视频 / 唱歌页共用）：待播态封面+播放键、进度条（含已缓冲 `--b`）、音量滑块+静音（持久化 `kc-video-volume/muted`）、播放速度 0.75×~1.5×（`kc-video-rate`）、循环（列表/单曲）、全屏（图标切换 + 锁横屏）、画中画、键盘快捷键（空格/K、←→ ±5s、↑↓ 音量、M、F、Esc）。设置/循环/速度收在控制条右侧「设置」浮层，小屏固定三枚工具键（设置、音量、全屏）；浮层开着时控制条不收、点画面先收浮层不暂停。
- `SpeakText` —— **统一点读组件**（`ui/`）：任何可点文字包一层即点读（读单词/文案）。单词（lessonId+wordId）走预生成 mp3 → 3s 未播放 → 原生 TTS；文案/中文（zh）走 TTS。props：`text`（必填）、`zh`（中文优先）、`lessonId`/`wordId`（mp3 精确定位）、`ttsOnly`（跳过 mp3）、`rate`/`lang`/`timeoutMs`（默认 3000）/`bypassMute`、`as`（`span`内联默认 | `button`独立按钮）。span 形态自带 `stopPropagation`（点标题听发音不触发宿主点击，如课程卡）。朗读时显示波浪动画，`aria-label`/`aria-pressed` 无障碍齐备。
  - 使用：需要“点文字发音”的场景**优先用它**；进页自动朗读（角色介绍等）仍直接调 `speak`/`speakZh` 服务，不做成组件。
**业务域组件**（按目录归位）：`HomeView`(首页壳，views/)、`GamePath`(关卡地图，game/；不传 `lesson` = 多课总地图，传 = 本课地图)、`HeroFormCard`(英雄形态卡，treasure/)、`ChestReward`(开箱奖励，rewards/)、`LessonResult`(闯关结算，lesson/)、`MasteryTrend`(掌握度趋势，report/)。

**组件库基座（2026-12-17 收口：页面里不再有裸交互元素）**
- `BaseButton` —— **全站唯一的按钮**。变体：`green`/`blue`/`orange`/`gray`（组件库软胶立体面）、
  `plain`（**只给语义与热区，不加任何库视觉**，用于外观已由自身 scoped 样式定义的关卡格、
  游戏靶、选项卡、整卡按钮）；尺寸 `md`/`lg`/`icon`；`block`/`disabled`/`audience="parent"`/`type`;
  `haptic` 默认按变体推导（库视觉开、`plain` 关），需要时显式打开。
- `BaseInput` —— **全站唯一的输入框**（文本/日期/数字/滑杆 `range`）。`v-model` 支持字符串与数字
  （`range`/`number` 回传 number），也支持非受控 `:value`+`@input`（播放器滑杆）；暴露 `{ el, focus }`
  供需要聚焦原生元素的调用方（家长门禁自动聚焦）。
- `ui/index.ts` —— **统一出口**，新代码一律 `import { BaseButton, BaseInput } from "../components/ui"`。

**shadcn-vue 原语（`ui/shadcn/`，2026-12-16 增）**：基于 reka-ui（headless 行为）+ cva（变体）+
Tailwind（token 映射视觉），是新组件的推荐基座。已落地 `Button` / `Dialog` / `Tabs` / `Switch`
（`Tabs` 已接入 `ui/SegmentedTabs.vue`）。迁移原则与避坑记录见
[UI-FRAMEWORK-MIGRATION.md](./UI-FRAMEWORK-MIGRATION.md)：**不是所有组件都强行迁移**——
纯展示件与契约敏感件（如 180ms 退场的 AppDialog、只做类名映射的 BaseButton）保持现状。

## 3. 沉淀规则（新组件进库的门槛）

> **硬规则（2026-12-17 起由 `scripts/guard-ui.mjs` 强制，CI 失败即拦）**：
> ① `src/components/ui/` 之外**不允许**出现裸 `<button>` / `<input>` / `<select>` / `<textarea>`；
> ② 不允许手写 `role="dialog"` / `role="switch"`（用 `AppDialog`/`BaseDrawer`/`Switch`）；
> ③ `ui/*.vue` 每个组件必须在 `ui/index.ts` 导出。
> 复现：`cd frontend && npm run guard:ui`。


遇到"页面里需要的 UI 没有现成组件"时：

1. **先复用**：翻第 2 章清单 + `src/components/` 全目录（`grep -rln "className" src/components`）。同款结构/交互已有 → 直接用，不重写。
2. **再抽象**：同一个 UI 在 ≥2 个页面会用到 → 必须抽成组件放 `src/components/ui/`（或对应目录），**不允许**复制两份样式。
3. **进库门槛**：
   - 视觉值只取 `tokens.css` 的变量（`--gap-*`/`--fs-*`/`--radius-*`/`--shadow-*`/`--c-*`），不硬编码；
   - 关键行为配测试（`src/components/**/__tests__/`）；
   - 顶栏/导航/开关类**强制**用 `layout/` 下的现成件，不得手写。
4. **改造公共组件**：改 `HeaderBar`/`AppHeader`/`BottomNav` 等全局件前，先确认全部使用页（`grep -rln "HeaderBar" src/views`），保证改动后所有页面一致，再补走查。

## 4. 组件统一性约定（当前已固化的标准）

### 4.0 命名与 props 契约（2026-12-17 统一）

- 前缀语义：`Base*` = 无业务语义的原语壳（`BaseButton`/`BaseInput`/`BaseDrawer`）；
  `App*` = 带应用级行为/动画的复合件（`AppDialog` 的 180ms 退场 + `#close` 插槽，历史名保留不改）；
  其余用语义名（`EntryRow`/`IconTile`/`PageShell`/`SegmentedTabs`…）。
- 交互件统一"五件套"props：`variant` / `size` / `block` / `disabled` / `audience`（`kid`|`parent`）。
- 交互件 emit 时**必须带原生事件对象**：`emit("click", ev)` —— 调用方写 `@click.stop` 才不会炸。
- 一律从 `ui/index.ts` 统一出口 import，不写深层相对路径。

## 4. 组件统一性约定（当前已固化的标准）

- **子页面顶栏**：`HeaderBar` 标题**始终居中**（`position:absolute; left:50%`），与右侧有没有徽章无关——连击日历（带"今日目标"徽章）与宝藏罐/报告（无右侧内容）标题位置完全一致。
- **主 tab 页顶栏**：`AppHeader`，标题在左、徽章在右。
- **完成/返回**：返回按钮统一 `PathIcon name="back"` 圆钮（44px 触控区），关闭态用 `close`（36px 弱化）。
- 新页面加入时，先想好它属于"主 tab 页（AppHeader）"还是"子页面（HeaderBar）"，直接引用，不新写 header。

## 5. 评审/走查清单（提交前过一遍）

- [ ] 页面里没有手写 topbar / 手写开关 / 手写导航；
- [ ] 页面里没有裸 `<button>`/`<input>`（`npm run guard:ui` 全绿）；
- [ ] 新增 UI 已查过组件清单，重复结构已抽象；
- [ ] 新组件在 `docs/COMPONENT-LIBRARY.md` 第 2 章登记；
- [ ] 视觉值全部来自 `tokens.css`；
- [ ] 改动全局组件后，所有使用页实测一致（含带/不带右侧插槽两种情况）。
