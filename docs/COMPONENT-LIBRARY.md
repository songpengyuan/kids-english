# 组件库规范（Component Library）

> 目标：**沉淀可复用的 UI，杜绝"手写第二份"**。
> 阅读对象：AI 生成者、开发者、走查者。与 [DESIGN-GUIDELINES.md](./DESIGN-GUIDELINES.md)（设计总纲）、`src/styles/tokens.css`（视觉 token）配套使用。
>
> **一句话原则**：先找组件，再写代码；页面里的 UI 只允许"用组件"和"造新组件"两种来源，不允许"复制样式重写一遍"。
>
> **命名一句话**：`ui/` 里一律 `Base*`，`ui/` 外一律按域命名。没有第三种，也没有"历史名保留"。

---

## 1. 目录约定（组件进哪里）

| 目录 | 放什么 | 现有 |
|---|---|---|
| `src/components/ui/` | **通用原语**，一律 `Base*` 前缀，只从 `ui/index.ts` 出口 import | 17 个（见第 2 章） |
| `src/components/ui/shadcn/` | **shadcn-vue 原语层**（reka-ui 行为 + cva 变体 + Tailwind 视觉），保留上游原名 | `Button`、`Dialog`、`Popover`、`Progress`、`Switch`、`Tabs` |
| `src/components/layout/` | 全局框架件：顶栏、底栏、开关、背景 | `HeaderBar`、`BottomNav`、`SafeBottom`、`SoundToggle`、`ThemeToggle`、`CuteBackdrop` |
| `src/components/activities/` | 一课内的玩法与环节件 | `ActivityFrame`、`LearnStage`、`QuizView`、`MemoryView`、`SpotView`、`CatchView`、`OrderView`、`PopView`、`PuzzleView`、`CannonView`、`WhackView`、`SpinnerView`、`SpeakView`、`TalkView`、`MatchView`、`SongView`、`WordCard`、`Pager`、`LessonFooter`、`FeedbackLayer`、`EchoBubble`、`QuizFeedBird` |
| `src/components/game/` | 闯关地图 | `GamePath`、`LessonLevelList` |
| `src/components/lesson/` | 课内流程件 | `LessonMenu`、`LessonResult`、`LessonThemeBanner`、`LessonDownloadRow` |
| `src/components/home/` | 首页入口件 | `AdventureDoor`、`LessonIsland` |
| `src/components/listen/` | 磨耳朵 | `LessonClipPlayer`、`VideoPlayer` |
| `src/components/rewards/` | 奖励与货币 | `ChestReward`、`ShellIcon` |
| `src/components/treasure/` | 宝藏/英雄图鉴 | `HeroFormCard`、`HeroFormThumbs`、`HeroInfoPanel`、`HeroPoseStage`、`HeroZoomViewer` |
| `src/components/report/` | 家长报告 | `MasteryTrend`、`WeeklyActiveCard` |
| `src/components/mascot/` | 吉祥物 | `MascotToucan` |
| `src/components/gate/` | 家长门禁 | `ParentGate` |
| `src/components/pwa/` | 安装引导 | `AddToHomeDialog` |
| `src/services/` | 带全局状态的**服务单例**（语音/音效/震动/主题/PWA） | `speech`、`sound`、`effects`、`haptics`、`theme`、`pwa` |
| `src/views/` | 页面（路由级），**不放可复用件** | `learn/`、`game/`、`me/`、`listen/`、`course/`、`lab/` |

**`src/components/` 根目录不放 `.vue`**。以前 `PathIcon` / `ShellIcon` / `CuteBackdrop` 三个游离件已分别归到 `ui/BasePathIcon`、`rewards/ShellIcon`、`layout/CuteBackdrop`。

## 2. 现有组件清单（先查这里，再决定造不造）

### 2.1 组件库原语（`ui/`，全部 `Base*`）

