import { createRouter, createWebHistory, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
// import BattleView from '../pages/battlePage.vue'
const BattleView = () => import('../pages/battlePage.vue')
// import LocalBattlePage from '../pages/localBattlePage.vue'
const LocalBattlePage = () => import('../pages/localBattlePage.vue')

// 路由守卫
import { battleGuard } from './guards'
const TeamBuilder = () => import('@/pages/teamBuilder.vue')
import { isDesktop, isStaticMode } from '@/utils/env'
import { captureOAuthCallbackAtBoot } from '@/services/serverSession'
import { isManagementWindow } from '@/bootstrap/deployment'

// 战报相关组件
const LocalBattleReports = () => import('@/components/battleReport/LocalBattleReports.vue')
// Select the loader, not an import inside a shared loader. The production
// bundler can merge conditional imports and retain only the fallback CSS deps.
const desktopRoutes = import.meta.env.VITE_BROWSER_ONLY !== '1' && isDesktop
const LocalContentOnlyPage = () => import('@/features/content/LocalContentOnlyPage.vue')
const routes: RouteRecordRaw[] = [
  {
    path: '/profile',
    name: 'Profile',
    component: () => import('@/pages/profilePage.vue'),
    meta: { title: '个人资料' },
  },
  {
    path: '/servers',
    name: 'Servers',
    component: () => import('@/features/servers/ServersPage.vue'),
    meta: { title: '服务器' },
  },
  {
    path: '/management',
    name: 'Management',
    component: () => import('@/features/management/ManagementPage.vue'),
    meta: { title: '服务器管理' },
  },
  {
    path: '/creation/preview',
    name: 'AuthorPreview',
    component: () => import('@/features/authoring/AuthorPreviewPage.vue'),
    meta: { title: '调试试玩' },
  },
  {
    path: '/creation',
    name: 'Creation',
    component: desktopRoutes
      ? () => import('@/features/content/CreationPage.vue')
      : () => import('@/features/content/CreationStart.vue'),
    meta: { title: '创作' },
  },
  {
    path: '/workshop',
    name: 'Workshop',
    component: () => import('@/features/workshop/WorkshopPage.vue'),
    meta: { title: '创意工坊' },
  },
  {
    path: '/environments',
    name: 'Environments',
    beforeEnter: to => {
      if (to.query.panel === 'packages' && (!to.query.target || to.query.target === 'local'))
        return { path: '/packages', replace: true }
    },
    component: () => import('@/features/content/EnvironmentManagerPage.vue'),
    meta: { title: '环境' },
  },
  {
    path: '/packages',
    name: isDesktop ? 'LocalPackages' : 'BrowserPackages',
    component: () => import('@/features/content/EnvironmentManagerPage.vue'),
    props: { packageLibrary: true },
    meta: { title: isDesktop ? '本地包库' : '浏览器包库' },
  },
  {
    path: '/environments/source/:projectId',
    name: 'EnvironmentSource',
    component: desktopRoutes ? () => import('@/features/authoring/AuthorWorkspacePage.vue') : LocalContentOnlyPage,
    meta: { title: '环境编辑与发布' },
  },
  {
    path: '/settings/local-service',
    name: 'LocalContentService',
    component: desktopRoutes ? () => import('@/features/content/LocalServicePage.vue') : LocalContentOnlyPage,
    meta: { title: '高级本机工具' },
  },
  {
    path: '/creation/development',
    name: 'DevelopmentWorkspace',
    component: desktopRoutes
      ? () => import('@/features/development/DevelopmentWorkspacePage.vue')
      : LocalContentOnlyPage,
    meta: { title: '开发服务工作区' },
  },
  {
    path: '/creation/edit/:projectId?',
    name: 'AuthorWorkspace',
    component: desktopRoutes ? () => import('@/features/authoring/AuthorWorkspacePage.vue') : LocalContentOnlyPage,
    meta: { title: '编辑内容包' },
  },
  {
    path: '/battle',
    name: 'Battle',
    component: BattleView,
    props: route => ({
      enableDeveloperMode: route.query.dev === 'true',
      privateRoom: route.query.privateRoom === 'true',
      roomCode: route.query.roomCode as string,
      spectatorMode: route.query.spectate === 'true',
    }),
    meta: {
      title: '对战界面',
      requiresBattle: true, // 需要有效对战会话
    },
  },
  {
    path: '/team-builder',
    name: 'TeamBuilder',
    component: TeamBuilder,
    meta: {
      title: '队伍编辑器',
      viewKey: 'team-library',
    },
  },
  {
    path: '/storage',
    name: 'StorageManager',
    component: TeamBuilder,
    meta: {
      title: '精灵仓库',
      viewKey: 'team-library',
    },
  },
  {
    path: '/expedition',
    name: 'Expedition',
    component: () => import('@/features/expedition/ExpeditionPage.vue'),
    meta: { title: '阿卡迪亚远征' },
  },
  {
    path: '/local-battle',
    name: 'LocalBattle',
    component: LocalBattlePage,
    meta: {
      title: '本地对战测试',
    },
  },

  {
    path: '/dex',
    component: () => import('@/components/dex/DexScope.vue'),
    meta: { viewKey: 'Dex' },
    children: [
      {
        path: '',
        name: 'Dex',
        component: () => import('@/pages/DexPage.vue'),
        meta: { title: '图鉴' },
      },
      {
        path: 'species/:id',
        name: 'SpeciesDetail',
        component: () => import('@/components/dex/SpeciesDetail.vue'),
        meta: { title: '精灵详情' },
      },
      {
        path: 'skill/:id',
        name: 'SkillDetail',
        component: () => import('@/components/dex/SkillDetail.vue'),
        meta: { title: '技能详情' },
      },
      {
        path: 'mark/:id',
        name: 'MarkDetail',
        component: () => import('@/components/dex/MarkDetail.vue'),
        meta: { title: '印记详情' },
      },
      {
        path: 'type-chart',
        name: 'TypeChart',
        component: () => import('@/components/dex/TypeChart.vue'),
        meta: { title: '属性克制表' },
      },
    ],
  },

  // 本地战报相关路由
  {
    path: '/local-battle-reports',
    name: 'LocalBattleReports',
    component: LocalBattleReports,
    meta: {
      title: '本地战报管理',
    },
  },
  {
    path: '/local-battle-reports/:id/play',
    name: 'LocalBattleReportPlay',
    component: BattleView,
    props: route => ({
      replayMode: true,
      localReportId: route.params.id,
    }),
    meta: {
      title: '本地战报回放',
    },
  },

  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
]

// Keep the build flag next to the imports so static builds drop the entire online branch.
if (import.meta.env.VITE_STATIC_MODE === '1') {
  routes.unshift({ path: '/', redirect: '/local-battle' })
} else {
  routes.push(
    {
      path: '/',
      alias: '/lobby',
      name: 'Lobby',
      beforeEnter: route => {
        if (route.query.entry === 'management') return { path: '/management', query: { target: 'server' } }
        return true
      },
      component: () => import('../pages/lobbyPage.vue'),
      meta: {
        title: '对战大厅',
        requiresServer: true,
      },
    },
    {
      path: '/matchmaking',
      redirect: { name: 'Lobby' },
    },
    {
      path: '/room/:roomCode',
      name: 'PrivateRoom',
      component: () => import('@/pages/PrivateRoomPage.vue'),
      props: true,
      meta: {
        title: '私人房间',
        requiresServer: true,
        requiresAuth: false, // 私人房间不需要强制认证
      },
    },
    {
      path: '/account',
      name: 'Account',
      component: () => import('@/pages/accountPage.vue'),
      meta: {
        title: '账户管理',
        serverOnly: true,
      },
    },
  )
}

const devOnlyRoutes: RouteRecordRaw[] = []

if (import.meta.env.DEV) {
  routes.push(...devOnlyRoutes)
}

const webOnlyRoutes: RouteRecordRaw[] = [
  {
    path: '/download',
    name: 'Download',
    component: () => import('@/pages/downloadPage.vue'),
    meta: {
      title: '下载客户端',
    },
  },
]

if (!isDesktop) {
  routes.push(...webOnlyRoutes)
}

// Capture before history remembers the initial URL, so mounting cannot restore the one-time query.
if (!isStaticMode) captureOAuthCallbackAtBoot(window.location, window.history)

const router = createRouter({
  history: isStaticMode ? createWebHashHistory() : createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(_to, _from, savedPosition) {
    return savedPosition || { top: 0 }
  },
})

// 全局路由守卫
if (isManagementWindow()) {
  router.beforeEach(to => {
    if (to.name === 'Account') {
      if (to.query.returnTo === 'management') return true
      return { name: 'Account', query: { returnTo: 'management' }, replace: true }
    }
    if ((to.name === 'Management' || to.name === 'Environments') && to.query.target === 'server') return true
    return { name: 'Management', query: { target: 'server' }, replace: true }
  })
} else router.beforeEach(battleGuard)
router.afterEach((to, from) => {
  if (from.name === 'Battle' && to.name !== 'Battle') {
    void import('@/app/registerWorker').then(({ applyAppUpdateAfterBattle }) => applyAppUpdateAfterBattle())
  }
})

// 动态设置页面标题
router.afterEach(to => {
  const title = (to.meta.title as string) || '阿卡迪亚:永恒之门'
  document.title = `${title} | Arcadia Eternity`
})

export default router
