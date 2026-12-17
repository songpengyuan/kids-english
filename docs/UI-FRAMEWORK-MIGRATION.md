# UI 框架迁移：shadcn-vue + Tailwind CSS

> 2026-12-16 立。本文是本次「引入 shadcn-vue + TailwindCSS、替换已实现组件」的**架构宪法**。
> 与 [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)（视觉规范）、[COMPONENT-LIBRARY.md](./COMPONENT-LIBRARY.md)（组件清单）配套，**不覆盖、不削弱**它们。

---

## 0. 为什么是 shadcn-vue，不是 shadcn/ui

官方 `shadcn/ui` 是 **React** 组件集（底层 Radix UI）。本项目是 **Vue 3**，唯一对口的移植是
**shadcn-vue**（底层 **reka-ui**，原 radix-vue）。因此：

- ✅ 用 `reka-ui` 做 **headless 行为层**（Dialog / Tabs / Switch / Slider / Toggle 的无障碍语义、焦点管理、键盘操作）
- ✅ 用 `tailwindcss@4` + `@tailwindcss/vite` 做 **样式表达层**
- ✅ 用 `class-variance-authority`(cva) + `clsx` + `tailwind-merge` 做变体与类名合并（`src/lib/cn.ts`）
- ❌ 不引入 React、不引入 Radix React、不引入 shadcn 官方 CLI（它生成的是 React/TSX）

shadcn 的精髓是「**组件源码归你所有**」：我们不装一个黑盒 UI 包，而是把组件放在 `src/components/ui/`，
可按项目需要改。这与本仓库「页面只做编排、组件进库要过门槛」的既有约定天然一致。

---

## 1. 分层架构（与原设计系统的映射）

| 层 | 原体系 | 迁移后 | 职责 |
|---|---|---|---|
| ① Token | `styles/tokens.css` | **不变，唯一视觉真源** | 颜色/间距/圆角/字号/动效/层级 |
| ② 表达 | `styles/base.css` 工具类 | `styles/tailwind.css`（`@theme inline`）+ 保留的 base.css | 变量 → Tailwind 命名空间映射 |
| ③ 行为 | 手写 `<button>` / `role=dialog` | **`reka-ui` headless 原语** | 无障碍语义、焦点、键盘、状态机 |
| ④ 基础组件 | `components/ui/*` | 同路径，内部改用 reka-ui + cva + Tailwind | 对外 props/事件契约**保持不变** |
| ⑤ 领域/页面 | `components/{domain}` / `views` | 逐步迁移，行为不变 | 编排业务 |

**铁律**：`tokens.css` 仍是唯一上色层。`tailwind.css` 里
`@theme inline` 全部是 `var(--token)` 引用，**不写一个颜色字面值、不引入 Tailwind 默认色板**。
换主题只改 tokens.css；暗黑主题靠 `[data-theme="dark"]` 自动反转，零额外代码。
`guard-tokens.mjs` 五条守卫**全部保留**，CI 继续强制。

### 1.1 两套体系如何共存（关键）

- Tailwind v4 的 `@theme inline` 把映射内联进实际用到的工具类（未使用不产出），
  例如 `.bg-brand{background-color:var(--brand)}`、`.rounded-card{border-radius:var(--radius)}`。
- `dark:` 变体锚定 `@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *))`，
  与 `services/theme.js` 的 `data-theme` 实现一致。
- Tailwind 全局层放在 `base.css` **之前**引入（见 `main.ts`），项目精调的 reset 覆盖 Tailwind preflight；
  类名刻意不同名（`rounded-card` vs `.card`、`text-hero` vs `.fs-*`），迁移期不会静默互相覆盖。
- 迁移是**逐组件、可回滚**的：一个组件改完、测试过、守卫过，再改下一个。

---

## 2. 儿童组件设计三原则（本次迁移的验收标准）

> 来源：产品对儿童学习软件组件设计的明确要求。这三条**不是新规**，而是把项目已有实践
> 固化成组件层的强制约定——迁移后不得丢失。

### 2.1 大热区与防误触

- 所有核心可点目标（按钮、选项、tab、关闭键的替代）命中区 **≥ `--tap-min`**
  （手机 52px / 宽屏 64px），且触控间距不小于 `--gap-s`。
