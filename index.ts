import i18n from '@jetlinks-web-core/locales'
import DetailWorkspaceSkeleton from '@jetlinks-web-core/components/PageRouteSkeleton/DetailSkeleton.vue'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import registerSetting from './register'
import { name } from './package.json'
import './assets/iot-design-bridge.css'
import { getUnifiedDeviceMenuFilters } from './unifiedDeviceMenu'
import { registerDeviceHelpPoints } from './documentHelpPoints'

const routerModules = import.meta.glob('./views/**/index.vue')

const getAsyncRoutesMap = () => {
  const modules: Record<string, (typeof routerModules)[string]> = {}
  Object.keys(routerModules).forEach(item => {
    const code = item.replace('./views/', '').replace('/index.vue', '')
    modules[code] = routerModules[item]
    modules[`iot-user/${code}`] = routerModules[item]
  })
  // Keep the IoT overview route available when Vite has not refreshed its glob after this page was added.
  modules['iot-user/device/overview'] = () => import('./views/device/overview/index.vue')
  modules['iot-user-edge-node-list'] = () => import('./views/device/list/unified/EdgeNodeListPage.vue')
  modules['iot-user-device-list'] = () => import('./views/device/list/unified/Page.vue')
  // 两个菜单入口都由同一宿主承载，才能让资源中心与物联共用详情子路由。
  modules['iot-user/device/list'] = () => import('./views/device/list/unified/Page.vue')
  modules['device/list'] = () => import('./views/device/list/unified/Page.vue')
  modules['link/RuntimeMonitor'] = () => import('./views/link/RuntimeWorkspace.vue')
  modules['link/Tracing'] = () => import('./views/link/RuntimeWorkspace.vue')
  // 列表和详情使用同一宿主，在原详情 URL 上承载新增/编辑弹窗。
  modules['link/AccessConfig'] = () => import('./views/link/AccessConfig/GatewayWorkspace.vue')
  modules['iot-user/link/AccessConfig'] = modules['link/AccessConfig']
  modules['link/AccessConfig/Detail'] = modules['link/AccessConfig']
  // 保留已有地区菜单与按钮权限使用的页面标识。
  modules['system/Region'] = () => import('./views/resources/Region/index.vue')
  return modules
}

const deviceListExtraRoutes = [
  {
    code: 'Detail',
    name: i18n.global.t('IotWorkbench.route.deviceDetail'),
    url: '/Detail/:id',
    meta: {
      pageAgentClientId: 'deviceDetailChat',
      routeLoadingComponent: DetailWorkspaceSkeleton,
      routeLoadingOnQueryChange: false,
    },
    component: () => import('./views/device/list/Detail/index.vue'),
  }
]

const getExtraRoutesMap = () => ({
  'iot-user-device-list': { children: deviceListExtraRoutes },
  'iot-user-edge-node-list': {
    children: [
      {
        code: 'Batch', url: '/batch', name: i18n.global.t('UnifiedDeviceList.batch'),
        component: () => import('./views/device/list/unified/BatchPage.vue'),
      },
    ],
  },
  'device/Product': {
    children: [
      {
        code: 'Detail',
        url: '/detail/:id',
        name: i18n.global.t('device-manager-ui.index.106686-0'),
        meta: {
          routeLoadingComponent: DetailWorkspaceSkeleton,
          routeLoadingOnQueryChange: false,
        },
        component: () => import('./views/device/Product/Detail/index.vue'),
      },
      {
        code: 'QuickCreate',
        url: '/QuickCreate',
        name: i18n.global.t('device-manager-ui.index.106686-1'),
        component: () => import('./views/resource/QuickCreate/index.vue'),
      },
    ],
  },
  'device/Instance': {
    children: [
      {
        code: 'Detail',
        url: '/detail/:id',
        name: i18n.global.t('device-manager-ui.index.106686-0'),
        meta: { pageAgentClientId: 'deviceDetailChat' },
        component: () => import('./views/device/Instance/Detail/index.vue'),
      },
    ],
  },
  'link/AccessConfig': {
    children: [
      {
        code: 'Detail',
        url: '/detail/:id',
        name: i18n.global.t('device-manager-ui.index.106686-0'),
        component: () => import('./views/link/AccessConfig/GatewayWorkspace.vue'),
      },
    ],
  },
  'link/Certificate': {
    children: [
      {
        code: 'Detail',
        url: '/detail/:id',
        name: i18n.global.t('device-manager-ui.index.106686-0'),
        component: () => import('./views/link/Certificate/Detail/index.vue'),
      },
    ],
  },
  'link/Type': {
    children: [
      {
        code: 'Detail',
        url: '/detail/:id',
        name: i18n.global.t('device-manager-ui.index.106686-0'),
        component: () => import('./views/link/Type/Detail/index.vue'),
      },
    ],
  },
  'resource/Resource': {
    children: [
      {
        code: 'Detail',
        url: '/detail/:id',
        name: i18n.global.t('device-manager-ui.index.106686-0'),
        component: () => import('./views/resource/Resource/Detail/index.vue'),
      },
    ],
  },
  'iot-user/device/list': deviceListExtraRoutes,
})

const getCoreRouteOverrides = () => {
  return []
}

const getComponents = () => ({})

/**
 * 设备列表/详情由内部区域提供留白，仪表盘自绘背景，其余页面沿用默认面板。
 *
 * 键为路由 `name`（即菜单 `code`）。声明在代码侧，改完随代码生效，
 * 不需要把开关写进 `baseMenu.json` 再重新初始化菜单。
 */
const getContentPanelOverrides = () => ({
  'system/Relationship': { padding: 0 },
  'system/Region': { padding: 0 },
  'device/Firmware': { padding: 0 },
  'iot-user/device/Firmware': { padding: 0 },
  'iot-user/device/alarm': { padding: 0 },
  'device/alarm': { padding: 0 },
  'iot-user-device-list': { padding: 0 },
  'iot-user-edge-node-list': { padding: 0 },
  'iot-user/device/list': { padding: 0 },
  'device/list': { padding: 0 },
  'device/Product': { padding: 0, bordered: true },
  'iot-user/device/Product': { padding: 0, bordered: true },
  'device/Product/Detail': { padding: 0, bordered: true },
  'iot-user/device/Product/Detail': { padding: 0, bordered: true },
  'iot-user-device-list/Detail': { padding: 0, bordered: true },
  'iot-user/device/list/Detail': { padding: 0, bordered: true },
  'device/list/Detail': { padding: 0, bordered: true },
  'link/Type': { padding: 0 },
  'link/Type/Detail': { padding: 0 },
  'link/Protocol': { padding: 0 },
  'link/DashBoard': false,
})

const register = () => {
  registerDeviceHelpPoints()
  moduleRegistry.register(name, registerSetting)
}

export default {
  getMenuFilters: () => getUnifiedDeviceMenuFilters(moduleRegistry.hasModule('edge-master-ui')),
  getAsyncRoutesMap,
  getExtraRoutesMap,
  getCoreRouteOverrides,
  getComponents,
  getContentPanelOverrides,
  register,
  priority: -100,
}
