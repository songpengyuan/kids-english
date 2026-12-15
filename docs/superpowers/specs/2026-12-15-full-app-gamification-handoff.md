# 全站游戏化改造 · 执行交接稿

日期：2026-12-15
状态：**已批准，可直接执行**（含 Three.js 试用边界）
读者：接下这个仓库的实现模型（不必读对话记录）
分支：`feat/l16-gamification`（基于 `main`）
试点已做：L16 软胶玩具机壳层 + 沉浸关。本文把同一方向扩到整站信息架构。
配套视觉：`docs/superpowers/specs/2026-12-15-soft-plastic-skeuo-design.md`、`docs/SKEUO-SPEC.md`、`docs/gamification/`。

本地入口：`http://127.0.0.1:5173/app/#/`（应用在 `/app/`，根路径是备案页，不是 App）。

---

## 0. 你要交付什么

把「课程网站 + 底部三个 Tab」改成「一个孩子能自己走的游戏世界」。允许大改页面结构和导航。

**不必重做的（产品规则保持）**

- 学习目标不变：听懂词、能选、能跟读、能唱、能跟家长做动作。
- 进度口径不变：星星、贝壳、宝箱、已完成玩法键、localStorage 键名（`…-progress-v1` / `…-rewards-v1` / `…-streak-v1`）禁止改名。
- 短冒险完成不等于整课通关；bonus 游戏关不进核心通关集合。
- 错不惩罚：不提示正确答案、不扣已得奖励、无倒计时失败。
- 隐私：孩子录音不得入库。见 `docs/DATA-INVENTORY.md`。
- 数据本体仍是 `frontend/src/data/lessons.json`；`lessons.ts` 只留类型与 normalize。改课后跑 `node frontend/scripts/export-lessons.mjs`。

**必须重做的（界面与路径）**

- 孩子第一眼看到的是「今天玩什么」，不是课程列表网页。
- 全站可点物用软胶玩具机手感（已有 token，见下），不要再做毛玻璃网页条当主控件。
- 每个学习面都是一屏游戏：一个主任务、一个主按钮、图音优先、中文不超过 8 个字。

---

## 1. 已锁定的视觉（不要再开三风格对比）

材质：软胶玩具机。规范：

- `docs/SKEUO-SPEC.md`（L1 贴纸 / L2 按键 / L3 容器）
- `docs/superpowers/specs/2026-12-15-soft-plastic-skeuo-design.md`
- Token：`--sk-gloss` `--sk-depth` `--sk-base` `--sk-shadow` `--sk-press-scale` `--game-hud-*` `--adv-*` `--tip-*`
- 场景色只写在 `frontend/src/styles/`（`tokens.css`、`game-l16-scenes.css`）。组件 style 禁止写十六进制颜色。`frontend/scripts/guard-tokens.mjs` 会拦。
- 主按钮写法：`background: var(--sk-gloss), var(--面色);` 加厚度阴影 `var(--sk-shadow)`，按下下沉并 `scale(var(--sk-press-scale))`。

试验页可留：`#/lab/skeuo`。不要把它当产品入口。

---

## 2. 目标信息架构

孩子侧只有三个房间，家长功能藏在房间角落，不占第一屏。

| 房间 | 现在 | 改成 |
|---|---|---|
| 乐园 | `#/course` 课程卡片列表 | 今日冒险岛：继续上次或家长指定课的大软胶门；下面是课时小岛，点岛进该课世界，不进介绍长文 |
| 音乐屋 | `#/listen` 歌曲列表 | 保留听歌，壳改成玩具唱机（大圆播放键 + 软胶曲目键）。播放中底栏让位规则保持：底栏显隐只认路径（`nav-visibility.ts` 的事故注释不要删） |
| 小家 | `#/me` 设置堆叠 | 孩子先看到图鉴和贴纸墙；家长报告、口令、主题开关收进家长门（现有算术门 `requiresParent`） |

课时内（`#/course/:id`）：

1. 落地是关卡世界（已有 `LessonLevelList`），不是菜单瓷片墙。
2. `games` 含 `cannon` 的课：顶部一颗「今日冒险」金键。路由仍是 `?adventure=1`。序列仍是 `adventurePack.ADVENTURE_SEQ`（puzzle、cannon、whack、spinner）。
3. 介绍页 `#/course/:id/about` 降为家长或次入口，不再是孩子主路径。
4. 所有玩法保持现有 stage 名与 URL（`/course/:id/learn` 等）。只换壳和排版。不要改 stage 字符串，否则进度键对不上。

路由仍用 hash（`/#/course/...`）。不要改成 history 模式。

---

## 3. 代码地图（改这些，别新起引擎）