- 用 `<button>` 语义原生获得大命中区；禁止用 `<span @click>` 当按钮。
- 密集列表能用卡片网格就不用逐行小按钮；**不做** 24px 以下的关闭 ✕——
  家长门禁等确需关闭的，用足够大的按钮或用长按/答错退出（见 2.3）。
- Tailwind 表达：`min-h-tap min-w-tap gap-s`，尺寸值仍来自 token。

### 2.2 强反馈与节奏控制

- 每次点击/拖拽/答题都有**至少一个**清晰反馈：视觉弹跳（`.anim-pop` / `.anim-bounce`）、
  触觉（`services/haptics.ts` 的 `hapticTap` / `hapticSuccess` / `hapticWrong` / `hapticCelebrate`）、
  或音效（`services/sound.ts`）。反馈强度与事件语义匹配（答对 ≠ 过关庆祝）。
- 组件层提供统一的 `useFeedback()` composable：按语义一次性组合「动画类 + haptic + 音效」，
  迁移后的交互件优先调它，不再各处手写三行。
- **节奏控制**：单屏主交互 ≤ 3 个；反馈动画时长走 `--dur-*`，用 `prefers-reduced-motion` 降级；
  禁止高频闪烁、连续无间隔弹跳（避免过刺激）。`anim-wiggle` / `anim-float` 这类循环动画
  只用于静态装饰，不挂在刚点击的元素上。

### 2.3 双角色隔离

- **孩子学习页**：大视觉、强引导、少文字（字号走 `--fs-hero/title`，文案优先语音 `speakZh`），
  组件变体默认 `audience="kid"`。
- **家长中心 / 学习报告**：可复用常规表单与图表组件（Input / Select / Switch / Table / Chart），
  变体 `audience="parent"`，信息密度可高于孩子端。
- **家长校验是硬边界**：进入家长区必须过 `components/gate/ParentGate.vue`
  （简单加法、和 ≤ 10、答错换题防记忆）；**长按**只能作为退出/次要确认的补充，
  不能替代算术锁成为唯一入口。路由级门禁在 `router/parentGuard.ts`，不得绕过。

---

## 3. 组件落地约定

- 基础组件放 `src/components/ui/`，**一律 `Base*`**（2026-12-17 命名收口后不再有例外，见第 10 章），
  **对外 props / emits / 插槽契约不变**——页面零改动是迁移成功的前提。
- 变体用 cva 定义（`variants` / `size` / `audience`），类名经 `cn()` 合并。
- reka-ui 只提供行为，视觉 100% 走 Tailwind 映射类（即 var(--token)）。
- 组件自身仍 **scoped style + 只用 token**；能表达成工具类的优先进模板，复杂结构（伪元素、
  `color-mix()` 光效、scoped `:deep()`）仍留在 `<style>`，不受「禁硬编码颜色」以外的限制。
- 关键行为配测试（`__tests__/`），迁移一个补一个。

## 4. 验证（每步都要过）

```bash
cd frontend
npm run type-check          # vue-tsc
npm run test                # vitest
npm run guard:tokens        # 设计守卫（颜色/变量/断点/tone 混用）
node scripts/validate-data.mjs
node scripts/layout-audit.mjs  # 三端视口走查（改布局必跑）
```

## 5. 关键架构决策（避坑记录）

迁移中踩到并已解决的真实问题，**不要重犯**：

1. **`bg-[var(--sk-gloss),var(--blue)]` 是错的**：Tailwind 的 `bg-[...]` 生成 `background-color`，
   而 `--sk-gloss` 是渐变，必须落在 `background-image`；结果渐变被浏览器整条丢弃，
   构建/类型/守卫全绿也看不出来。→ 立体光效收进 `.k-surface` utility（一处 CSS），
   cva 变体只切 `[--surface-face]` 等变量。
2. **`Parameters<typeof buttonVariants>[0]` 不能进 SFC props**：vue-tsc 能解析，
   但 vitest 的 `@vue/compiler-sfc` 报 "Failed to resolve index type into finite keys"。
   → 变体 props 用显式 interface 声明。
