# 公开页 SEO（2026-12 起）

## 口径

只有**口令门禁之前**的页面允许被搜索引擎收录：

| 路径 | 收录 | 说明 |
| --- | --- | --- |
| `/` | ✅ | 备案落地页 |
| `/posts/` | ✅ | 全部笔记归档 |
| `/posts/*.html` | ✅ | 16 篇长文 |
| `/app/` | ❌ | 家庭内部工具。`robots.txt` + `X-Robots-Tag: noindex` 双重排除 |

改口径 = 改 `deploy/nginx/kids-english.conf`（索引范围与缓存策略的唯一声明处）+ 重新跑 `pnpm seo`。

## 数据流

每篇文章 head 里的 **BlogPosting JSON-LD + `<time datetime>`** 是唯一数据源：

```
posts/*.html  ──parse──▶  scripts/gen-seo.mjs  ──▶  public/sitemap.xml
                                                 └─▶  public/posts/index.html（归档页）
```

所以新增文章只需要把文章自己的元数据写对，再跑一次 `pnpm seo`；漏了标签会被 `scripts/seo-audit.mjs` 拦下。

## 新增一篇长文的清单

1. 复制任一篇 `frontend/public/posts/*.html`，改 `title` / `description` / `h1` / 分类 span / 正文。
2. head 里必须有的（照抄上一篇，改 slug 与日期）：
   - `<link rel="canonical" href="https://zelab.cn/posts/<slug>.html">`
   - `og:*` / `twitter:*`（`og:url` 必须等于 canonical）
   - `<script type="application/ld+json">`：`BlogPosting`（`datePublished` 用真日期）+ `BreadcrumbList`
   - `<time datetime="YYYY-MM-DD">`，必须与 `datePublished` 一致
3. 正文末尾的「相关阅读 + 上下篇 + 全部笔记」链接块（同栏目挑 2–3 篇）。
4. `cd frontend && pnpm seo` —— 重新生成 sitemap 与归档页。
5. `bash scripts/ci-local.sh --frontend`（含 SEO 门禁，CI 上也跑同一条）。

## 门禁

| 命令 | 查什么 |
| --- | --- |
| `pnpm seo:check` | sitemap / 归档页是否落后于文章；标签是否齐全 |
| `pnpm seo` | 生成 + 检查 |

`scripts/seo-audit.mjs` 查的是硬伤：canonical 缺失或指错、JSON-LD 解析失败、`<time>` 与 `datePublished` 打架、h1 不是 1 个、内链不足、sitemap 混进 `/app/`、robots 没有 `Sitemap:` 行、归档页漏收文章。软指标（title 过长、description 过短、正文偏薄）只提醒不拦。

## 服务器侧

`deploy/nginx/kids-english.conf` → `/etc/nginx/sites-available/kids-english.conf`：

```bash
scp deploy/nginx/kids-english.conf hw:/etc/nginx/sites-available/kids-english.conf
ssh hw 'nginx -t && nginx -s reload'
```

关键几条不能回退：

- 根站 `try_files $uri $uri/ =404` —— 以前兜到 `/index.html`，任何不存在的 URL 都返回 200 + 首页（软 404）。
- SPA 回退只在 `/app/` 里。
- `www` → 非 `www` 301；`/index.html` → `/` 301。
- HTML 一律 `max-age=0, s-maxage=3600`：浏览器每次回源校验，CDN 一小时。

## CDN（华为云）

**发布后必须刷新缓存**，否则新内容最长 30 天不生效——CDN 上的 `/posts/*` 走的是控制台规则（TTL 30 天），不跟随源站的 `Cache-Control`。

刷新入口：CDN 控制台 → 缓存刷新 →
- 目录刷新：`https://zelab.cn/posts/`
- URL 刷新：`/`、`/index.html`、`/sitemap.xml`、`/robots.txt`、`/404.html`、`/og/zelab-cover.png`

验证：`curl -sI https://zelab.cn/posts/english-pitfalls.html | grep -i "x-ccdn-cachettl\|age"`，`age` 归零且 `cache-control` 变成 `max-age=0` 即为生效。

长期方案：把该规则改成 `缓存过期时间来源 = 源站`（或 HTML 类 TTL 设 300 秒），发布后就不必每次手动刷新。

## 还没做的（要用户本人操作，各约 5 分钟）

1. **百度搜索资源平台**（ziyuan.baidu.com）：添加站点 `zelab.cn` → 文件验证（把验证文件放到 `frontend/public/`）→ 提交 `https://zelab.cn/sitemap.xml`。个人备案站可选「普通收录 → API 提交」，把 token 给我就能挂进发布脚本自动推送。
2. **Google Search Console**：添加资源 → 域名验证（DNS TXT 或 HTML 文件）→ 提交同一份 sitemap。
3. 收录是慢变量：提交后 2–4 周开始出现，3–6 个月才有稳定长尾流量。技术项做完只是「有资格被收录」，不是「马上有流量」。
