# 05 · L16 样板课生图待办

[返回总览](00-overview.md)

给其他生图模型用。代码已预留路径：文件放对位置后页面自动叠上；文件不存在时仍用现在的渐变/旧图，不会白屏。

**原则（2026-12-14）**：氛围优先 CSS + 小图/SVG + CSS 动画，整屏大图不是默认交付。见 [02 · 氛围怎么做](02-experience.md#2-氛围怎么做维护与多端优先)。下表 A1/A3/A4/A5 是试点叠层，可随时拿掉而不影响可玩；后续新课优先只做小道具图，不默认开整屏场景单。

**不要在画面里写英文或中文。** 单词、提示、按钮都由界面叠上去。不要真人脸、不要品牌 logo、不要可点击的假按钮。

风格：5 岁、圆润、明亮、主体清楚。L16 主题是「动物奇趣运动会」。纸艺只用于替换现有纸艺素材；新场景用软萌玩具风，不必全课同一材质。

验收：若仍用整屏图，横屏 16:9 与竖屏 9:16 裁切后中央仍能放下 4 个大目标；边缘可被裁掉。小图/SVG 则要求透明底、主体居中、可任意缩放。

## 清单

| 序号 | 放到 | 尺寸 | 用途 | 状态 |
|---|---|---|---|---|
| A1 | `frontend/public/games/cannon/sky.webp` | 1600×900 webp | 单词炮天空底 | 已生成 · **界面已改 CSS 天空，文件可闲置** |
| A2 | `frontend/public/games/cannon/cannon.webp` | 小图透明底 | 玩具泡泡炮 | 已生成 · **界面改纯 CSS 炮，文件可闲置** |
| A3 | `frontend/public/games/spinner/fair.webp` | 1600×900 webp | 转盘嘉年华底 | 已生成 · **界面已改 CSS 嘉年华，文件可闲置** |
| A4 | `frontend/public/games/whack/field.webp` | 1600×900 webp | 运动会草地 | 已生成 · **界面已改 CSS 草地，文件可闲置** |
| A5 | `frontend/public/games/l16/finale.webp` | 1600×900 webp | 冒险完成入场 | 已生成 · **结算已改 CSS 暖光，文件可闲置** |

## 可复制提示词

### A1 单词炮天空

```
A bright children's game background, soft 3D toy style, wide sky over a gentle green hill, fluffy white clouds, distant colorful pennant flags of an animal sports day, morning light, no people, no animals in the center, no text, no letters, no buttons, empty center and lower-middle for floating balloons and a cannon, 16:9, high resolution
```

### A2 玩具泡泡炮（透明底）

```
A cute round toy bubble cannon for a 5-year-old, orange barrel, yellow body, two dark wheels, facing slightly upward, soft 3D clay look, isolated on transparent background, no text, no sparkles covering the barrel, front view, centered
```

### A3 转盘嘉年华

```
A warm carnival backdrop for a children's word wheel game, soft toy style, bunting flags, wooden stage floor, pastel tents far in the background, empty round space in the center for a spinning wheel, no text, no people, no wheel, 16:9
```

### A4 运动会草地

```
A playful sports-day lawn seen from slightly above, soft rounded grass mounds with nine empty holes for animals to pop up, paper-cut or soft toy grass, clover, no animals, no text, bright daylight, 16:9, holes clearly separated
```

### A5 冒险完成

```
A cheerful animal sports-day finale scene, empty grass stage with colorful flags and a small podium, soft toy style, no specific copyrighted characters, no text, space in the center for animal stickers to be overlaid later, 16:9
```

生成后把文件按上表路径放入仓库，不必改组件。若要替换打地鼠现用底图，再把 `WhackView` 的 `turf.webp` 引用改成 `field.webp`（现用 `frontend/public/games/whack/turf.webp`）。