3. **reka-ui Tabs 在 jsdom 下点击不 emit `update:modelValue`**：它走 pointer/key 事件细节，
   而既有测试用 `.trigger('click')`。→ TabsTrigger 加显式 `@click` emit 兜底（真实浏览器无害）。
4. **不要为改而改**：`BaseButton` 已是「只做类名映射、样式单点在 base.css」的良好设计，
   改成 cva 零收益且引入风险 → 保留。`AppDialog` 的 180ms 退场 + slot close 契约敏感，
   reka-ui DialogContent 默认 Teleport 到 body，会破坏 DOM 层级与动画 → 保留手写实现，
   reka-ui Dialog 只作为新原语供新组件用。

## 6. 迁移进度（2026-12-16 已收口）

- [x] 架构底座：依赖、`@tailwindcss/vite`、`@theme inline` 映射、`cn()`、dark 变体、`.k-surface`、文档
- [x] 反馈层：`useFeedback()`（强反馈原则的语义封装）+ 单测
- [x] shadcn 原语层：`Button` / `Dialog` / `Tabs` / `Switch`（reka-ui + cva + Tailwind）+ 契约测试
- [x] 基础组件替换：
  - `SegmentedTabs` → Tabs 原语（对外契约不变）
  - `BaseButton` → `Button` 原语（保留 `.k-btn*` 纯标记类；缩放/位移/禁用态/`data-haptic` 由原语统一）
  - `AppDialog` → reka-ui Dialog（role/焦点陷阱/Esc；保留 180ms 退场 + `#close` 插槽契约）
  - `BaseDrawer` → reka-ui Dialog（底部抽屉形态；保留 open/title/dark/header/close 契约）
  - `AddToHomeDialog` → `BaseButton` + `AppDialog`
  - 展示件全部改 Tailwind token 工具类（去掉 base.css 对应的重复全局样式）：
    `EmptyState` / `EntryRow` / `IconTile` / `MetricTile` / `EmojiTile` / `SectionTitle` / `PageShell`
  - `EntryRow` 同时收编了 `ListenView` 里两处手写 `.entry-row` 列表行（课程/纯听歌单）
- [x] layout 交互件：`SoundToggle` / `ThemeToggle` → `Button` 的 `card + icon` 变体；
  二者自行调 `hapticTap()`，因此 `:haptic="false"` 避免 `data-haptic` 造成双震
- [x] 领域弹层：`ParentGate`（算术门）、`HeroZoomViewer`（大图查看）→ reka-ui Dialog
  （`ParentGate` 用 `:modal="false" + aria-modal + trap-focus`：jsdom 下 modal 的 aria-hidden
  与页面冒烟测试捕获 console.warn 冲突，真实阅读器语义仍由 aria-modal 承担）
- [x] 全量验证 + 上线（108 文件 960 用例、type-check、guard-tokens、validate-data、构建、smoke）

> **迁移原则**：reka-ui 的价值在「交互行为」（焦点、键盘、状态机），
> 纯展示件也有组件壳就迁到 Tailwind token 工具类，但**保留兼容标记类**
> （`.k-btn*` / `.entry-row*` / `.emoji-tile` / `.spk*`），既有测试选择器、
> 父级 `:deep()` 尺寸微调与设计系统守卫无需改口径。

---

## 8. 第三批（2026-12-16 组件收口）踩坑记录

1. **Tailwind v4 主题键的命名空间不能省**：
   - 字重必须写 `--font-weight-mid` / `--font-weight-heavy`；写成 `--font-mid` 会被当成
     `font-family`，`.font-heavy` 静默编译成非法的 `font-family: 600`（无视觉反馈）。
   - 时长必须写 `--transition-duration-fast/base/slow`；写成 `--duration-*` 不生成任何
     `.duration-*` 工具类（过渡直接退化为默认 150ms 甚至无过渡）。
   - 排查手段：构建后直接在产物 CSS 里 `grep` 目标类名，而不是只看构建成功。