- `frontend/src/views/learn/LearnView.vue`：课程主页改冒险岛
- `frontend/src/views/learn/LessonView.vue`：玩法分发 `STAGE_BINDINGS` 与沉浸开关
- `frontend/src/views/course/CourseDetailView.vue`：课时落地（地图/菜单切换）
- `frontend/src/views/course/CourseAboutView.vue`：介绍页降级
- `frontend/src/views/listen/ListenView.vue`：音乐屋壳
- `frontend/src/views/me/MyView.vue`：小家拆成孩子层和家长层
- `frontend/src/components/layout/BottomNav.vue`：三房间软胶底栏（仍只在三首页显示）
- `frontend/src/components/layout/nav-visibility.ts`
- `frontend/src/components/game/LessonLevelList.vue`
- `frontend/src/components/activities/GameScene.vue` 与 `GameHud.vue`
- `frontend/src/utils/gameShell.ts`：`IMMERSIVE_STAGES` 已含全部玩法
- `frontend/src/utils/adventurePack.ts` 与 `composables/useAdventure.ts`
- `frontend/src/composables/useLessonFlow.ts`：`LessonStage` 已含 cannon
- `frontend/src/composables/useDeviceRole.ts`：iPad 横屏游戏优先，别删
- `frontend/src/data/lessons.ts`：`LESSON_GAMES` 含 cannon
- `frontend/src/styles/tokens.css` 与 `base.css`（`.k-btn` 已是软胶）

架构说明：`docs/gamification/07-architecture.md`。加关步骤以那篇为准，不要在 `LessonView` 里写下一关 if/else。

---

## 4. 分波执行（每波独立可提交、可玩）

每波结束必须：`cd frontend && npm run type-check`，改到的测试单独跑，以及 `node scripts/guard-tokens.mjs`。准备 push 时在仓库根跑 `bash scripts/ci-local.sh`。提交信息用中文，body 末行写 `--bug=0`。`git add` 写明确路径，禁止 `git add -A`。

### 波 A · 乐园首页（先做）

文件：`LearnView.vue` 及其样式。新小组件放 `frontend/src/components/home/`。

做到：

- 首屏一颗主按钮：「继续玩」或「今日冒险」。有进行中的课就进那课地图；没有就用进度里最近一课；没有进度则第一课。
- 课时改成横向小岛或大键（图 + 短标题），不要表格，不要长介绍。
- 点岛进入 `#/course/:id`（现有详情/地图），不要新路由。
- 软胶主按钮 + 软胶小岛键。暗色走现有 `data-theme=dark` token，不要写死亮色。

验收：不识字也能点到最大的那颗进入上一课。手机竖屏一屏能看见主按钮。

### 波 B · 三房间底栏

文件：`BottomNav.vue` 与相关 token。

做到：

- 三个 Tab 改成软胶键。文案可改短。路由路径不要改（`/course` `/listen` `/me`）。
- `shouldShowNav` 不要掺播放状态。
- 选中态用指示灯（饱和面），不要只靠文字变色。

### 波 C · 音乐屋与小家

- `ListenView`：列表项改成可按的软胶曲目；主播放键保持不小于 `--play-btn`。
- `MyView`：默认展示收藏和图鉴入口（链到已有 `#/me/collection` 与 `#/me/treasure`）。家长中心、主题、报告收进二级，不占首屏一半。
- 不改奖励 store 的数据结构。

### 波 D · 全课关卡世界

`LessonLevelList` 所有课用同一套软胶分站。没有冒险数据的课不显示「今日冒险」金键（现逻辑：`games` 含 `cannon` 才显示）。

每个玩法只查三件事，不要重写出题逻辑：

1. 主目标是否不小于 52px（宽屏 64px）。
2. 听辨题的重听大喇叭是否还在。
3. 主按钮是否已是软胶。漏的补上，不要加霓虹光晕。

优先：quiz、learn、match、speak、puzzle、cannon、whack、spinner、song、talk。其余跟随。

### 波 E · 文档

改完一波，在 `docs/gamification/00-overview.md` 把「当前不做：全站换皮」改成指向本文，并勾上完成的波。不要另写一套互相矛盾的规范。

---

## 5. 明确不要做

- 不要引入通用游戏引擎、物理库或新的状态库（继续 Pinia）。Three.js 仅按第 8 节试用，不能替换出题与进度。
- 不要改 localStorage 键，不要重置星星或宝箱。
- 不要把录音、sqlite、数据库文件提交进 git。
- 不要改 `#/gate` 家长口令与法律页豁免（`gateGuard.ts` 的 `PUBLIC_PATHS`）。
- 不要用 emoji 当功能图标（继续 lucide 或现有 PathIcon）。
- 不要为了拟物生成整屏大图当默认背景。氛围优先 CSS。`frontend/public/games/` 里的 webp 只做可选叠层。
- 不要在组件里写十六进制颜色，也不要写白名单外的媒体查询（见 `guard-tokens.mjs` 的 `BREAKPOINT_APPROVED`）。
- 不要 rebase 或 reset。用新提交向前修。
- 工作区若有别人未提交的文件，不要 add 它们。

