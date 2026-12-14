#!/usr/bin/env python3
"""生成站点分享图 public/og/zelab-cover.png（1200×630）。
不依赖站酷字体（只有 woff2 分片，PIL 读不了），用系统 Hiragino Sans GB。
改文案后重跑：python3 scripts/gen-og-cover.py
"""
import random
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
SANS = '/System/Library/Fonts/Hiragino Sans GB.ttc'
OUT = 'public/og/zelab-cover.png'

img = Image.new('RGB', (W, H), (11, 16, 38))
px = img.load()

# 纵向渐变 #0b1026 → #121a3d → #0b1026
top, mid, bot = (11, 16, 38), (18, 26, 61), (11, 16, 38)
for y in range(H):
    t = y / (H - 1)
    a, b = (top, mid) if t < 0.52 else (mid, bot)
    k = (t / 0.52) if t < 0.52 else ((t - 0.52) / 0.48)
    c = tuple(round(a[i] + (b[i] - a[i]) * k) for i in range(3))
    for x in range(W):
        px[x, y] = c

d = ImageDraw.Draw(img, 'RGBA')

# 两团柔光：左上青、右上紫
def glow(cx, cy, r, color, alpha=46):
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    for i in range(24, 0, -1):
        rr = r * i / 24
        a = int(alpha * (1 - i / 24) ** 2)
        ld.ellipse([cx - rr, cy - rr * 0.8, cx + rr, cy + rr * 0.8], fill=color + (a,))
    img.alpha_composite(layer.convert('RGBA')) if img.mode == 'RGBA' else img.paste(
        Image.alpha_composite(img.convert('RGBA'), layer).convert('RGB'), (0, 0))

glow(1010, -40, 520, (139, 92, 246), 58)
glow(110, -20, 460, (45, 212, 191), 42)

d = ImageDraw.Draw(img, 'RGBA')

# 星点
random.seed(20261114)
for _ in range(120):
    x, y = random.randint(0, W), random.randint(0, H)
    r = random.choice([0.8, 1.0, 1.2, 1.6])
    a = random.randint(40, 130)
    d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, a))

f_title = ImageFont.truetype(SANS, 104)
f_sub = ImageFont.truetype(SANS, 38)
f_tag = ImageFont.truetype(SANS, 26)
f_site = ImageFont.truetype(SANS, 30)

LX = 96
# 角标：渐变圆角方块 + 白点（呼应站点 favicon 的鸟喙剪影）
box = Image.new('RGBA', (88, 88), (0, 0, 0, 0))
bd = ImageDraw.Draw(box)
for i in range(88):
    k = i / 87
    col = tuple(round((45, 212, 191)[j] + ((139, 92, 246)[j] - (45, 212, 191)[j]) * k) for j in range(3))
    bd.line([(i, 0), (i, 88)], fill=col + (255,))
mask = Image.new('L', (88, 88), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, 87, 87], radius=26, fill=255)
box.putalpha(mask)
img.paste(box, (LX, 92), box)
d.ellipse([LX + 34, 122, LX + 46, 134], fill=(255, 255, 255, 240))

d.text((LX, 218), '闲思杂记', font=f_title, fill=(255, 255, 255, 255))
d.text((LX, 356), '英语启蒙 · 育儿心得 · 知识沉淀 · 成长记录', font=f_sub, fill=(170, 180, 212, 255))
d.text((LX, 428), '五岁孩子的英语启蒙实操，和陪他长大的每一天', font=f_tag, fill=(123, 134, 168, 255))

# 底部分隔线 + 域名
d.line([LX, 520, LX + 96, 520], fill=(45, 212, 191, 200), width=3)
d.text((LX, 540), 'zelab.cn', font=f_site, fill=(123, 134, 168, 255))

img.save(OUT, optimize=True)
print(f'{OUT} {img.size} 已生成')
