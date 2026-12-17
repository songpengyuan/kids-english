/**
 * 应用路由（vue-router，hash 模式）。
 *
 * - 用 createWebHashHistory：项目部署在 GitHub Pages 静态托管，
 *   history 模式深链刷新会 404，hash 模式（/#/course/l4/learn）刷新不掉链。
 *
 * - **路由分层（子路由承载）**：三个主入口（学习 / 游戏 / 我的）为顶层父路由，
 *   各自的子页面作为**子路由**挂在父级下，不在根路径平铺新 path：
 *
 *   #/course（学习域；历史旧路径 #/learn 已不再兼容，见文件底部说明）
 *     ├─ /course                         课程主页（父容器空 path 子路由，顶层渲染）
 *     ├─ /course/:id                     课时本位：课程详情（地图 + 卡片目录，?view= 切换）
 *     │   ├─ /course/:id/learn|hear|...  题型子路由（二级，仅声明 name/meta）
 *     │   └─ /course/:id/game/quest      本课闯关玩法（课时是主资源，玩法嵌在课程下）
 *     └─ /course/review                  错词复习（跨课学习闭环：学 → 错 → 复习）
 *   #/game（游戏域）
 *     └─ /game                          多课总地图（入口已收起）
 *
 *   旧地址一律**不留兼容重定向**（家用 PWA 无外部书签负担，留着只是死代码）：
 *   /game/quest/:id、/game/lesson/:id、/course/:id/detail、/course/:id/game|menu
 *   都落入未知路径，由 beforeEach 统一送回课程主页。
 *   #/me（宝箱域，2026-12-17 Kid-First P1 起「我的」tab 取消）
 *     ├─ /me                           重定向到宝箱 /me/treasure（旧书签 / 家长门旧跳转不 404）
 *     ├─ /me/calendar                   学习日历（**已合并原连击日历**，/me/streak 重定向至此）
 *     ├─ /me/treasure                   宝藏罐（图鉴 + 贴纸商店）
 *     │   └─ /me/treasure/hero/:id      英雄图鉴详情
 *     ├─ /me/report                     家长学情报告（只读免门禁，2026-11-07）
 *     └─ /me/parent                     家长中心（requiresParent）
 *
 *   父路由**不带组件**（纯路径容器）：所有页面组件都渲染在 App 顶层 router-view，
 *   行为与平铺一致、各页自带 HeaderBar 全屏，仅 URL 语义分层；
 *   KeepAlive 缓存两个页面壳（LearnView / GameView；本课地图在 CourseDetailView 里，不缓存）。
 *
 * - 加载策略（配合 sw 预缓存清单，见 vite.config.js kids-pwa 插件）：
 *   · 学习主链路（学习主页/课程/玩法）**同步加载**——离线首开最稳，装完即有；
 *   · 低频页（我的/日历/宝藏/报告/家长/复习/英雄详情）**路由懒加载**——
 *     在线首屏更小；离线也不降级：懒加载 chunk 会进入 sw 预缓存清单，
 *     首次安装即全部就位。
 *
 * - 2026-10-17：删除 /me/cards（我的卡片）。奖励体系已统一到宝藏罐，
 *   卡片收集册是并行的第二套货币，页面与 store 一并下线，不留死链。
 *
 * - 未知路径兜底：统一由 beforeEach 送回课程主页（见文件底部）。
 */
import { createRouter, createWebHashHistory, type RouteRecordRaw } from "vue-router";
import LearnView from "../views/learn/LearnView.vue";
import GameView from "../views/game/GameView.vue";
import LessonView from "../views/learn/LessonView.vue";
import { useAuthStore } from "../stores/auth";
import { useGateStore } from "../stores/gate";
import { parentGateDecision } from "./parentGuard";
import { appGateDecision } from "./gateGuard";
import GateView from "../views/GateView.vue";

/** 应用路由表。导出给页面冒烟测试复用——曾经冒烟自己手抄一份路由表，
 *  /learn → /course 重构后还在测旧路径、memory/order 两条漏登记（漂移不可见）。
 *  冒烟用 `routes: appRoutes` 建全新 memory router（不挂守卫：守卫有专属测试）。 */
