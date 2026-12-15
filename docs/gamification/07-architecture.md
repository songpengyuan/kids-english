# 07 · 游戏化前端架构

[返回总览](00-overview.md)

对照 [01 原则](01-principles.md) / [02 体验](02-experience.md)：统一操作与反馈，不预建大型游戏引擎，不改旧通关与奖励口径。

## 分层（只增这一层，不另起引擎）

```
LessonView
  ├─ useQuest          闯关地图 / 星级 / 宝箱（旧口径）
  ├─ useLessonFlow     菜单 → 玩法 → 结算
  ├─ useAdventure      短冒险 ?adventure=1（样板课串关，不影响通关）
  ├─ STAGE_BINDINGS    玩法注册表（加关 = 加一行）
  └─ isImmersiveStage  是否藏 HeaderBar、用场景内 GameHud
        │
        ▼
  玩法组件
  ├─ 优先 GameScene + GameHud（tone / scene / #bar / hint）
  ├─ 强自定义氛围可自管根节点，但仍须 GameHud
  └─ 听音四选一逻辑 → useQuizSession（副作用用 hooks 注入）
```

| 模块 | 路径 | 职责 |
|---|---|---|
| 冒险规则 | `utils/adventurePack.ts` | 序列、阵容人数、下一关、进度 done |
| 冒险会话 | `composables/useAdventure.ts` | 抽词、裁词表、next / progress；阵容 `sessionStorage` 跨关保活 |
| 沉浸名单 | `utils/gameShell.ts` | 哪些 stage 整屏 + GameHud |
| 场景壳 | `components/activities/GameScene.vue` | HUD + 舞台布局 + CSS tone |
| HUD | `components/activities/GameHud.vue` | 回家 / 种子进度 / 玩法名 |
| 听音会话 | `composables/useQuizSession.ts` | 出题、错题加赛、星级；不写死皮肤 |

## 加新游戏关（最小步骤）

1. 组件放 `components/activities/`，能套 GameScene 就套；听音选择复用 `useQuizSession`。
2. `lessons.ts`：若为 bonus 游戏关，进 `LESSON_GAMES` + `isBonusActivity`。
3. `LessonView`：`STAGE_BINDINGS` 加一行；需要沉浸则写入 `gameShell.IMMERSIVE_STAGES`。
4. 若进短冒险：改 `adventurePack.ADVENTURE_SEQ`（并更新单测与 [03](03-l16.md)）。
5. 登记 [ACTIVITY-VARIANTS.md](../ACTIVITY-VARIANTS.md)；跑 `type-check` / 单测 / `validate-data`。

## 刻意不做

- 通用实体/物理引擎、跨课剧情状态机、重置星级或宝箱规则。
- 把纸艺木牌或某张 webp 写成每课必选（氛围 CSS 优先，见 02）。
- 在 LessonView 再手写下一关 if/else（应落在 `adventurePack`）。

## 与旧进度的边界

- **短冒险完成 ≠ 整课通关**；bonus 关不进 `coreActivityKeys`。
- `useQuest` 与 `useAdventure` 并行：查询参数与结算 CTA 分流，互不改写对方的完成集合。
