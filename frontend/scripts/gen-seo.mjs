#!/usr/bin/env node
/**
 * SEO 产物生成器：从 posts/*.html 里的结构化数据生成
 *   1. public/sitemap.xml      —— 只收口令门禁之前的公开页
 *   2. public/posts/index.html —— 全部笔记归档页（同时修掉 /posts/ 目录 403）
 *
 * 单一数据源是每篇文章 head 里的 BlogPosting JSON-LD 和 <time datetime>，
 * 所以新增文章只需把文章本身的元数据写对，再跑一次本脚本。
 *
 * 用法：
 *   node scripts/gen-seo.mjs           生成
 *   node scripts/gen-seo.mjs --check   只校验产物是否与源码一致（CI 用）
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
const SITE = 'https://zelab.cn'
const CHECK = process.argv.includes('--check')

/** 栏目顺序 = 首页四栏顺序；也是归档页的展示顺序 */
const CATS = [
  { name: '英语启蒙', slug: 'english', note: '儿歌、词图、亲子对话，和踩过的坑' },
  { name: '育儿心得', slug: 'parenting', note: '共读、习惯、吃饭、睡觉的实战' },
  { name: '知识沉淀', slug: 'knowledge', note: '读过的书、想通的事、定下的规矩' },
  { name: '成长记录', slug: 'growth', note: '值得记住的小瞬间' },
]

function parsePost(file) {
  const html = readFileSync(join(PUB, 'posts', file), 'utf-8')
  const ld = html.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/
  )
  if (!ld) throw new Error(`${file}: 缺少 JSON-LD`)
  let data
  try {
    data = JSON.parse(ld[1])
  } catch (e) {
    throw new Error(`${file}: JSON-LD 解析失败 ${e.message}`)
  }
  const post = (data['@graph'] || [data]).find((n) => n['@type'] === 'BlogPosting')
  if (!post) throw new Error(`${file}: JSON-LD 里没有 BlogPosting`)
  const slug = file.replace(/\.html$/, '')
  const tags = (post.keywords || '').split(/[,，]\s*/).filter(Boolean)
  // 优先用 JSON-LD 里的原文（meta 属性里的引号是 &quot; 转义过的）
  const desc = post.description || (html.match(/<meta name="description" content="(.*?)"/) || [])[1]
  return {
    file,
    slug,
    url: `${SITE}/posts/${file}`,
    title: post.headline,
    desc,
    date: post.datePublished,
    modified: post.dateModified || post.datePublished,
    section: post.articleSection,
    tags,
    minutes: Math.max(1, Math.round(html.replace(/<[^>]+>/g, '').length / 500)),
  }
}

const posts = readdirSync(join(PUB, 'posts'))
  .filter((f) => f.endsWith('.html') && f !== 'index.html')
  .map(parsePost)

for (const c of CATS) {
  c.posts = posts.filter((p) => p.section === c.name).sort((a, b) => (a.date < b.date ? 1 : -1))
}
const uncategorized = posts.filter((p) => !CATS.some((c) => c.name === p.section))
if (uncategorized.length) {
  throw new Error(`这些文章的 articleSection 不在栏目表里：${uncategorized.map((p) => p.file).join(', ')}`)
}

/* ---------------- sitemap.xml ---------------- */
const newest = posts.map((p) => (p.modified > (p.date || '') ? p.modified : p.date)).sort().pop()