2. **base.css 是 unlayered CSS，特异性再低也压过 Tailwind utilities**：
   组件迁到 Tailwind 后必须把 base.css 里同名的旧规则**删掉**，否则旧样式仍生效；
   只保留确需给原生标记用的兼容类名（如 `.entry-row` 已被 `EntryRow` 组件替代）。
3. **reka-ui Dialog 的 `aria-hidden` 在脱离 document 的 jsdom 挂载下会 console.warn**；
   页面冒烟测试会捕获 console.warn 并断言 `errors=[]`。非必须锁滚动/隐藏背景的弹层
   可改用 `:modal="false" + aria-modal="true" + trap-focus`。
4. **`EntryRow` 的标题插槽**：为 `ListenView` 的「标题 + 朗读声波」补 `#title` 插槽；
   行内标题 `min-width: 0` 是 flex 子项省略号生效的必要条件。

---

## 7. 动效与物理层（2026-12-16 第二批：motion-v + @vueuse/core + matter-js）

> 目标：**能交给主流库的交互不再手写曲线**；同类事件同一手感，后续新组件直接复用契约。

### 7.1 引入清单（及为什么不引别的）

| 库 | 版本 | 用途 | 备注 |
|---|---|---|---|
| `motion-v` | 2.14.1 | 弹簧 / 果冻回弹 / 拖拽 / 翻牌 | Motion 官方 Vue 适配：`animate`、`useSpring`、`<Motion>`、`MotionConfig` |
| `@vueuse/core` | 14.4.0 | 手势 / 媒体查询工具 | 对齐 reka-ui 的 `^14.1.0`（避免 pnpm 并存 14/15 两份）；`usePreferredReducedMotion` 已用于减弱动效 |
| `matter-js` + `@types/matter-js` | 0.20.0 / 0.20.2 | 2D 刚体物理 | 仅 `lib/physics.ts` + `/lab/motion` 使用，动态 chunk |
| 移除 | — | `animate.css`（只 `WordCard` 用 1 个 tada）、`@google/model-viewer`（全仓无引用） | |
| 暂缓 | — | `howler.js`（等 BGM 音频与静音语义确定）、`lottie-web`（等设计资源） | 不装未使用依赖 |

### 7.2 统一动效契约

- `src/lib/motion.ts`：`SPRING`（`press` / `pop` / `flip` / `jelly` / `soft`，按交互语义取用）、
  `TWEEN.wiggle` + `WIGGLE_KEYFRAMES`（点击摇摆，替代 animate.css tada）、`DRAG_SPRING`（拖拽释放回弹）。
  **组件不再各自写曲线数字**；颜色/间距仍只走 tokens.css。
- `src/composables/useMotion.ts`：命令式入口 `spring(el, frames, preset)` / `wiggle(el)`；
  声明式直接 `<Motion :animate :transition="SPRING.flip">`。
- 减弱动效：`App.vue` 套 `<MotionConfig reduced-motion="user">` 兜声明式；
  `useMotion` 用 `@vueuse/core` 的 `usePreferredReducedMotion` 跳过命令式。

### 7.3 已迁移 / 验证

- `WordCard`：点击 tada → `useMotion().wiggle()`；`animate.css` 引入与依赖均已移除。
- `MemoryView` 翻牌：CSS transition → `<Motion :animate="{ rotateY }" :transition="SPRING.flip">`（弹簧收束）；
  对外 `.flipped` / `.matched` / `.wrong` 类名契约保留，6 个既有测试全过。
- 开发参照页 `/lab/motion`：SPRING 预设、翻牌/拖拽回弹、matter-js 物理盒（不进底栏，与 `/lab/skeuo` 同级）。
- PWA 壳预缓存排除 `/lab/*` chunk（vite.config.js）：matter-js 不应占首次安装体积。

### 7.4 2D 物理（matter-js）

- 需要碰撞/堆叠/约束/拖拽惯性的玩法统一 `createPhysicsBox()` + `jellyBall()`；
  `lib/__tests__/physics.test.ts` 锁行为（下落、反弹、不穿墙、gravityY=0 不落）。
- **果冻回弹不是刚体物理**：那属于弹簧动画（motion-v）；matter-js 只在真碰撞时用，且只在对应页面动态 import。
- 体积：motion-v 让主包由约 108KB → 169KB gzip（matter-js 在 `/lab` 独立 chunk 约 28KB gzip）。
  后续若需控体积，评估 `LazyMotion` / `domAnimation` 子集。

