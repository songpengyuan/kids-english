# ADR-010: Kid-First UI —— 面向 5 岁孩子的导航与首页（P0 / P1）

## Status

Accepted（2026-12-17 落地：P0 儿童 token + 乐乐鸟语音导览、P1 新首页与两键托盘；P2–P4 待做）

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

按 P0–P4 分阶段落地，本轮完成 **P0（地基）+ P1（新首页与导航）**：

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
- 测试网需要同步：`BottomNav` 两键语义、`MascotToucan` dock 规则（首页不再 dock）、
  宝箱页收编后的 `pages.smoke` 断言、`/me` 重定向与 `parentGate` 落点；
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
