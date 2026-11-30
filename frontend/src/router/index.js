import { createMemoryHistory, createRouter } from 'vue-router'
import { getActiveDataGroupId, setActiveDataGroupId } from '../utils/dataGroups'

const AdminLayout = () => import('../views/admin/AdminLayout.vue')
const DataGroupHome = () => import('../views/workspace/DataGroupHome.vue')
const DashboardView = () => import('../views/workspace/DashboardView.vue')
const EntriesView = () => import('../views/workspace/EntriesView.vue')
const ProjectView = () => import('../views/workspace/ProjectView.vue')
const AdminContentView = () => import('../views/admin/AdminContentView.vue')
const AdminIntroContentView = () => import('../views/admin/AdminIntroContentView.vue')
const VersionHistoryView = () => import('../views/admin/VersionHistoryView.vue')
const CommitDetailView = () => import('../views/admin/CommitDetailView.vue')
const ReadonlyLayout = () => import('../views/readonly/ReadonlyLayout.vue')
const ReadonlyLoginView = () => import('../views/readonly/ReadonlyLoginView.vue')
const ReadonlyContentView = () => import('../views/readonly/ReadonlyContentView.vue')
const ReadonlyIntroContentView = () => import('../views/readonly/ReadonlyIntroContentView.vue')
const VueBareView = () => import('../views/diagnostics/VueBareView.vue')
const VueAdminCssView = () => import('../views/diagnostics/VueAdminCssView.vue')
const VueReadonlyCssView = () => import('../views/diagnostics/VueReadonlyCssView.vue')
const VueEventLogView = () => import('../views/diagnostics/VueEventLogView.vue')

function normalizeRoutePath(path) {
  if (!path || path === '#') return '/'
  return path.startsWith('/') ? path : `/${path}`
}

function routeFromLegacyUrl(pathname, search) {
  const params = new URLSearchParams(search)
  const id = params.get('id')
  const tab = params.get('tab')
  const group = params.get('group')
  const query = new URLSearchParams()

  if (tab) query.set('tab', tab)
  if (group) query.set('group', group)

  const suffix = query.toString()
  const queryString = suffix ? `?${suffix}` : ''

  if (pathname === '/readonly' || pathname === '/readonly/') return '/readonly'
  if (pathname === '/readonly/login.html') return '/readonly/login'
  if (pathname === '/readonly/index.html') return '/readonly'
  if (pathname === '/readonly/section.html') return id ? `/readonly/section/${encodeURIComponent(id)}` : '/readonly'
  if (pathname === '/readonly/content.html') {
    return id ? `/readonly/content/${encodeURIComponent(id)}${queryString}` : '/readonly'
  }
  if (pathname === '/section.html') return id ? `/section/${encodeURIComponent(id)}` : '/'
  if (pathname === '/content.html') return id ? `/content/${encodeURIComponent(id)}${queryString}` : '/'

  return '/'
}

export function getInitialRoute() {
  if (typeof window === 'undefined') return '/'
  const hashPath = window.location.hash.slice(1)

  if (hashPath) return normalizeRoutePath(hashPath)
  return routeFromLegacyUrl(window.location.pathname, window.location.search)
}

function currentHashRoute() {
  if (typeof window === 'undefined') return '/'
  return normalizeRoutePath(window.location.hash.slice(1))
}

function writeHashRoute(fullPath) {
  if (typeof window === 'undefined') return
  const nextHash = `#${normalizeRoutePath(fullPath)}`
  if (window.location.hash === nextHash) return
  window.location.hash = nextHash
}

const routerHistory = createMemoryHistory('#')
routerHistory.replace(getInitialRoute())