### 7.5 留给后续

- 拖拽类玩法（Order / Puzzle / Match）手写 pointer 逻辑含多指隔离、防误触、落点判定且有测试，**不整体重写**；
  新拖拽交互优先 `<Motion drag>` 或 `@vueuse/core` 的 `useDraggable`。
- 背景音乐：`howler.js` + 与 `sound.ts` 静音开关的语义边界，待有 BGM 音频资源再引入。
- Lottie：待设计产出矢量动画再引入。

---

## 9. 第四批（2026-12-17）：全站交互元素收进组件库

### 9.1 起点审计（迁移前实测）

| 项 | 数量 |
|---|---|
| 含裸 `<button>` 的 .vue | 55 个文件 / 182 处（其中仅 10 个文件用了 `BaseButton`） |
| 裸 `<input>` | 4 个文件 / 8 处（家长门禁口令、家长中心 `.field` ×4、播放器滑杆 ×2、播放列表进度条） |
| 手写 `role="dialog"` / `role="switch"` | 0（上一批已收口） |
| 裸 `<select>` / `<textarea>` | 0 |

分布（含裸按钮的文件数）：`components/activities` 18、`views/me` 5、`components/treasure` 5、
`components/lesson` 4、`components/ui` 3、`components/game` 3、`views/{learn,lab,course}` 各 2、
`components/{listen,layout,home}` 各 2，其余 `views/GateView`、`views/listen`、`components/{rewards,mascot,gate}` 各 1。

### 9.2 做法：先补库能力，再批量替换（不做"为改而改"的视觉重构）

1. **`Button` 原语加 `plain` 变体**（`Button.vue` 里短路 cva，只输出 `k-btn` 标记类）。
   不能靠 cva 里写零值去抵消 `min-h-tap`/`text-on-tone`：同属性工具类的胜负由产物 CSS
   顺序决定（第 8.1 条同源坑），会静默改掉关卡格/游戏靶的尺寸与字色。
2. **`BaseButton` 补三个口**：`size="icon"`（透传原语正方形图标钮）、`audience="parent"`、
   `type`（表单提交）；`click` 事件改为**带原生 `MouseEvent`**——否则 `@click.stop`
   会对 `undefined` 调 `stopPropagation` 直接抛错（ChestReward/LessonThemeBanner/HeroInfoPanel 都这么写）。
3. **触感默认值按变体推导**：库视觉按钮 `data-haptic` 开，`plain` 默认关。
   `data-haptic` 会由 `services/haptics.ts` 往元素里插一个透明 `switch` 子元素（Safari 触感），
   182 个按钮全开会等于给每个靶/卡片塞一个子节点，还会和组件内已有的 `hapticTap()` 双震；
   老代码里手写的 `data-haptic` 属性仍被尊重。
4. **`BaseInput` 新建**：`v-model`（`range`/`number` 回传 number）+ 非受控 `:value`/`@input`
   （播放器滑杆就是这条）+ `defineExpose({ el, focus })`（家长门禁自动聚焦要拿原生元素）。
   同样只给 `k-input` 标记类，外观归调用方 scoped 样式——零视觉变化。
5. **批量替换**：脚本只在 `<template>` 块内、跳过 HTML 注释，把 `<button …>` 改写成
   `<BaseButton variant="plain" …>` 并补 import；`<input>` 逐个换成 `BaseInput`。
   自闭合 `<button … />`（Pager 圆点、姿势点）保持自闭合形态。
6. **统一出口**：新增 `src/components/ui/index.ts`，16 个组件全部登记。

### 9.3 规范固化：`scripts/guard-ui.mjs`

把"只许用组件库"变成会失败的检查（`npm run guard:ui`，已接入 `ci-local.sh` 两个分支）：

- `src/components/ui/` 之外出现裸 `<button>`/`<input>`/`<select>`/`<textarea>` → 失败；
- 手写 `role="dialog"`/`role="switch"` → 失败（`role="tab"` 不查：挂在普通按钮上是合法 ARIA）；
- `ui/*.vue` 有组件没在 `ui/index.ts` 导出 → 失败。