---

## 6. 验收清单

- [ ] 冷启动 `#/course`：最大控件是「继续玩」或「今日冒险」，能进课。
- [ ] 三房间底栏在三个首页都在；沉浸玩法页隐藏；播放状态不会把底栏弄丢。
- [ ] `#/course/l16` 冒险金键仍串 puzzle、cannon、whack、spinner，结算不改星级口径。
- [ ] `#/course/l4`（无 cannon）没有冒险金键，关卡仍能进 learn 和 quiz。
- [ ] 亮色和暗色下主按钮对比可读，按下有厚度塌陷。
- [ ] `bash scripts/ci-local.sh` 通过后再 push。
- [ ] diff 里没有孩子录音。

---

## 7. 给执行模型的第一句话

从波 A 开始，只改乐园首页。做完提交再开波 B。不要并行改听歌页和出题逻辑。Three.js 不是波 A 的前置；见第 8 节。

---

## 8. Three.js 试用边界（已批准，可选增强）

仓库已有 `@google/model-viewer`，**尚未引入 `three`**。允许试用 Three.js，但只能当场景层。

### 何时可以上

- 波 A 的 2D 软胶乐园首页已经能点、能进课之后，再考虑在同一页加 3D 小岛背景。
- 或单门样板关（优先 L16 冒险岛 / 单词炮舞台）做一层装饰场景。

### 硬规则

1. **出题与进度仍是 Vue**：星星、贝壳、宝箱、`localStorage` 键名、stage URL、`adventurePack` 序列，Three.js 一律不碰。
2. **必须可降级**：WebGL 不可用、低端机、`prefers-reduced-motion`、动态 import 失败时，自动回到纯 CSS 软胶界面；课不能白屏。
3. **动态加载**：`import('three')` 或独立 chunk。不要把 three 打进冷启动主包。听歌页、设置页、家长页不要为了 3D 变重。
4. **点击落在 HTML 控件上**：主 CTA、小岛键、底栏仍是 DOM + 软胶按压。3D 画布只做背景或非必须装饰；若 3D 物体可点，必须有同等 DOM 后备。
5. **不做**：物理引擎、整站 3D 重写、每课强制 glTF、在组件 style 里写死 `#hex` 场景色（场景色仍进 `frontend/src/styles/`）。
6. **依赖**：若引入 `three`，写进 `frontend/package.json`，控制体积；优先轻量场景（少量 mesh + 简单材质），与软胶玩具机气质一致，不要写实光追风。

### 建议落点（择一，不要同时开）

| 试点 | 目的 | 失败时 |
|---|---|---|
| 乐园首页背景岛 | 世界感 | 保留 2D 小岛键即可玩 |
| L16 冒险结算舞台 | 伙伴集合更立体 | 现有 CSS 结算页 |

试点通过再谈第二处。没通过就删 3D，保留 2D。

---

## 9. 可直接粘贴给执行模型的提示词

```
你在 kids-english 仓库，分支 feat/l16-gamification。
先完整阅读并严格遵守：
docs/superpowers/specs/2026-12-15-full-app-gamification-handoff.md
以及 docs/SKEUO-SPEC.md、docs/superpowers/specs/2026-12-15-soft-plastic-skeuo-design.md。

从波 A 开始：只改乐园首页 LearnView（可新建 components/home/）。
做成「今日冒险 / 继续玩」大软胶主按钮 + 课时小岛；点岛进 #/course/:id。
不要改 stage 名、进度键、奖励口径；不要引入游戏引擎。
Three.js 仅在波 A 的 2D 可玩之后按第 8 节可选试用，且必须可降级。
本地入口是 http://127.0.0.1:5173/app/#/ （注意 /app/）。
git add 写明确路径；提交信息中文，末行 --bug=0；改完跑 type-check、相关单测、guard-tokens。
```

---

## 10. 交接稿完成核对

- [x] 产品规则保留 vs 界面可大改，写清
- [x] 视觉锁死软胶玩具机，不再开风格海选
- [x] 三房间信息架构与课时内路径
- [x] 代码地图与加关边界
- [x] 波 A–E 可独立提交
- [x] 禁做清单 + 验收清单
- [x] 执行模型开场提示词
- [x] Three.js 试用边界（可选、可降级、不挡波 A）
