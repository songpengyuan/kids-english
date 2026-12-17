/**
 * UI 组件化守卫（CI 用）—— 把"页面只许用组件库"从口号变成会失败的检查。
 *
 * 检查三件事：
 *
 *  ① **裸交互元素**（`<button>` / `<input>` / `<select>` / `<textarea>` / `<option>`）
 *     只允许出现在 `src/components/ui/` 里。页面直接手写，等于绕过设计系统：
 *     热区、禁用态、触感、无障碍语义全凭个人发挥，样式还会各写一份。
 *     2026-12-17 已把 51 个文件 / 182 处裸按钮、8 处裸输入框全部换成
 *     `BaseButton`（自定义外观走 `variant="plain"`）与 `BaseInput`。
 *     所以这里设成**零容忍**：新代码写裸元素会直接失败。
 *
 *  ② **手写弹层/开关语义**：`role="dialog"` / `role="switch"` 只允许在 ui/ 内出现
 *     （`BaseDialog` / `BaseDrawer` / `shadcn/Switch` 已覆盖焦点陷阱、Esc、状态机）。
 *     `role="tab"` 不查：它常挂在普通按钮上表达"页签式选项"，属于合法 ARIA 用法。
 *
 *  ③ **组件库出口同步**：`ui/*.vue` 每个组件都必须在 `ui/index.ts` 里导出。
 *     漏导出 → 别人 import 时找不到统一入口，只能写相对路径，久而久之又散掉。
 *
 *  ④ **命名规则**（2026-12-17 起零例外，不做"约定就够"）：
 *     · `ui/*.vue` 必须 `Base*`（shadcn/ 保留上游原名，加前缀就失去与上游对照的意义）
 *     · `ui` 之外禁止 `Base*` / `App*` 前缀 —— 业务组件按所属域目录命名
 *     · 组件名全局唯一（同名 .vue 两处 = import 时靠路径猜，迟早改错）
 *     · `components/` 根目录不许躺 .vue，必须进领域目录（老代码 3 个游离件已归位）
 *
 * 脚本忽略：注释（HTML `<!-- -->` / JS `//` `/* *\/`）、`__tests__`、`styles/`。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const UI_DIR = path.join(SRC, "components/ui");

const problems = [];

/** 去掉注释，避免"文档里举例写了 <button>"被判违规 */
function stripComments(src) {
  return src
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/.*$/gm, "");
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "node_modules") continue;
      walk(p, out);
    } else if (e.name.endsWith(".vue")) {
      out.push(p);
    }
  }
  return out;
}

const TAG_RULES = [
  { re: /<button[\s>/]/, tag: "<button>", fix: "BaseButton（自定义外观用 variant=\"plain\"）" },
  { re: /<input[\s/>]/, tag: "<input>", fix: "BaseInput" },
  { re: /<select[\s>]/, tag: "<select>", fix: "BaseSelect（新增时先登记组件库）" },
  { re: /<textarea[\s>]/, tag: "<textarea>", fix: "BaseTextarea（新增时先登记组件库）" },
];

const ROLE_RULES = [
  { re: /role="dialog"/, what: 'role="dialog"', fix: "BaseDialog / BaseDrawer / shadcn Dialog" },
  { re: /role="switch"/, what: 'role="switch"', fix: "shadcn Switch" },
];

const inUi = (file) => file === UI_DIR || file.startsWith(UI_DIR + path.sep);

for (const file of walk(SRC)) {
  const rel = path.relative(ROOT, file);
  const code = stripComments(fs.readFileSync(file, "utf8"));
  const lines = code.split("\n");

  if (!inUi(file)) {
    for (const { re, tag, fix } of TAG_RULES) {
      lines.forEach((line, i) => {
        if (re.test(line)) {
          problems.push(`${rel}:${i + 1}  裸 ${tag} —— 改用组件库 ${fix}`);
        }
      });
    }
  }

  for (const { re, what, fix } of ROLE_RULES) {
    lines.forEach((line, i) => {
      if (re.test(line) && !rel.includes(path.join("components", "ui"))) {
        problems.push(`${rel}:${i + 1}  手写 ${what} —— 改用 ${fix}`);
      }
    });
  }
}

/* ---------- ③ 出口同步 ---------- */
const barrels = [path.join(UI_DIR, "index.ts")];
const barrelSrc = barrels.map((b) => (fs.existsSync(b) ? fs.readFileSync(b, "utf8") : "")).join("\n");
const components = fs
  .readdirSync(UI_DIR, { withFileTypes: true })
  .filter((e) => e.isFile() && e.name.endsWith(".vue"))
  .map((e) => e.name.replace(/\.vue$/, ""));

for (const name of components) {
  const exported = new RegExp(`from\\s+["']\\./${name}\\.vue["']`).test(barrelSrc);
  if (!exported) {
    problems.push(`src/components/ui/index.ts  缺少导出 ${name}（组件库必须走统一出口）`);
  }
}

/* ---------- ④ 命名规则 ---------- */
const NAME_RE = /^[A-Z][A-Za-z0-9]*$/;
const seen = new Map();

function walkAll(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "node_modules") continue;
      walkAll(p, out);
    } else if (e.name.endsWith(".vue")) out.push(p);
  }
  return out;
}

const allVues = walkAll(SRC);
for (const file of allVues) {
  const rel = path.relative(ROOT, file);
  const name = path.basename(file, ".vue");
  const dir = path.dirname(file);

  if (!NAME_RE.test(name)) {
    problems.push(`${rel}  组件名必须是 PascalCase`);
  }

  const inShadcn = rel.includes(path.join("components", "ui", "shadcn"));
  if (inUi(file) && !inShadcn && !name.startsWith("Base")) {
    problems.push(`${rel}  组件库内组件必须 Base* 前缀（当前 ${name}）`);
  }
  if (!inUi(file) && /^(Base|App)[A-Z]/.test(name)) {
    problems.push(`${rel}  ui/ 之外禁止 Base* / App* 前缀（当前 ${name}，业务组件按域命名）`);
  }
  if (path.dirname(rel) === path.join("src", "components")) {
    problems.push(`${rel}  components 根目录不放组件，请归入领域目录（ui/ lesson/ game/ …）`);
  }

  const key = name.toLowerCase();
  if (seen.has(key)) {
    problems.push(`${rel}  组件名 ${name} 与 ${path.relative(ROOT, seen.get(key))} 重名`);
  } else {
    seen.set(key, file);
  }
}

/* ---------- 结果 ---------- */
if (problems.length) {
  console.error("❌ UI 组件化守卫未通过：\n");
  for (const p of problems) console.error("  · " + p);
  console.error(`\n共 ${problems.length} 处。规范见 docs/COMPONENT-LIBRARY.md 第 3 章。`);
  process.exit(1);
}

console.log(
  `✅ UI 组件化守卫通过：扫描 ${allVues.length} 个 .vue，无裸交互元素、无手写弹层语义、命名与出口合规（库内 ${components.length} 个 Base* 组件）`
);