### 9.4 结果

- 迁移后：`BaseButton` 53 个文件 / 214 处，`BaseInput` 8 处，裸交互元素 0；
- 单测 117 文件 / 1040 条全绿（新增 `plain` 变体、`BaseInput` 契约共 4+4 条）；
- `type-check`、`guard-tokens`、`guard-ui`、`validate-data`、构建、白屏冒烟、PWA 全过。

## 10. 第五批（2026-12-17）：组件命名收口，零例外

第 9 章留了个尾巴：`AppDialog` 因为"历史名、改它不划算"被文档约定保留，`ui/` 里同时躺着
`BaseButton`（有前缀）、`AppDialog`（另一个前缀）、`PageShell`/`IconTile`/`SpeakWave`（没前缀）
三种风格。约定里写着"不为改而改"，结果就是**命名没有规则可执行**——新人（含 AI）看不出该起什么名，
守卫也拦不住。这一批把约定改成硬规则。

### 10.1 规则（已进 `guard-ui.mjs`，零例外）

| 位置 | 规则 |
|---|---|
| `ui/*.vue` | 必须 `Base*`（无业务语义的视觉/交互原语） |
| `ui/shadcn/*` | 保留上游原名 `Button`/`Dialog`/`Tabs`/`Switch`（加前缀就失去跟 shadcn 文档、CLI、上游 diff 的对照） |
| `ui/` 之外 | 业务组件按域目录命名，**禁止 `Base*` / `App*`** |
| 任意位置 | 组件名 PascalCase、全局唯一；`components/` 根目录不放 `.vue` |

`App*` 前缀**整体取消**：它原本的语义是"带应用级行为的复合件"，但唯一的用户 `AppDialog`
就是个通用弹层——名字在说谎，就该按真实语义改成 `BaseDialog`。

### 10.2 改了什么

- `ui/` 内 12 个组件补 `Base` 前缀：`EmojiTile`→`BaseEmojiTile`、`EmptyState`→`BaseEmptyState`、
  `EntryRow`→`BaseEntryRow`、`IconTile`→`BaseIconTile`、`MetricTile`→`BaseMetricTile`、
  `PageShell`→`BasePageShell`、`SectionTitle`→`BaseSectionTitle`、`SegmentedTabs`→`BaseSegmentedTabs`、
  `SpeakText`→`BaseSpeakText`、`SpeakWave`→`BaseSpeakWave`、`AppDialog`→`BaseDialog`、
  `SkIcon`→`BaseSkeuoIcon`（`Sk` 是内部缩写，文档里没人看得懂；导出类型 `SkIconName`→`SkeuoIconName`）。
- 三个"游离在 `components/` 根目录"的组件按语义归位：`PathIcon`→`ui/BasePathIcon`、
  `ShellIcon`→`rewards/ShellIcon`（贝壳是奖励货币，属 rewards 域）、
  `CuteBackdrop`→`layout/CuteBackdrop`（全局背景，属框架件）。
- `AddToHomeDialog`→`components/pwa/AddToHomeDialog`：它有安装平台判定等业务逻辑，不是原语。
- 对应的测试随组件移动：`ui/__tests__/AddToHomeDialog.test.ts` → `pwa/__tests__/`。

### 10.3 怎么改的（避免出错的做法）

一次性 codemod（`/tmp/rename-ui.mjs`，未入库）：先按"旧绝对路径 → 新绝对路径"映射重写
85 处相对 import（相对路径逐文件重新计算，不靠字符串替换），再做标识符整词改名（95 个文件），
最后移文件。**顺序很关键**：先改 import 再移文件，这样每条 import 都能解析回它原本指向的旧位置，
不会因为文件已经不在而猜错。移动后单独修 4 个文件自身的内部相对路径（深度变了）。

历史章节（第 6~9 章、`DEVELOPMENT.md` 变更记录）保留当时的组件名，它们记录的是那时的事实；
**看当前口径只认 `docs/COMPONENT-LIBRARY.md`**。

### 10.4 结果

