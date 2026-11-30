import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router, { installHashUrlSync } from './router'
import './styles/admin.css'
import './styles/admin-pages.css'
import './styles/readonly.css'
import './styles/workspace.css'
import './styles/versions.css'

installHashUrlSync()

createApp(App)
  .use(createPinia())
  .use(router)
  .mount('#app')
