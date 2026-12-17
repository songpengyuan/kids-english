import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { router } from './router'
import './styles/emoji-font.css'
import './styles/tokens.css'
// Tailwind 接入层：@theme inline 只映射现有 token（见该文件头注释）。
// 放在 base.css 之前：项目精调的 reset / 全局类覆盖 Tailwind preflight。
import './styles/tailwind.css'
import './styles/game-l16-scenes.css'
import './styles/base.css'
import App from './App.vue'
import { initHaptics, hapticsInfo } from './services/haptics'
import { initTheme } from './services/theme'
import { initCalm } from './services/calm'
import { initErrorCapture } from './utils/errors'
import { pendingEvents } from './services/telemetry'
import { ensureDomainProjectors } from './domain'

// 先应用主题再挂载，避免暗色用户刷新时闪白
initTheme()
// 安静模式同理（家长偏好写在 localStorage，首屏就先停掉飘浮动画）
initCalm()

// 页面标题（P2-2）：路由 meta.title 驱动浏览器标签页标题，首页保持品牌名
router.afterEach((to) => {
  const t = to.meta.title;
  document.title = t && t !== "丞丞ABC" ? `${t} · 丞丞ABC` : "丞丞ABC";
});

const app = createApp(App).use(createPinia()).use(router)
// 领域事件投影器（掌握度/今日学情/连击/埋点）在挂载前装配一次
ensureDomainProjectors()
app.mount('#app')

// Safari 没有 Vibration API，挂载后给可点元素叠加透明 switch 以获得原生触感
initHaptics()
// 便于在 Safari 控制台自检：输入 __kidsHaptics()
window.__kidsHaptics = hapticsInfo
// 错误上报：未捕获异常/未处理 Promise 写入本地环形缓冲 + 上报后端（控制台 __kidsErrors() 查看）
initErrorCapture()
// 埋点队列自检（ADR-004）：输入 __kidsTelemetry() 查看待上报事件
window.__kidsTelemetry = pendingEvents
