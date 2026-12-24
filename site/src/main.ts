import { createApp } from 'vue'
import App from './App.vue'
import './styles/main.scss'

createApp(App).mount(document.body)

if (location.hostname === 'art-skull-atlas.app.workbuddy.host') {
  const analytics = document.createElement('script')
  analytics.async = true
  analytics.src = 'https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-analytics@latest/lib/analytics.global.js'
  document.head.appendChild(analytics)
}
