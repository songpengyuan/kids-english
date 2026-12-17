# 06 · L16 样板课工程对照清单

[返回总览](00-overview.md)

对照目标「完整游戏化样板课」的**工程侧**证据。观感与孩子反应见 [04](04-playtests.md)，不在此勾完成。

分支：`feat/l16-gamification`（交付时尚为工作区改动；是否拆 commit 由人决定）。

| 目标项 | 工程证据 | 状态 |
|---|---|---|
| 功能分支 | `git branch` → `feat/l16-gamification` | 有 |
| 彩虹单词炮 | `CannonView.vue`：纯 CSS 炮 + 扇形气球 + 长按连转 + `sfxAim` + 炮弹飞向气球中心 + 松手吸附 + 同层瞄准线；`LESSON_GAMES` 含 `cannon`；L16 `games`；路由；单测；成人冒烟对准发射进度点亮 | 有 |
| 升级拼图 | 洗牌、点按落位、拼好念动作句/展台；`ActivityFrame` 统一顶栏；奶油「拼好啦」 | 有 |
| 升级转盘 | 沉浸 HUD、先开口再「一起做动作」、横屏并排、嘉年华底 A3 | 有 |
| 升级打地鼠 | 后半 `Find the X`、点错重播目标、草地 A4 | 有 |
| 统一 HUD/反馈 | `ActivityFrame`（✕ 回家 + 4 颗星星路 + 乐乐鸟题干 + 喇叭）；点错晃/不消失/重播目标；答对说话后再推进；炮/地鼠命中闪光与连中庆祝；拼图/转盘正反馈加强 | 有 |
| 关卡列表分站 | `LessonLevelList` 语义分站横滑（热身/练/说/运动会/表演/奖励）+ 圆点；L16 冒险条 | 有 |
| L16 全关沉浸 | `IMMERSIVE_STAGES` 含 song/talk 及全部核心+动作关；15 个 stage 文件全部包 `ActivityFrame`（Kid-First P2 删旧 GameScene/GameHud/StageHead）；接果子/找一找文案收为运动场口径 + 动作句反馈 | 有 |
| 短冒险 | `adventurePack` + `useAdventure`（阵容 sessionStorage）；优先企鹅/猴/海豹/象；play 主 CTA + 关卡页「今日冒险」四步路标；puzzle→cannon→whack→spinner；结算伙伴集合 / 自动谢幕 / 再玩一次；局内进度带站名 | 有 |
| 游戏化架构层 | `07-architecture.md`；`gameShell` 沉浸名单；LessonView 不再内联冒险序列 | 有 |
| 旧进度与奖励 | `isBonusActivity` / `BONUS_ACTIVITIES` 含 LESSON_GAMES；宝箱不算 bonus | 有单测 |
| type-check | `npm run type-check` 绿 | 有 |
| 单测 | `npm run test` 912（含 adventurePack / useAdventure / gameShell / Cannon / CourseAbout） | 有 |
| validate-data | `node scripts/validate-data.mjs` 绿 | 有 |
| docs/gamification | 00–07；ACTIVITY-VARIANTS / ADAPTATION-GUIDE / ROADMAP 已链 | 有 |
| 前后端种子 | `export-lessons.mjs`：l16 `games` 含 cannon，与前端一致 | 有 |
| 主操作触控 ≥52 | `ActivityFrame` ✕ 回家、拼图喇叭、转盘「转一转/下一题」、EchoBubble、单词炮气球等 | 有（代码） |
| 氛围 CSS 优先 | L16 相关玩法均为 CSS 底+CSS 装饰；整屏 webp / tuft 不再默认引用；洞口有 CSS 兜底 + 可选 hole.webp；大炮纯 CSS（webp 闲置）；关键动效尊重 reduced-motion | 有 |
| 人工真机试玩 | — | **未勾** |
| 阶段 04 验收勾选 | 等人工试玩 | **未勾** |
| 阶段 05 跨课 | 明确不做 | 不做 |

本地入口：`http://127.0.0.1:5174/app/#/course/l16/about`