| 组件 | 职责 | 关键 props / 说明 |
|---|---|---|
| `BaseButton` | **全站唯一的按钮** | `variant`=`green`\|`blue`\|`orange`\|`gray`\|`plain`；`size`=`md`\|`lg`\|`icon`；`block`/`disabled`/`audience`(`kid`\|`parent`)/`type`/`haptic`。`plain` = 只给语义与热区、不加库视觉（外观由调用方 scoped 样式定义） |
| `BaseInput` | **全站唯一的输入框** | 文本/日期/数字/滑杆 `range`；`v-model` 支持 string\|number（`range`/`number` 回传 number）；也支持非受控 `:value`+`@input`；暴露 `{ el, focus }` |
| `BaseDialog` | 通用弹层 | `ariaLabel`；180ms 退场 + `#close` 事件；焦点陷阱与 Esc 已封装 |
| `BaseDrawer` | 底部抽屉 | 遮罩 + 上滑动画，内容走默认插槽 |
| `BasePageShell` | 子页面壳 | `title`/`icon`/`showBack`/`backLabel`/`close`/`showBadges`/`bare`/`scroll`；内部用 `HeaderBar` + `BasePathIcon` |
| `BaseSegmentedTabs` | 分段选项卡 | `modelValue` + `items[{value,label,icon?}]`，基于 shadcn `Tabs`，滑动指示条 |
| `BaseSectionTitle` | 区块标题 | 默认插槽 + 右侧动作插槽 |
| `BaseEntryRow` | 设置/入口行 | `title`/`desc`/`extra`/`to`/`primary`/`arrow` |
| `BaseEmptyState` | 空态 | `title`/`desc` + 默认插槽 |
| `BaseMetricTile` | 数字指标块 | `value`/`total`/`label` |
| `BaseIconTile` | 线条图标 + 色块 | `tone`/`size` |
| `BaseEmojiTile` | emoji 色块 | `emoji`/`tone`/`size` |
| `BaseSkeuoIcon` | 拟物 3D 实物图标（`/nav/*.webp`） | `name`（learn/listen/me/review/jar/calendar）/`size`/`dim`；<28px 会糊，别缩小 |
| `BasePathIcon` | 路径图标集（内联 SVG） | `name`（back/home/…）/`text`；`currentColor` 跟随主题 |
| `BaseProgress` | **全站唯一的进度条** | `value`/`max`/`label`（无障碍名）；基于 shadcn `Progress`，皮肤沿用全局 `.progress`/`.fill` |
| `BaseSpeakText` | **统一点读** | `text`（必填）/`zh`/`lessonId`+`wordId`（走预生成 mp3）/`ttsOnly`/`rate`/`lang`/`timeoutMs`/`bypassMute`/`as`(`span`\|`button`)。朗读时显示波浪，`aria-pressed` 齐备 |
| `BaseSpeakWave` | 朗读波浪动画 | `size`=`sm`\|`md`\|`lg`；纯展示，音频状态由调用方给 |

阶梯关系：`BaseSkeuoIcon`（真实物件，不可变色）> `BaseIconTile`（线条图标 + 色块，可变色）> lucide 行内图标（紧凑信息行）。

### 2.2 shadcn-vue 原语（`ui/shadcn/`）

基于 reka-ui（headless 行为）+ cva（变体）+ Tailwind（token 映射），新组件的推荐基座。
**保留上游原名**（不叫 `BaseButton` 之类）：这样能跟 shadcn 文档、CLI、上游 diff 对得上。

