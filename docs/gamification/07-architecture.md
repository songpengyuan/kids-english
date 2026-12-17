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
  └─ isImmersiveStage  是否藏 HeaderBar、由 ActivityFrame 顶栏接管
        │
        ▼
  玩法组件
  ├─ 一律包 ActivityFrame（label / done / total / hint / scene|tone / #hint / #bar / #right）
  ├─ 强自定义舞台内容可自管，但根节点仍须 ActivityFrame（✕ 回家 + 4 颗星星路）
  └─ 听音四选一逻辑 → useQuizSession（副作用用 hooks 注入）
```

| 模块 | 路径 | 职责 |
|---|---|---|
| 冒险规则 | `utils/adventurePack.ts` | 序列、阵容人数、下一关、进度 done |
| 冒险会话 | `composables/useAdventure.ts` | 抽词、裁词表、next / progress；阵容 `sessionStorage` 跨关保活 |
| 沉浸名单 | `utils/gameShell.ts` | 哪些 stage 整屏（隐藏 HeaderBar） |
| 玩法统一骨架 | `components/activities/ActivityFrame.vue` | 顶栏（44px ✕ 回家 + 4 颗星星路 + `#right`）/ 乐乐鸟气泡题干 + 喇叭 / 舞台插槽 / CSS tone；旧 `GameScene`/`GameHud`/`StageHead` 已删 |
| 星星路折算 | `utils/activityStars.ts` | `done/total → 4 颗里程碑星`（`floor(done*4/total)`，封顶 4） |
| 听音会话 | `composables/useQuizSession.ts` | 出题、错题加赛、星级；不写死皮肤 |

## 加新游戏关（最小步骤）

1. 组件放 `components/activities/`，根节点包 `ActivityFrame`（`label/done/total/hint/speaking`、
   `@replay`、`@home="emit('home')"`；场景给 `scene` 或 `tone`）；听音选择复用 `useQuizSession`。
   退出挽留由 `LessonView` 统一弹（乐乐鸟「要回家了吗？」），玩法只 `emit('home')`。
2. `lessons.ts`：若为 bonus 游戏关，进 `LESSON_GAMES` + `isBonusActivity`。
3. `LessonView`：`STAGE_BINDINGS` 加一行；需要沉浸则写入 `gameShell.IMMERSIVE_STAGES`。
4. 若进短冒险：改 `adventurePack.ADVENTURE_SEQ`（并更新单测与 [03](03-l16.md)）。
5. 登记 [ACTIVITY-VARIANTS.md](../ACTIVITY-VARIANTS.md)；跑 `type-check` / 单测 / `validate-data`。
   单测 mock `services/speech` 需包含 `speakZh`（喇叭钮未绑 `@replay` 时的题干回退朗读）。

## 刻意不做

- 通用实体/物理引擎、跨课剧情状态机、重置星级或宝箱规则。
- 把纸艺木牌或某张 webp 写成每课必选（氛围 CSS 优先，见 02）。
- 在 LessonView 再手写下一关 if/else（应落在 `adventurePack`）。

## 与旧进度的边界

- **短冒险完成 ≠ 整课通关**；bonus 关不进 `coreActivityKeys`。
- `useQuest` 与 `useAdventure` 并行：查询参数与结算 CTA 分流，互不改写对方的完成集合。