export const appRoutes: RouteRecordRaw[] = [
    // #/ → 课程主页
    { path: "/", redirect: "/course" },

    // 应用入口口令页（备案域名门禁）：未解锁时所有路由被守卫拦到这里
    { path: "/gate", name: "gate", component: GateView, meta: { title: "家长口令" } },

    // 法律文档页（公开可访问，门禁豁免——注册时勾选的协议必须能被任何人打开）
    { path: "/terms", name: "terms", component: () => import("../views/TermsView.vue"), meta: { title: "用户协议" } },
    { path: "/privacy", name: "privacy", component: () => import("../views/TermsView.vue"), meta: { title: "隐私政策" } },
    { path: "/children-privacy", name: "children-privacy", component: () => import("../views/TermsView.vue"), meta: { title: "儿童信息处理规则" } },

    // ---------- 课程域 ----------
    {
      path: "/course",
      children: [
        // 空子路径承载课程主页（父容器无组件 → 顶层渲染，KeepAlive 可缓存）
        { path: "", name: "learn", component: LearnView, meta: { title: "丞丞ABC" } },
        {
          path: ":id",
          // 课程详情页 = 课时本位（游戏地图 + 卡片目录共用 header，右上角切换；
          // ?view=game|menu 决定默认视图）
          name: "course-detail",
          component: () => import("../views/course/CourseDetailView.vue"),
          meta: { title: "课程", sky: true },
        },
        // 课时首页（课程卡片落地页：介绍 + 进度 + 需加强的词 + “开始学习”）
        // 注意与 /course/:id 的分工：这里读内容，那里玩关卡
        {
          path: ":id/about",
          name: "course-about",
          component: () => import("../views/course/CourseAboutView.vue"),
          meta: { title: "课程详情" },
        },
        // 玩法页（独立路由，用 LessonView）
        { path: "/course/:id/learn", name: "lesson-learn", component: LessonView, meta: { title: "学单词", stage: "learn" } },
        { path: "/course/:id/hear", name: "lesson-quiz", component: LessonView, meta: { title: "听音选图", stage: "quiz" } },
        { path: "/course/:id/memory", name: "lesson-memory", component: LessonView, meta: { title: "翻牌记忆", stage: "memory" } },
        { path: "/course/:id/match", name: "lesson-match", component: LessonView, meta: { title: "连一连", stage: "match" } },
        { path: "/course/:id/speak", name: "lesson-speak", component: LessonView, meta: { title: "跟读", stage: "speak" } },
        { path: "/course/:id/order", name: "lesson-order", component: LessonView, meta: { title: "拼句子", stage: "order" } },
        { path: "/course/:id/song", name: "lesson-song", component: LessonView, meta: { title: "唱童谣", stage: "song" } },
        { path: "/course/:id/talk", name: "lesson-talk", component: LessonView, meta: { title: "亲子对话", stage: "talk" } },
        { path: "/course/:id/spinner", name: "lesson-spinner", component: LessonView, meta: { title: "转盘", stage: "spinner" } },
        // 游戏关（2026-12-09）：新动作玩法，独立子路径，直接可进（不用先过前面几关）
        { path: "/course/:id/pop", name: "lesson-pop", component: LessonView, meta: { title: "戳泡泡", stage: "pop" } },
        { path: "/course/:id/puzzle", name: "lesson-puzzle", component: LessonView, meta: { title: "拼一拼", stage: "puzzle" } },
        // 试点游戏关（首例 l16）：由课时数据 games[] 勾选后才出现在序列里，
        // 路由本身常驻——直接敲地址进得去（与 pop/puzzle 同口径），只是菜单/地图不列没勾的课。
        { path: "/course/:id/cannon", name: "lesson-cannon", component: LessonView, meta: { title: "单词炮", stage: "cannon" } },
        { path: "/course/:id/whack", name: "lesson-whack", component: LessonView, meta: { title: "打地鼠", stage: "whack" } },
        { path: "/course/:id/catch", name: "lesson-catch", component: LessonView, meta: { title: "接果子", stage: "catch" } },
        { path: "/course/:id/spot", name: "lesson-spot", component: LessonView, meta: { title: "找一找", stage: "spot" } },
        // 本课闯关玩法（地图点关卡直达）：URL 归属课程域——课时是主资源，
        // 玩法是课时内的行为（2026-10-25 从 /game/quest/:id 迁入，旧地址不留兼容）
        {
          path: ":id/game/quest",
          name: "quest",
          component: () => import("../views/game/QuestView.vue"),
          meta: { title: "闯关" },
        },
        { path: "review", name: "review", component: () => import("../views/learn/ReviewView.vue"), meta: { title: "错词复习" } },
      ],
    },

    // ---------- 游戏域 ----------
    {
      path: "/game",
      children: [
        // 多课总地图（入口已收起，路由保留；天空场景由 meta.sky 决定）
        { path: "", name: "game", component: GameView, meta: { title: "游戏闯关", sky: true } },
      ],
    },

    // ---------- 磨耳朵域 ----------
    {
      path: "/listen",
      children: [
        // 磨耳朵只有一个页面：童谣列表点了就地展开歌词（ListenView 内联），
        // 不再有独立的歌曲详情页（原 /listen/song/:id 全站无入口，是死页，已删）。
        { path: "", name: "listen", component: () => import("../views/listen/ListenView.vue"), meta: { title: "磨耳朵" } },
      ],
    },

    // ---------- 宝箱域（原「我的」域） ----------
    {
      path: "/me",
      children: [
        // Kid-First P1：底部「我的」tab 取消，原小家页收编进宝箱；/me 一律重定向到宝箱。
        // 宝箱页（TreasureView）同时承载贴纸册/图鉴/日历入口与家长设置（含乐乐鸟导览静音）。
        { path: "", redirect: "/me/treasure" },
        // 连击日历已并入学习日历（两个页面都是同一个月网格，重复维护）。
        // 旧书签 /me/streak 与顶栏火焰徽章重定向到合并后的唯一日历。
        { path: "streak", redirect: "/me/calendar" },
        { path: "calendar", name: "calendar", component: () => import("../views/me/CalendarView.vue"), meta: { title: "学习日历" } },
        {
          path: "treasure",
          children: [
            // 空子路径承载宝藏罐（与学习/游戏域一致：父容器无组件，顶层渲染）
            { path: "", name: "treasure", component: () => import("../views/me/TreasureView.vue"), meta: { title: "宝箱" } },
            { path: "hero/:id", name: "hero-detail", component: () => import("../views/me/HeroDetailView.vue"), meta: { title: "英雄图鉴" } },
          ],
        },
        // 收藏册（2026-11-15 收集生长 v1）：课贴纸墙 + 英雄收集度，孩子自己的"宝贝墙"
        { path: "collection", name: "collection", component: () => import("../views/me/CollectionView.vue"), meta: { title: "我的收藏册" } },
        // 学习报告只读不设门（2026-11-07：家长"瞄一眼"零摩擦；算术门保护的是
        // 有操作按钮的家长中心）。入口：我的页速览条 / 家长中心。
        { path: "report", name: "report", component: () => import("../views/me/ReportView.vue"), meta: { title: "家长报告" } },
        { path: "parent", name: "parent", component: () => import("../views/me/ParentView.vue"), meta: { title: "家长中心", requiresParent: true } },
      ],
    },

    // 设计试验页（本地对比用，不进底栏）
    {
      path: "/lab/skeuo",
      name: "lab-skeuo",
      component: () => import("../views/lab/SkeuoLabView.vue"),
      meta: { title: "拟物对比" },
    },
    // 动效实验室（开发用）：统一动效契约（motion-v）+ 2D 物理（matter-js）活样例
    {
      path: "/lab/motion",
      name: "lab-motion",
      component: () => import("../views/lab/MotionLabView.vue"),
      meta: { title: "动效实验室" },
    },

    // 未知路径兜底：只匹配不 redirect，交由守卫统一送回课程主页
    { path: "/:pathMatch(.*)*", name: "not-found", component: { render: () => null } },
];

export const router = createRouter({
  history: createWebHashHistory(),
  routes: appRoutes,
});

// 守卫只做两件事：未知路径兜底 + 两级门禁。
// （历史版本的旧平铺路径迁移已在 /learn → /course 重构时移除，不再兼容旧书签）
router.beforeEach((to) => {
  // 未知路径 → 课程主页
  if (to.name === "not-found") return { path: "/course", replace: true };
  // 家长门禁：requiresParent 路由未解锁 → 回首页 /course?parentGate=1（PracticeView 弹算术题）
  // 2026-12-17 Kid-First P1：/me 已重定向到宝箱，家长门改由首页「家长」小门承接
  const gate = parentGateDecision(to, useAuthStore().parentUnlocked);
  if (gate !== true) return gate;
  // 应用入口门禁：备案域名下进入学习应用需家长口令（未解锁一律回 #/gate 口令页）
  const appGate = appGateDecision(to, useGateStore().isUnlocked);
  if (appGate !== true) return appGate;
  return true;
});