| 原语 | 职责 | 谁在用 |
|---|---|---|
| `Button` | 按钮行为 + cva 变体（`k-surface` 视觉） | `BaseButton`；`SoundToggle`/`ThemeToggle` 的 `card` 变体 |
| `Tabs` | reka Tabs（roving tabindex + 滑动指示条） | `BaseSegmentedTabs` |
| `Dialog` | **只做行为**：role=dialog、焦点陷阱、Esc、滚动锁定、背景 aria-hidden、点外部事件；视觉由调用方给 | `BaseDialog`、`BaseDrawer`、`ParentGate`、`HeroZoomViewer` |
| `Popover` | **只做行为**：开合状态、点外部/Esc 关闭、焦点归还、trigger 的 `aria-haspopup/expanded`；定位交给 floating-ui（`side`/`align`/`sideOffset`），**不挂 portal**（全屏容器里 teleport 到 body 会看不见）；视觉由调用方给 | `VideoPlayer` 的「设置」「音量」两个浮层 |
| `Progress` | reka Progress：`role=progressbar` + `aria-valuenow/max`；填充用 `width` 百分比（不用 transform，`.fill::after` 高光要靠宽度）；`#indicator` 插槽可整体换形态（连续条 / 一排指示灯） | `BaseProgress`（复习进度条） |
| `Switch` | reka Switch：`role=switch` + `aria-checked` + 键盘切换（受控：只 emit `update:modelValue`）；视觉是软胶囊拨钮（开 `--brand` / 关 `--line`，滑块 `--sticker-border`） | 宝箱家长角的「乐乐鸟语音导览」静音开关（`TreasureView.vue`） |

> **`reka-ui` 只允许在 `ui/shadcn/` 这几个文件里 import**（`guard-ui` 强制）。业务组件直接引 headless 库，
> 等于焦点/Esc/aria 的实现存了第二份，改一处漏三处。
>
> `Dialog` 不提供视觉，是因为四个使用方的外观差得很远（居中卡片 / 底部抽屉 / 门禁 /
> 大图查看），统一视觉只会把它们都改坏；统一的是**行为**。标题通过 `title` prop 传，
> 渲染成 sr-only 的 `DialogTitle`（dialog 必须能被读屏读出名字）。
>
> 原语不留死代码：`Switch` 曾在 2026-12-17 因"没有真正的开关 UI"被删，同日又因
> Kid-First P0 的「乐乐鸟语音导览静音」开关重建（`TreasureView.vue` 家长角）。
> 图标式开关（如 `SoundToggle`）仍走 `Button` 的 `card` 变体；`guard-ui` 会拦住"建了没人用"。

### 2.3 业务组件（按域）

- 顶栏：**全站只有一个顶栏组件 `HeaderBar`**。主 tab 页与子页面都用它，差别在 props（子页面传 `showBack`、主 tab 页传 `showBadges`），没有第二个 topbar 实现。
- 底栏：`BottomNav`（Kid-First P1 起改为**两把玩具钥匙**：学习 `/course` / 听歌 `/listen`），子页面隐藏（`App.vue` 的 `no-bottom-nav`）。
- `VideoPlayer`（`listen/`）：待播态封面、进度条（含缓冲）、音量/静音持久化、0.75×~1.5× 速度、循环、全屏、画中画、键盘快捷键；设置/循环/速度收在「设置」浮层，音量收在「音量」浮层——两个浮层都是 shadcn `Popover`（`side="top" align="end"`），点外部/Esc 收起由原语负责，不再手写 `document.pointerdown`。
- **玩法统一骨架 `ActivityFrame`（`activities/ActivityFrame.vue`，Kid-First P2）**：13 个玩法（15 个 stage 文件）共用同一副「头」：顶栏 = 44px ✕ 回家（只 `emit home`，由 `LessonView` 弹乐乐鸟「要回家了吗？」挽留）+ 固定 4 颗**星星路**（`utils/activityStars.ts`，点亮数 `floor(done*4/total)`；不画数字计数/第二进度条，玩法名进 `aria-label`）+ `#right`；题干 = 乐乐鸟头像 + 一句话气泡（`hint` 或 `#hint`）+ 喇叭钮（父级监听 `@replay` 就交玩法重播；没监听回退 `speakZh(hint)`）；`#bar` + 默认插槽舞台，场景沿用 `scene/tone/scenePos/flush`。旧外壳 `GameScene / GameHud / StageHead / LessonProgressHeader` 已在 P2 删除，**新玩法不许再另造顶栏/进度条**。
- 玩法件统一 emit 契约：`done(stars)` / `progress(percent)` / `total(count)` / `home()`，类型见 `types/index.ts` 的 `ActivityEmits`；`progress/total` 只上给流程/结算层，不再画在玩法页顶栏。

## 3. 沉淀规则（新组件进库的门槛）