- 组件库 16 个组件全部 `Base*`；`ui/` 外 0 个 `Base*`/`App*`；`components/` 根目录 0 个 `.vue`；
- 单测 118 文件 / 1048 条、`type-check`、`guard-ui`、`guard-ts` 全绿；
- 组件改名后 DOM 与样式零变化（只改标识符与文件位置，class 名一个没动）。

## 11. 第六批（2026-12-17）：shadcn 原语层收口——没人用的删掉，绕过它的收回来

上一批把命名统一了，但原语层还有两个反向问题：**建了没人用**和**用了不等于走原语**。

### 11.1 审计结果（改之前实测）

| 原语 | 使用方 | 问题 |
|---|---|---|
| `shadcn/Button` | `BaseButton`、`SoundToggle`、`ThemeToggle` | 正常 |
| `shadcn/Tabs` | `BaseSegmentedTabs` | 正常 |
| `shadcn/Dialog` | **0** | 而 `BaseDialog`/`BaseDrawer`/`ParentGate`/`HeroZoomViewer` 四处在**各自**直接 import reka-ui Dialog |
| `shadcn/Switch` | **0** | 全站没有真正的开关 UI（音效/主题是图标按钮），纯死代码 |

后果：焦点陷阱、Esc、aria 的实现散在 5 个文件里，改一处漏四处；`Switch` 占着导出位误导后来者。

### 11.2 做法

1. **`shadcn/Dialog` 改成"只做行为"**：`title`/`description`（渲染 sr-only 的 Title/Desc）、
   `open`/`modal`/`trapFocus`、`overlay`（调用方自己画遮罩时关掉）、`contentClass`/`overlayClass`、
   `preventAutoFocus`、`forceAriaModal`；事件透出 `escapeKeyDown` / `pointerDownOutside`。
   四个使用方外观差得远（居中卡片/抽屉/门禁/大图），统一视觉只会都改坏——统一的是行为。
2. **四处收回**：`BaseDialog`、`BaseDrawer`、`ParentGate`、`HeroZoomViewer` 全部改调
   `ui/shadcn/Dialog`，删掉各自的 `DialogRoot/DialogContent/DialogTitle` 与重复的 aria 样板。
   现在 `reka-ui` 只出现在 `ui/shadcn/` 三个文件里。
3. **删 `Switch`**：没有使用者。要用时按 shadcn 文档重建（10 行），比留一具尸体强。
4. **测试跟着组件走**：`AppDialog.test.ts`→`BaseDialog.test.ts`、`SpeakText.test.ts`→`BaseSpeakText.test.ts`。

### 11.3 踩坑：`display` 不在自己文件里的元素，scoped 样式会失效

卡片 DOM 从"本文件模板"挪进了子组件（`ShadcnDialog` 的 `DialogContent`），父组件的
scoped 属性不再挂在卡片元素上，`.app-dialog-card` / `.drawer` / `.gate-card` / `.zoom-card`
全部失配。修法是 `:deep()`：

- `.app-dialog-card` → `:deep(.app-dialog-card)`（编译成 `[data-v-x] .app-dialog-card`，
  祖先就是同文件的遮罩，能匹配）
- **`@media` 块里的同名规则也要一起改**（`BaseDrawer` 的 reduced-motion 分支漏改过一次）
- 逗号分组的选择器只能逐个包（`.a, .b {}` 里只包 `.b` 会得到半截 `[data-v]` 语义）
- 最隐蔽的一条：`.zoom-mask.leaving .zoom-card` 不能整体包成 `:deep(.zoom-mask.leaving .zoom-card)`
  ——那会要求再套一层带 scope 的祖先；正确写法是 `.zoom-mask.leaving :deep(.zoom-card)`。
  编译产物已核对：`.zoom-mask.leaving[data-v-3983abca] .zoom-card`。

### 11.4 规则（已进 `guard-ui.mjs`）

- `reka-ui` 只允许在 `ui/shadcn/` 内 import；
- `shadcn/*.vue` 必须至少被一处使用（禁死原语）；
- `ui/__tests__/X.test.ts` 的 `X` 必须是真实存在的 ui 组件。

### 11.5 结果

