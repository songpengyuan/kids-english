#!/usr/bin/env node
/**
 * 公开页 SEO 门禁：只查「口令门禁之前」的页面（首页 + /posts/ 归档 + 16 篇长文）。
 * /app/ 是家庭内部工具，永远不该出现在索引里 —— 这里反过来校验它被排除干净。
 *
 * 为什么要有这个脚本：
 *   站点是手写 HTML，没有模板兜底。加一篇新文章时漏掉 canonical 或 JSON-LD
 *   不会报错、不会有任何症状，只会在三个月后表现为「这篇怎么搜不到」。
 *   所以把「一篇文章算写完了吗」变成一条可执行的门禁。
 *
 * 用法：node scripts/seo-audit.mjs
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
const SITE = 'https://zelab.cn'

const errors = []
const warns = []
const rows = []
const err = (m) => errors.push(m)
const warn = (m) => warns.push(m)

const read = (p) => readFileSync(p, 'utf-8')

/** 取 head 里所有 <meta name|property> 与 canonical */
function headMeta(html) {
  const meta = {}
  for (const m of html.matchAll(/<meta\s+(?:name|property)="([^"]+)"\s+content="([^"]*)"/g)) {
    meta[m[1]] = m[2]
  }
  const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1]
  return { meta, canonical }
}

function jsonLd(html, where) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  if (!blocks.length) return err(`${where}: 没有 JSON-LD`)
  const out = []
  for (const b of blocks) {
    try {
      out.push(JSON.parse(b[1]))
    } catch (e) {
      err(`${where}: JSON-LD 不是合法 JSON —— ${e.message}`)
    }
  }
  return out
}

const h1s = (html) => html.match(/<h1[ >]/g) || []
const charLen = (s = '') => [...s].length

/* ---------------- 首页 ---------------- */
{
  const file = 'index.html'
  const html = read(join(PUB, file))
  const { meta, canonical } = headMeta(html)
  if (canonical !== `${SITE}/`) err(`${file}: canonical 应为 ${SITE}/，实际 ${canonical}`)
  if (!meta['og:image']?.startsWith('https://')) err(`${file}: 缺 og:image 或不是绝对地址`)
  if (!meta['og:title']) err(`${file}: 缺 og:title`)
  if (!meta['og:description']) err(`${file}: 缺 og:description`)
  if (meta.robots && /noindex/.test(meta.robots)) err(`${file}: 首页不该 noindex`)
  if (h1s(html).length !== 1) err(`${file}: h1 应恰好 1 个，实际 ${h1s(html).length}`)
  const lds = jsonLd(html, file) || []
  const graph = lds.flatMap((d) => d['@graph'] || [d])
  for (const t of ['WebSite', 'Organization']) {
    if (!graph.some((n) => n['@type'] === t)) err(`${file}: JSON-LD 缺 ${t}`)
  }
  rows.push({ page: '/', title: meta['og:title'] || '', h1: h1s(html).length, ld: lds.length })
}

/* ---------------- 文章 ---------------- */
const postFiles = readdirSync(join(PUB, 'posts')).filter((f) => f.endsWith('.html') && f !== 'index.html')
const posts = []

for (const file of postFiles) {
  const where = `posts/${file}`
  const html = read(join(PUB, 'posts', file))
  const { meta, canonical } = headMeta(html)
  const expected = `${SITE}/posts/${file}`

  if (canonical !== expected) err(`${where}: canonical 应为 ${expected}，实际 ${canonical}`)
  if (meta['og:url'] !== expected) err(`${where}: og:url 与 canonical 不一致`)
  if (!meta['og:image']?.startsWith('https://')) err(`${where}: 缺 og:image`)
  if (meta['og:type'] !== 'article') err(`${where}: og:type 应为 article`)
  if (!meta['twitter:card']) err(`${where}: 缺 twitter:card`)
  if (h1s(html).length !== 1) err(`${where}: h1 应恰好 1 个，实际 ${h1s(html).length}`)

  const ldBlocks = jsonLd(html, where) || []
  const graph = ldBlocks.flatMap((d) => d['@graph'] || [d])
  const post = graph.find((n) => n['@type'] === 'BlogPosting')
  if (!post) err(`${where}: JSON-LD 缺 BlogPosting`)
  else {
    for (const k of ['headline', 'datePublished', 'author', 'articleSection']) {
      if (!post[k]) err(`${where}: BlogPosting 缺 ${k}`)
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(post.datePublished || '')) {
      err(`${where}: datePublished 不是 YYYY-MM-DD`)
    }
    const time = (html.match(/<time datetime="([^"]+)"/) || [])[1]
    if (time !== post.datePublished) err(`${where}: <time datetime> 与 datePublished 不一致`)
    if (!graph.some((n) => n['@type'] === 'BreadcrumbList')) err(`${where}: 缺 BreadcrumbList`)
    posts.push({ file, url: canonical, title: post.headline, date: post.datePublished, desc: post.description })
  }

  // 搜索结果的可见段落长度（超出会被截断，不是错误，但要提出来）
  if (charLen(meta['og:title']) > 34) warn(`${where}: title ${charLen(meta['og:title'])} 字，超过 34 字会被截断`)
  if (charLen(meta.description) < 40) warn(`${where}: description 只有 ${charLen(meta.description)} 字，偏短`)
  if (charLen(meta.description) > 120) warn(`${where}: description ${charLen(meta.description)} 字，超过 120 字会被截断`)
  const words = charLen(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ''))
  if (words < 700) warn(`${where}: 正文约 ${words} 字，偏薄`)

  // 内链：至少 3 条站内链接（相关阅读 + 上下篇）
  const internal = (html.match(/href="(?!https?:|\/\/|#|mailto:)[^"]+"/g) || []).length
  if (internal < 5) err(`${where}: 站内链接只有 ${internal} 条，内链不足`)

  rows.push({ page: `/posts/${file}`, title: post?.headline || '', chars: words, date: post?.datePublished })
}

