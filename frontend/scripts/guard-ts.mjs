/**
 * TypeScript 强类型守卫（CI 用）—— 把"要强类型"落成会失败的检查。
 *
 * 背景：`tsconfig.json` 已是 `strict: true`，2026-12-17 又加开
 * `noImplicitOverride` / `noFallthroughCasesInSwitch` / `noImplicitReturns` /
 * `forceConsistentCasingInFileNames`（开启时全仓零报错）。但 strict 挡不住
 * 显式逃生口——写一个 `any` 或 `@ts-ignore` 照样编译通过、检查全绿。
 * 所以这份守卫专门查"人为绕过类型系统"的写法。
 *
 * 规则（**业务源码零容忍**；`__tests__/` 允许 `as any` 之类的测试替身）：
 *
 *  ① 源码里不允许 `: any` / `as any` / `<any>` / `Record<string, any>`
 *     —— 不知道类型时用 `unknown` + 收窄，或用真实接口。
 *  ② 全仓不允许 `@ts-ignore` / `@ts-nocheck`（屏蔽整段检查）
 *  ③ 全仓不允许无理由的 `@ts-expect-error`（要么修类型，要么写清原因并登记在这里）
 *  ④ `.vue` 不允许 `<script lang="js">`（SFC 必须 ts）
 *  ⑤ `defineProps` / `defineEmits` 必须是**类型参数**形式，
 *     不许对象/数组式运行时声明（那种写法在模板里全是隐式 any）
 *
 * 说明：`as unknown as` 不在禁止之列——浏览器非标 API 垫片（webkitAudioContext、
 * SpeechRecognition）与测试替身必须用它，属于正当断言。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

const problems = [];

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
      if (e.name === "node_modules") continue;
      walk(p, out);
    } else if (/\.(ts|vue)$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

const ANY_RULES = [
  /(?<=[\s(,:<>|&])any(?=[\s),;\]|&>=\[])/, // 宽松兜底，下面用精确正则再确认
];
const ANY_PATTERNS = [
  { re: /:\s*any\b/, what: ": any" },
  { re: /\bas\s+any\b/, what: "as any" },
  { re: /<any>/, what: "<any>" },
  { re: /Record<\s*string\s*,\s*any\s*>/, what: "Record<string, any>" },
  { re: /Array<\s*any\s*>/, what: "Array<any>" },
  { re: /any\[\]/, what: "any[]" },
];

for (const file of walk(SRC)) {
  const rel = path.relative(ROOT, file);
  const isTest = rel.includes(`${path.sep}__tests__${path.sep}`);
  const isDts = file.endsWith(".d.ts");
  const code = stripComments(fs.readFileSync(file, "utf8"));
  const lines = code.split("\n");

  lines.forEach((line, i) => {
    const at = `${rel}:${i + 1}`;

    if (!isTest && !isDts) {
      for (const { re, what } of ANY_PATTERNS) {
        if (re.test(line)) problems.push(`${at}  用了 ${what} —— 改真实类型或 unknown + 收窄`);
      }
    }

    if (/@ts-ignore|@ts-nocheck/.test(line)) {
      problems.push(`${at}  用了 @ts-ignore/@ts-nocheck —— 修类型，别屏蔽检查`);
    }
    if (/@ts-expect-error/.test(line)) {
      problems.push(`${at}  用了 @ts-expect-error —— 修类型；确需保留请先在 docs 里登记`);
    }

    if (/defineProps\s*\(\s*[{[]/.test(line)) {
      problems.push(`${at}  defineProps 用了运行时声明 —— 改为 defineProps<{...}>()`);
    }
    if (/defineEmits\s*\(\s*[[{]/.test(line)) {
      problems.push(`${at}  defineEmits 用了运行时声明 —— 改为 defineEmits<{...}>()`);
    }
  });

  if (file.endsWith(".vue") && /<script[^>]*\blang=["']js["']/.test(code)) {
    problems.push(`${rel}  SFC 用了 <script lang="js"> —— 改 ts`);
  }
}

if (problems.length) {
  console.error("❌ TypeScript 强类型守卫未通过：\n");
  for (const p of problems) console.error("  · " + p);
  console.error(`\n共 ${problems.length} 处。约定见 AGENTS.md「强类型约束」。`);
  process.exit(1);
}

console.log(
  `✅ TypeScript 强类型守卫通过：${walk(SRC).length} 个文件无 any / 无类型屏蔽 / props 全类型声明`
);