- `reka-ui` 引用点：5 个文件 → 3 个（全在 `ui/shadcn/`）；`shadcn` 原语 4 → 3，全部有使用方；
- 单测 118 文件 / 1048 条、`type-check`、`guard-ui`、`guard-ts`、构建、白屏冒烟、PWA 14/14 全过；
- 编译后选择器逐条核对（`[data-v-*] .app-dialog-card`、`.drawer-mask[data-v-*]`、
  `.gate-mask[data-v-*]`、`.zoom-mask.leaving[data-v-*] .zoom-card`），弹层视觉与动画未变。

## 12. 第七批（2026-12-17）：连"觉得没必要改"的都改掉

上一批结束时我留了三条"看过但没动"的理由：播放器浮层不好迁、进度条只一处、
`Switch`/`Toast` 之类的空目录没人用。用户一句话推翻：**"没改的也要改，之前不用的就直接删掉"**。

### 12.1 做了什么

1. **新增 `shadcn/Popover`**：把 `VideoPlayer` 里两个手写浮层（`.vp-pop--menu` 设置、
   `.vp-pop--vol` 音量）收进原语。行为全交出去：开合、点外部收起、Esc、焦点归还、
   trigger 的 `aria-haspopup/expanded`；本组件里那份 `document.pointerdown` capture 监听
   连同 `.vp-pop, .vp-tool--pop` 的"算不算内部"判定一起删了。
2. **新增 `shadcn/Progress` + `BaseProgress`**：`ReviewView` 的复习进度条迁过去。
   `guard-ui` 顺势加规则 `role="progressbar"` 只能出现在 `ui/` 内——**立刻抓到第二处**
   我在上一批漏掉的：`GameHud` 的一排指示灯（12 个玩法关卡一直在用的 HUD）。
   它不适合换成连续条（那排点是"软胶玩具机"的一部分），所以 `Progress` 支持 `#indicator`
   插槽换形态，语义仍由原语给，视觉留在 GameHud。
3. **删 `game/LessonPathMap.vue`**：全仓零引用（只有文档目录表提到它），已从目录表移除。
4. **滑块不迁**：`range` 仍走 `BaseInput`（seek / 音量 / 磨耳朵进度三处）。理由是会重写
   `--p`/`--b` 双色的拖拽手感与 iOS 上的 seek，收益与风险不成比例；它是"一个组件"，
   不是"手写一份"。

### 12.2 踩坑：Popover 的定位与 scoped 属性

- **不能挂 portal**：播放器浮层在**全屏容器内部**，全屏时只有全屏元素子树会渲染，
  teleport 到 body 会直接看不见。所以 `Popover` 不包 `PopoverPortal`。
- **定位让给 floating-ui**：原来靠 `.vp-pop{position:absolute;right:0;bottom:100%+gap}`，
  迁过来改成 `side="top" align="end" :side-offset="8"`，原绝对定位三行删掉。
  好处是贴边会自动翻转（以前在小屏上会被裁）。
- **scoped 属性又一次不落在"不是本文件模板"的元素上**：`contentClass` 传给
  `PopoverContent` 时，那个根 div 是 `shadcn/Popover` 造的，`VideoPlayer` 的 `data-v`
  不挂上去，`.vp-pop` 的皮肤（背景/圆角/阴影）会全丢。修法比上一批的 `:deep()` 更省：
  **把皮肤 div 放回调用方模板里，作为 content 的子节点**，让它拿到 scoped 属性。
- **`PopoverContent` 的 Modal/NonModal 是 `defineAsyncComponent`**：浮层要等一个微任务
  才落 DOM。真机上无感，但单测里 `await trigger("click")` 之后拿不到节点，
  必须 `await flushPromises()`（测试里已按此改）。

### 12.3 结果

- `shadcn` 原语 3 → 5（`Button`/`Dialog`/`Popover`/`Progress`/`Tabs`），全部有真实使用方；
- `ui/` 原语 16 → 17（新增 `BaseProgress`）；手写 `role=progressbar` 归零；
- 单测 119 文件 / 1051 条、`type-check`、`guard-ui`、`guard-ts`、构建、白屏冒烟、PWA 14/14 全过。