const router = createRouter({
  history: routerHistory,
  routes: [
    {
      path: '/index.html',
      redirect: '/'
    },
    {
      path: '/diagnostic/vue-bare',
      name: 'diagnostic-vue-bare',
      component: VueBareView
    },
    {
      path: '/diagnostic/vue-admin-css',
      name: 'diagnostic-vue-admin-css',
      component: VueAdminCssView
    },
    {
      path: '/diagnostic/vue-readonly-css',
      name: 'diagnostic-vue-readonly-css',
      component: VueReadonlyCssView
    },
    {
      path: '/diagnostic/vue-event-log',
      name: 'diagnostic-vue-event-log',
      component: VueEventLogView
    },
    {
      path: '/section.html',
      redirect: (to) => ({ name: 'admin-section', params: { tabId: to.query.id } })
    },
    {
      path: '/content.html',
      redirect: (to) => ({
        name: 'admin-content',
        params: { pageId: to.query.id },
        query: { tab: to.query.tab, group: to.query.group }
      })
    },
    {
      path: '/',
      component: AdminLayout,
      children: [
        {
          path: '',
          name: 'admin-home',
          component: DataGroupHome
        },
        { path: 'dashboard', name: 'admin-dashboard', component: DashboardView },
        { path: 'entries', name: 'admin-entries', component: EntriesView },
        {
          path: 'section/:tabId',
          name: 'admin-section',
          component: ProjectView
        },
        { path: 'intro', name: 'admin-intro', component: AdminIntroContentView },
        { path: 'versions', name: 'admin-versions', component: VersionHistoryView },
        { path: 'versions/:commitId', name: 'admin-commit', component: CommitDetailView },
        { path: 'content/:pageId', name: 'admin-content', component: AdminContentView }
      ]
    },
    {
      path: '/readonly/login',
      name: 'readonly-login',
      component: ReadonlyLoginView
    },
    {
      path: '/readonly/login.html',
      redirect: { name: 'readonly-login' }
    },
    {
      path: '/readonly/index.html',
      redirect: { name: 'readonly-home' }
    },
    {
      path: '/readonly/section.html',
      redirect: (to) => ({ name: 'readonly-section', params: { tabId: to.query.id } })
    },
    {
      path: '/readonly/content.html',
      redirect: (to) => ({
        name: 'readonly-content',
        params: { pageId: to.query.id },
        query: { tab: to.query.tab, group: to.query.group }
      })
    },
    {
      path: '/readonly',
      component: ReadonlyLayout,
      children: [
        { path: '', name: 'readonly-home', component: DataGroupHome },
        { path: 'dashboard', name: 'readonly-dashboard', component: DashboardView },
        { path: 'entries', name: 'readonly-entries', component: EntriesView },
        { path: 'intro', name: 'readonly-intro', component: ReadonlyIntroContentView },
        { path: 'section/:tabId', name: 'readonly-section', component: ProjectView },
        { path: 'content/:pageId', name: 'readonly-content', component: ReadonlyContentView }
      ]
    }
  ]
})

router.afterEach((to) => {
  const titleMap = {
    'admin-home': '知识库',
    'admin-dashboard': '仪表盘 · 知识库',
    'admin-entries': '全部条目 · 知识库',
    'admin-intro': '知识库',
    'admin-section': '知识库',
    'admin-content': '知识库',
    'admin-versions': '版本与提交 · 知识库',
    'admin-commit': '提交详情 · 知识库',
    'readonly-login': 'LIBRARY TERMINAL',
    'readonly-home': '知识库 · 终端',
    'readonly-dashboard': '仪表盘 · 阅读空间',
    'readonly-entries': '全部条目 · 阅读空间',
    'readonly-intro': '知识库 · 终端',
    'readonly-section': '知识库 · 终端',
    'readonly-content': '知识库 · 终端',
    'diagnostic-vue-bare': 'Vue Bare Diagnostic',
    'diagnostic-vue-admin-css': 'Vue Admin CSS Diagnostic',
    'diagnostic-vue-readonly-css': 'Vue Readonly CSS Diagnostic',
    'diagnostic-vue-event-log': 'Vue Event Log Diagnostic'
  }
  document.title = titleMap[to.name] || '知识库'
  document.documentElement.classList.toggle('route-readonly-shell', to.path.startsWith('/readonly'))
})

router.beforeEach((to) => {
  const mode = to.path.startsWith('/readonly') ? 'readonly' : 'admin'
  if (typeof to.query.dataGroup === 'string') setActiveDataGroupId(mode, to.query.dataGroup)
  if (to.path.startsWith('/readonly') && to.name !== 'readonly-login') {
    if (sessionStorage.getItem('readonly_auth') !== '1') {
      return { name: 'readonly-login', query: { redirect: to.fullPath } }
    }
  }
  if (to.name === 'readonly-login' && sessionStorage.getItem('readonly_auth') === '1') {
    return { name: 'readonly-home' }
  }
  if ((String(to.name).startsWith('admin-') || String(to.name).startsWith('readonly-')) &&
      !['admin-home', 'readonly-home', 'readonly-login'].includes(to.name) && !to.query.dataGroup) {
    const dataGroup = getActiveDataGroupId(mode) || 'data'
    return { ...to, query: { ...to.query, dataGroup }, replace: true }
  }
})

export function installHashUrlSync() {
  if (typeof window === 'undefined') return

  let applyingHashChange = false

  router.afterEach((to) => {
    if (applyingHashChange) return
    writeHashRoute(to.fullPath)
  })

  window.addEventListener('hashchange', () => {
    const nextRoute = currentHashRoute()
    if (nextRoute === router.currentRoute.value.fullPath) return

    applyingHashChange = true
    router.replace(nextRoute)
      .catch(() => {})
      .finally(() => {
        applyingHashChange = false
      })
  })
}

export default router
