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
// animate.css 必须在 base.css 之后引入：同权重的 .animate__tada / .anim-pop
// 都定义 animation，后引入者生效，点击时 tada 才不会被 pop-in 覆盖
import 'animate.css'
import App from './App.vue'
import { initHaptics, hapticsInfo } from './services/haptics'
import { initTheme } from './services/theme'
import { initErrorCapture } from './utils/errors'
import { pendingEvents } from './services/telemetry'

// 先应用主题再挂载，避免暗色用户刷新时闪白
initTheme()

// 页面标题（P2-2）：路由 meta.title 驱动浏览器标签页标题，首页保持品牌名
router.afterEach((to) => {
  const t = to.meta.title;
  document.title = t && t !== "丞丞ABC" ? `${t} · 丞丞ABC` : "丞丞ABC";
});

createApp(App).use(createPinia()).use(router).mount('#app')

// Safari 没有 Vibration API，挂载后给可点元素叠加透明 switch 以获得原生触感
initHaptics()
// 便于在 Safari 控制台自检：输入 __kidsHaptics()
window.__kidsHaptics = hapticsInfo
// 错误上报：未捕获异常/未处理 Promise 写入本地环形缓冲 + 上报后端（控制台 __kidsErrors() 查看）
initErrorCapture()
// 埋点队列自检（ADR-004）：输入 __kidsTelemetry() 查看待上报事件
window.__kidsTelemetry = pendingEvents