/* ---------------- 归档页 ---------------- */
{
  const p = join(PUB, 'posts', 'index.html')
  if (!existsSync(p)) err('posts/index.html: 缺失（/posts/ 会 403）')
  else {
    const html = read(p)
    const { canonical } = headMeta(html)
    if (canonical !== `${SITE}/posts/`) err(`posts/index.html: canonical 应为 ${SITE}/posts/`)
    if (h1s(html).length !== 1) err(`posts/index.html: h1 应恰好 1 个`)
    for (const f of postFiles) {
      if (!html.includes(`href="${f}"`)) err(`posts/index.html: 没有收录 ${f}`)
    }
  }
}

/* ---------------- sitemap.xml ---------------- */
{
  const p = join(PUB, 'sitemap.xml')
  if (!existsSync(p)) err('sitemap.xml: 缺失')
  else {
    const xml = read(p)
    if (!/^\s*<\?xml/.test(xml)) err('sitemap.xml: 不是 XML 文档')
    if (!xml.includes('http://www.sitemaps.org/schemas/sitemap/0.9')) err('sitemap.xml: urlset 命名空间不对')
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    if (new Set(locs).size !== locs.length) err('sitemap.xml: 有重复 URL')
    const paths = locs.map((u) => {
      try {
        return new URL(u).pathname
      } catch {
        err(`sitemap.xml: 不是绝对 URL —— ${u}`)
        return ''
      }
    })
    if (paths.some((p) => p.startsWith('/app/'))) {
      err('sitemap.xml: 混进了 /app/ —— 口令门禁之后的页面不该被收录')
    }
    if (!locs.includes(`${SITE}/`)) err('sitemap.xml: 缺首页')
    if (!locs.includes(`${SITE}/posts/`)) err('sitemap.xml: 缺归档页')
    for (const post of posts) {
      if (!locs.includes(post.url)) err(`sitemap.xml: 缺 ${post.url}`)
    }
  }
}

/* ---------------- robots.txt ---------------- */
{
  const p = join(PUB, 'robots.txt')
  const txt = existsSync(p) ? read(p) : ''
  if (!txt) err('robots.txt: 缺失')
  else {
    if (!/^Sitemap:\s*https:\/\/zelab\.cn\/sitemap\.xml$/m.test(txt)) err('robots.txt: 缺 Sitemap 行')
    if (!/^Disallow:\s*\/app\/\s*$/m.test(txt)) err('robots.txt: 没有排除 /app/')
    if (/^Disallow:\s*\/\s*$/m.test(txt)) err('robots.txt: 有 Disallow: / —— 整站会被拒收')
  }
}

/* ---------------- 输出 ---------------- */
console.log(`\n公开页共 ${rows.length} 个（首页 1 + 文章 ${postFiles.length} + 归档 1）\n`)
for (const r of rows) {
  console.log(
    `  ${r.page.padEnd(38)} ${String(r.chars ?? r.h1 ?? '').padStart(5)}  ${r.date ? r.date + '  ' : ''}${r.title}`
  )
}
if (warns.length) {
  console.log(`\n⚠️  ${warns.length} 条提醒：`)
  for (const w of warns) console.log(`   · ${w}`)
}
if (errors.length) {
  console.log(`\n❌ ${errors.length} 个问题：`)
  for (const e of errors) console.log(`   · ${e}`)
  process.exit(1)
}
console.log('\n✅ 公开页 SEO 结构完整（canonical / OG / JSON-LD / time / 内链 / sitemap / robots）')