function xmlEscape(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** 归档列表里的摘要压到一行，完整版留在文章页 */
function brief(s, n = 54) {
  const chars = [...s]
  return chars.length <= n ? s : chars.slice(0, n).join('') + '…'
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE}/</loc>
    <lastmod>${newest}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${SITE}/posts/</loc>
    <lastmod>${newest}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
${posts
  .slice()
  .sort((a, b) => (a.date < b.date ? 1 : -1))
  .map(
    (p) => `  <url>
    <loc>${p.url}</loc>
    <lastmod>${p.modified}</lastmod>
    <priority>0.6</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`

/* ---------------- posts/index.html ---------------- */
const STYLE = `
      :root {
        --ink: #eef1fb; --ink-soft: #aab4d4; --ink-faint: #7b86a8;
        --line: rgba(255, 255, 255, 0.1); --night: #0b1026; --night-2: #121a3d;
        --card: rgba(22, 30, 64, 0.72); --teal: #2dd4bf; --violet: #8b5cf6;
        --shadow-card: 0 10px 30px -10px rgba(0, 0, 0, 0.55);
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
        color: var(--ink); background: var(--night); line-height: 1.8;
        -webkit-font-smoothing: antialiased;
      }
      .bg {
        position: fixed; inset: 0; z-index: -1; pointer-events: none;
        background:
          radial-gradient(ellipse 70% 55% at 85% -10%, rgba(139, 92, 246, 0.22), transparent 70%),
          radial-gradient(ellipse 60% 50% at 8% 0%, rgba(45, 212, 191, 0.16), transparent 70%),
          linear-gradient(180deg, var(--night) 0%, var(--night-2) 52%, var(--night) 100%);
      }
      header {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 14px clamp(20px, 5vw, 48px); border-bottom: 1px solid var(--line);
        background: rgba(11, 16, 38, 0.72); position: sticky; top: 0; z-index: 10;
        -webkit-backdrop-filter: saturate(1.4) blur(12px); backdrop-filter: saturate(1.4) blur(12px);
      }
      .brand { display: flex; align-items: center; gap: 10px; font-size: 17px; color: var(--ink); text-decoration: none; }
      .mark {
        width: 32px; height: 32px; flex: none; display: grid; place-items: center;
        border-radius: 10px; background: linear-gradient(135deg, var(--teal), var(--violet));
      }
      .mark svg { width: 17px; height: 17px; }
      .enter {
        color: var(--ink-soft); font-size: 14px; text-decoration: none;
        border: 1px solid var(--line); border-radius: 12px; padding: 6px 14px;
      }
      .enter:hover { color: var(--teal); border-color: var(--teal); }
      main { max-width: 860px; margin: 0 auto; padding: clamp(36px, 6vw, 64px) clamp(20px, 5vw, 48px) 72px; }
      h1 { font-size: clamp(26px, 5vw, 34px); line-height: 1.3; }
      .lede { color: var(--ink-soft); font-size: 15px; margin-top: 10px; }
      section { margin-top: 40px; }
      h2 { font-size: 18px; color: var(--ink); }
      h2 small { color: var(--ink-faint); font-size: 12px; font-weight: 400; margin-left: 8px; }
      ul { list-style: none; margin-top: 14px; display: grid; gap: 10px; }
      li { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; }
      li a { color: var(--ink); font-size: 16px; text-decoration: none; }
      li a:hover { color: var(--teal); }
      li .sub { color: var(--ink-faint); font-size: 13px; margin-top: 4px; }
      time { color: var(--ink-faint); font-size: 12px; letter-spacing: .5px; }
      footer {
        border-top: 1px solid var(--line); padding: 24px clamp(20px, 5vw, 48px) 32px;
        text-align: center; font-size: 13px; color: var(--ink-faint);
      }
      footer a { color: var(--ink-faint); }
`

const itemList = {
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name: '全部笔记',
  url: `${SITE}/posts/`,
  inLanguage: 'zh-CN',
  isPartOf: { '@type': 'Blog', name: '闲思杂记', '@id': `${SITE}/#blog` },
  hasPart: posts.map((p) => ({
    '@type': 'BlogPosting',
    headline: p.title,
    url: p.url,
    datePublished: p.date,
  })),
}

const body = CATS.map(
  (c) => `      <section id="${c.slug}">
        <h2>${c.name}<small>${c.note}</small></h2>
        <ul>
${c.posts
  .map(
    (p) => `          <li>
            <a href="${p.file}">${xmlEscape(p.title)}</a>
            <div class="sub">${xmlEscape(brief(p.desc))} <time datetime="${p.date}">${p.date.replace(/-/g, '.')}</time></div>
          </li>`
  )
  .join('\n')}
        </ul>
      </section>`
).join('\n')

const archive = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>全部笔记 · 闲思杂记</title>
    <meta name="description" content="闲思杂记全部笔记归档：英语启蒙、育儿心得、知识沉淀、成长记录四个栏目，共 ${posts.length} 篇原创长文。" />
    <link rel="icon" type="image/png" href="/favicon.png" />
    <link rel="canonical" href="${SITE}/posts/" />
    <meta name="robots" content="index,follow,max-image-preview:large" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="闲思杂记" />
    <meta property="og:locale" content="zh_CN" />
    <meta property="og:title" content="全部笔记 · 闲思杂记" />
    <meta property="og:description" content="英语启蒙、育儿心得、知识沉淀、成长记录，共 ${posts.length} 篇原创长文。" />
    <meta property="og:url" content="${SITE}/posts/" />
    <meta property="og:image" content="${SITE}/og/zelab-cover.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">
${JSON.stringify(itemList, null, 2)}
    </script>
    <style>${STYLE}    </style>
  </head>
  <body>
    <div class="bg" aria-hidden="true"></div>
    <header>
      <a class="brand" href="/">
        <span class="mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M9.9 7.2 C13.5 7.2 15.6 10 15.6 13.5 C15.6 17.3 13 20 9.8 20 C6.6 20 4.2 17.3 4.2 13.6 C4.2 10 6.3 7.2 9.9 7.2 Z" fill="#0d1330" /><path d="M5 17.6 L2.6 20 L6.2 18.9 Z" fill="#0d1330" /><path d="M14.4 7.6 C18.4 5.4 23.2 6.2 23.6 9.2 C23.9 11.5 21.8 13.4 17.9 14 L14.1 12.5 Z" fill="#FFB347" /><circle cx="12.4" cy="9.7" r=".8" fill="#FFFFFF" /></svg>
        </span>
        闲思杂记
      </a>
      <a class="enter" href="/">返回首页</a>
    </header>
    <main>
      <h1>全部笔记</h1>
      <p class="lede">四个栏目，共 ${posts.length} 篇原创长文。按栏目归类，新文在上。</p>
${body}
    </main>
    <footer>
      <div>闲思杂记 · zelab.cn · 个人非经营性站点</div>
      <div style="margin-top: 6px;">
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener">豫ICP备2026054893号</a>
      </div>
    </footer>
  </body>
</html>
`

/* ---------------- 写入 / 校验 ---------------- */
const outputs = [
  [join(PUB, 'sitemap.xml'), sitemap],
  [join(PUB, 'posts', 'index.html'), archive],
]

let drifted = 0
for (const [file, content] of outputs) {
  const old = existsSync(file) ? readFileSync(file, 'utf-8') : null
  if (old === content) {
    console.log(`· 未变  ${file.replace(PUB, 'public')}`)
    continue
  }
  if (CHECK) {
    console.error(`✋ 过期  ${file.replace(PUB, 'public')}：请运行 node scripts/gen-seo.mjs 重新生成`)
    drifted++
    continue
  }
  writeFileSync(file, content)
  console.log(`${old === null ? '+' : '✓'} 写入  ${file.replace(PUB, 'public')}`)
}

console.log(`\n共 ${posts.length} 篇文章，${CATS.length} 个栏目，最新更新 ${newest}`)
if (CHECK && drifted) process.exit(1)
