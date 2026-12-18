import { defineAsyncComponent, defineComponent, h } from 'vue'
import i18n from '@jetlinks-web-core/locales'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import type { MetricDimensionProvider } from '@rule-engine-manager-ui/metric'
import MetricObjectNavigator from './views/device/metrics/navigation/MetricObjectNavigator.vue'
import { queryMetricGroupTree, queryMetricOwnerPage, resolveMetricObjects } from './api/metricNavigation'
import { matchesMetricAlarmScope, metricAlarmEnabled } from './views/device/alarm/metricAlarm'

export const deviceMetricAlarmAction: NonNullable<MetricDimensionProvider['configurationAction']> = {
  label: () => i18n.global.t('DeviceAlarm.metric.settings'),
  icon: 'AlertOutlined',
  panel: defineAsyncComponent(() => import('./views/device/alarm/components/metric/MetricAlarmSettings.vue')),
  supports: (config, deviceId) => matchesMetricAlarmScope(config, 'device', deviceId),
}

const productMetricAlarmAction: NonNullable<MetricDimensionProvider['configurationAction']> = {
  ...deviceMetricAlarmAction,
  supports: (config, productId) => matchesMetricAlarmScope(config, 'product', productId),
}

const deviceCodes = ['iot-user-device-list', 'iot-user/device/list', 'device/Instance']
const has = (codes: string[], action: string) => useAuthStore().hasPermission(codes.map(code => `${code}:${action}`))
// 菜单与查看权限必须属于同一编码，旧菜单别名不能相互拼接授权。
const deviceMenu = () => deviceCodes.find(code => useMenuStore().hasMenu(code) && has([code], 'view'))
const navigator = (type: 'device' | 'product' | 'deviceGroup') => defineComponent({
  name: `Metric${type}Navigator`, props: { selectedId: String }, emits: ['select'],
  setup: (props, { emit, slots }) => () => h(MetricObjectNavigator, { selectedId: props.selectedId, tree: type === 'deviceGroup',
    query: (keyword, page, exactId, signal) => type === 'deviceGroup' ? queryMetricGroupTree(signal) : queryMetricOwnerPage(type, keyword, page, exactId, signal),
    onSelect: (selection, origin) => emit('select', selection, origin),
  }, slots),
})

export default {
  deviceGroup: { ownerType: 'deviceGroup', label: () => i18n.global.t('DeviceMetrics.groups'), icon: 'FolderOutlined', order: 20,
    resolveObjects: ids => resolveMetricObjects('deviceGroup', ids),
    readScopes: () => [...(deviceMenu() ? [{ memberType:'device', label:i18n.global.t('DeviceMetrics.devices'), icon:'DesktopOutlined', tree:true }] : []),
      { memberType:'deviceGroup', label:i18n.global.t('DeviceMetrics.descendantGroups'), icon:'FolderOutlined', tree:true }],
    available: () => Boolean(deviceMenu()), canEdit: () => has(deviceCodes, 'update'), navigator: navigator('deviceGroup'),
    toBusiness: selection => {
      const code = deviceMenu()
      if (!code) return
      return { name: useMenuStore().getMenu(code)?.routeName || code, query: { scopeType: 'group', scopeId: selection.ownerId } }
    },
  },
  product: { ownerType: 'product', configurationAction: metricAlarmEnabled ? productMetricAlarmAction : undefined, label: () => i18n.global.t('DeviceMetrics.products'), icon: 'AppstoreOutlined', order: 30,
    resolveObjects: ids => resolveMetricObjects('product', ids),
    readScopes: () => deviceMenu() ? [{ memberType:'device', label:i18n.global.t('DeviceMetrics.devices'), icon:'DesktopOutlined' }] : [],
    inheritance: () => ({ targetType: 'device', label: i18n.global.t('DeviceMetrics.deviceInheritance') }),
    available: () => useMenuStore().hasMenu('device/Product') && has(['device/Product'], 'view'), canEdit: () => has(['device/Product'], 'update'), navigator: navigator('product'),
    toBusiness: selection => {
      const menu = useMenuStore()
      if (!menu.hasMenu('device/Product/Detail')) return
      return { name: menu.getMenu('device/Product/Detail')?.routeName || 'device/Product/Detail', params: { id: selection.ownerId }, query: { tab: 'Metrics' } }
    },
  },
  device: { ownerType: 'device', configurationAction: metricAlarmEnabled ? deviceMetricAlarmAction : undefined, label: () => i18n.global.t('DeviceMetrics.devices'), icon: 'DesktopOutlined', order: 0,
    resolveObjects: ids => resolveMetricObjects('device', ids),
    available: () => Boolean(deviceMenu()), canEdit: () => has(deviceCodes, 'update'), navigator: navigator('device'),
    toBusiness: selection => {
      const menu = useMenuStore()
      const code = deviceMenu()
      if (!code || !menu.hasMenu(`${code}/Detail`)) return
      return { name: menu.getMenu(`${code}/Detail`)?.routeName || `${code}/Detail`, params: { id: selection.ownerId }, query: { tab: 'metrics' } }
    },
  },
} satisfies Record<string, MetricDimensionProvider>