> **硬规则（`frontend/scripts/guard-ui.mjs` 强制，CI 失败即拦）**：
> ① `src/components/ui/` 之外**不允许**裸 `<button>` / `<input>` / `<select>` / `<textarea>`；
> ② 不允许手写 `role="dialog"` / `role="switch"` / `role="progressbar"` / 自制浮层（用 `BaseDialog`/`BaseDrawer`/`BaseProgress`/`Popover`）；
> ③ `ui/*.vue` 每个组件必须在 `ui/index.ts` 导出；
> ④ 命名：`ui/*.vue` 必须 `Base*`；`ui/` 外禁止 `Base*`/`App*`；组件名全局唯一；`components/` 根目录不放 `.vue`；
> ⑤ 原语层不得绕过：`reka-ui` 只能在 `ui/shadcn/` 内 import；`shadcn/*.vue` 必须至少被一处使用；
>    `ui/__tests__/X.test.ts` 的 `X` 必须是真实存在的 ui 组件（改名时测试跟着改）。
> 复现：`cd frontend && npm run guard:ui`。

遇到"页面里需要的 UI 没有现成组件"时：

1. **先复用**：翻第 2 章清单 + `grep -rln "关键词" src/components`。同款结构/交互已有 → 直接用。
2. **再抽象**：同一个 UI 在 ≥2 处用到 → 抽成组件放 `ui/`（`Base*`）或对应域目录，**不允许**复制两份样式。
3. **进库门槛**：视觉值只取 `tokens.css` 变量（`--gap-*`/`--fs-*`/`--radius-*`/`--shadow-*`/`--c-*`）；关键行为配测试（`**/__tests__/`）；顶栏/导航/开关**强制**用现成件。
4. **改造公共件**：先 `grep -rln "组件名" src/` 找出全部使用点，改完逐页走查，再提交。

## 4. 命名与 props 契约

### 4.0 命名（硬规则，零例外）

| 位置 | 规则 | 例子 |
|---|---|---|
| `ui/*.vue` | **必须 `Base*`**，语义 = 无业务语义的视觉/交互原语 | `BaseButton`、`BaseDialog`、`BaseSpeakText` |
| `ui/shadcn/*` | 保留上游原名 | `Button`、`Dialog`、`Tabs`、`Popover`、`Progress`、`Switch` |
| `ui/` 之外 | 按所属域命名，**禁止 `Base*` / `App*`** | `HeaderBar`、`ChestReward`、`ShellIcon`、`AddToHomeDialog` |

- `App*` 前缀已**取消**：唯一历史用户 `AppDialog` 已更名 `BaseDialog`（它没有应用级行为，就是个通用弹层，"App"这个名字本身在说谎）。改名时把 180ms 退场、`#close` 插槽等契约原样留在组件里，调用方零改动。
- 组件名全局唯一：同名两份只能靠 import 路径区分，迟早改错文件。
- 组件名必须 PascalCase，文件名 = 组件名。

### 4.1 props / 事件契约

- 交互件统一"五件套"：`variant` / `size` / `block` / `disabled` / `audience`（`kid`|`parent`）。
- 交互件 emit **必须带原生事件对象**：`emit("click", ev)` —— 调用方写 `@click.stop` 才不会在 `undefined` 上调 `stopPropagation`。
- `defineProps` / `defineEmits` **必须类型参数形式**，数组式声明等于放弃类型（`guard-ts` 会拦）。
- 一律从 `ui/index.ts` 统一出口 import：`import { BaseButton, BaseInput } from "../components/ui"`。

## 5. 评审/走查清单（提交前过一遍）

- [ ] 页面里没有手写 topbar / 开关 / 导航（顶栏只有 `HeaderBar`）；
- [ ] 没有裸 `<button>`/`<input>`（`npm run guard:ui` 全绿）；
- [ ] 新组件命名合规、已在 `ui/index.ts` 登记、已在第 2 章补一行；
- [ ] 视觉值全部来自 `tokens.css`；
- [ ] 改动全局件后，所有使用页实测一致（含带/不带右侧插槽两种情况）。
