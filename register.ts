import i18n from '@jetlinks-web-core/locales'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import dataCapabilityProviders from './dataCapabilities'
import { deviceMetricsSupported, deviceMetricsAggregate, deviceOverviewSummary } from './runtimeMetrics'
import { defineAsyncComponent } from 'vue'
import objectPresentations from './objectPresentations'
import { deviceAssetRelationBindings } from './assetRelationBindings'
import metricDimensions from './metricDimensions'
import { iotMetricStarters } from './views/metric/Template/starters'
import type { DeviceDetailTabProvider } from './deviceDetailProvider'
import { queryNoPagingPost } from '@device-manager-ui/api/product'
import { queryNoPagingPost as queryInstanceNoPage, query } from '@device-manager-ui/api/instance'
import { usePluginPermissionContext } from '@device-manager-ui/hooks/usePermission'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { useDeviceScope } from './deviceScope'
import { useDeviceConnectionHeader } from './deviceDetailConnection'
import { useSystemMonitorOverview } from './visDashboard/SystemMonitor/hooks/useSystemMonitorOverview'
import { getDeviceListSearchTerms } from './deviceListFilter'
import { queryDeviceSpaceAreaBindings_api } from './api/spaceArea'
import { batchDeviceNodeSummary_api, queryDeviceBoundGroups_api, queryRuntimeDevices_api } from './api/deviceGroup'
import type { DataCapabilityProviderManifest } from '@jetlinks-web-core/data-capability'
import type { AgentCapabilityProviderResource } from '@jetlinks-web-core/layout/components/AiChat/routeCapabilityLoader'
import {
  IOT_DEVICE_ANALYSIS_EXTENSION_KEY,
  IOT_DEVICE_MENU_ANCHORS,
} from './agentCapabilities/deviceAnalysis/constants'
import { DEVICE_GUIDANCE_MENU_CODES } from './agentCapabilities/deviceGuidance/homeAgentProvider'
import { DEVICE_AGENT_MENU_CODES, DEVICE_AGENT_MENU_PATHS } from './agentCapabilities/deviceMenus'

type HomeAgentProviderLoader = () => Promise<unknown>

const toHomeAgentProviderKey = (path: string) => (
  path.replace('./views/', '').replace('/homeAgentProvider.ts', '')
)

const homeAgentProviderMenus: Record<string, { codes: readonly string[], paths: readonly string[] }> = {
  'device/Instance': { codes: DEVICE_AGENT_MENU_CODES.instance, paths: DEVICE_AGENT_MENU_PATHS.instance },
  'device/Product': { codes: DEVICE_AGENT_MENU_CODES.product, paths: DEVICE_AGENT_MENU_PATHS.product },
  'device/DashBoard': {
    codes: [...DEVICE_AGENT_MENU_CODES.dashboard, ...DEVICE_AGENT_MENU_CODES.instance],
    paths: [...DEVICE_AGENT_MENU_PATHS.dashboard, ...DEVICE_AGENT_MENU_PATHS.instance],
  },
  'device/Domain': {
    codes: [...DEVICE_AGENT_MENU_CODES.instance, ...DEVICE_AGENT_MENU_CODES.product],
    paths: [...DEVICE_AGENT_MENU_PATHS.instance, ...DEVICE_AGENT_MENU_PATHS.product],
  },
}

const homeAgentProviderModules = import.meta.glob('./views/**/homeAgentProvider.ts') as Record<string, HomeAgentProviderLoader>
const homeAgentProviders = Object.fromEntries(
  Object.entries(homeAgentProviderModules).map(([path, loader]) => {
    const key = toHomeAgentProviderKey(path)
    const { codes, paths } = homeAgentProviderMenus[key]
    return [key, {
      loader,
      activation: {
        version: 'general-agent-provider-activation/v1',
        scopes: [
          { kind: 'menuCode', values: [...codes] },
          { kind: 'routeName', values: [...codes] },
          { kind: 'path', values: [...paths] },
        ],
      },
    } satisfies AgentCapabilityProviderResource]
  })
)

export default {
  assetRelationBindings: deviceAssetRelationBindings,
  moduleId: 'device-manager-ui',
  catalogFieldHelp: {
    'product': defineAsyncComponent(() => import('./views/device/list/components/ProductCatalogSourceHelp.vue')),
  },
  objectPresentations,
  metricDimensions,
  metricTemplateStarters: { iot: () => iotMetricStarters },
  dataCapabilityProviders,
  deviceDetailTabs: {
    agentChildMapping: {
      key: 'metadata-mapping',
      label: () => i18n.global.t('Detail.index.957187-25'),
      icon: 'NodeIndexOutlined',
      order: 65,
      matches: (device) =>
        device.accessProvider === 'edge-child-device' &&
        !!device.features?.some((feature) => feature.id === 'collectorReportMapping'),
      component: defineAsyncComponent(() => import('./views/device/AgentChildMapping/AgentChildMappingTab.vue')),
      props: (device) => ({ device })
    } satisfies DeviceDetailTabProvider,
    processes: {
      key: 'processes',
      label: () => i18n.global.t('DeviceProcesses.title'),
      icon: 'ApartmentOutlined',
      order: 70,
      matches: () => Boolean(moduleRegistry.getResourceItem('rule-engine-manager-ui', 'components', 'ObjectProcesses')),
      component: defineAsyncComponent(() => import('./views/device/process/DeviceProcessesTab.vue')),
      props: (device) => ({ deviceId: device.id })
    } satisfies DeviceDetailTabProvider,
    metrics: { key: 'metrics', label: () => i18n.global.t('DeviceMetrics.title'), icon: 'LineChartOutlined', order: 60,
      matches: () => true, component: defineAsyncComponent(() => import('./views/device/metrics/DeviceMetricsTab.vue')),
      props: (device: { id: string; name?: string; productId?: string }) => ({ deviceId: device.id, deviceName: device.name, productId: device.productId }) },
    // 复用设备级映射页面，显示条件与 2.12 详情及产品的协议能力判断保持一致。
    MetadataMap: {
      key: 'MetadataMap',
      label: () => i18n.global.t('Detail.index.957187-25'),
      icon: 'SwapOutlined',
      order: 20,
      matches: device => Boolean(device.features?.some(feature => feature.id === 'diffMetadataSameProduct')),
      component: defineAsyncComponent(() => import('./views/device/Instance/Detail/MetadataMap/index.vue')),
    } satisfies DeviceDetailTabProvider,
    GateWay: {
      key: 'GateWay',
      label: () => i18n.global.t('Detail.index.957187-22'),
      icon: 'DeploymentUnitOutlined',
      order: 30,
      matches: device => device.protocol === 'collector-gateway' &&
        !!device.features?.some(feature => feature.id === 'collectorReportMapping'),
      component: defineAsyncComponent(() => import('./views/device/AgentChildMapping/AgentChildMappingTab.vue')),
      props: (device) => ({ device, local: true }),
    } satisfies DeviceDetailTabProvider,
  },
  apis: {
    deviceMetricsSupported,
    deviceMetricsAggregate,
    deviceOverviewSummary,
    deviceListSearchTerms: getDeviceListSearchTerms,
    deviceSpaceAreaBindings: queryDeviceSpaceAreaBindings_api,
    deviceBoundGroups: queryDeviceBoundGroups_api,
    deviceRuntimePage: queryRuntimeDevices_api,
    deviceScopeCounts: batchDeviceNodeSummary_api,
    productNoPage: queryNoPagingPost,
    instanceNoPage: queryInstanceNoPage,
    instancePage: query
  },
  components: {
    MetadataValueTypeEditor: defineAsyncComponent(() => import('./components/Metadata/ValueTypeEditor.vue')),
    MetadataObjectParams: defineAsyncComponent(() => import('./components/Metadata/components/Object/index.vue')),
    DeviceDetailName: defineAsyncComponent(() => import('./components/device-detail/DeviceDetailName.vue')),
    DeviceDetailDescription: defineAsyncComponent(() => import('./components/device-detail/DeviceDetailDescription.vue')),
    DeviceDetailIcon: defineAsyncComponent(() => import('./components/device-detail/DeviceDetailIcon.vue')),
    DeviceDetailScopeField: defineAsyncComponent(() => import('./components/device-detail/DeviceDetailScopeField.vue')),
    DeviceDetailConnection: defineAsyncComponent(() => import('./components/device-detail/DeviceDetailConnection.vue')),
    DeviceConnectionStatus: defineAsyncComponent(() => import('./components/device-detail/DeviceConnectionStatus.vue')),
    DeviceConnectionMetrics: defineAsyncComponent(() => import('./components/device-detail/DeviceConnectionMetrics.vue')),
    DeviceConnectionContext: defineAsyncComponent(() => import('./components/device-detail/DeviceConnectionContext.vue')),
    DeviceDetailTagsHost: defineAsyncComponent(() => import('./views/device/list/components/device-detail/tags/DeviceDetailTagsHost.vue')),
    DeviceProductPicker: defineAsyncComponent(() => import('./components/DeviceProductPicker.vue')),
    DeviceDetailActions: defineAsyncComponent(() => import('./views/device/list/components/device-detail/DeviceDetailActions.vue')),
    MetricObjectNavigator: defineAsyncComponent(() => import('./views/device/metrics/navigation/MetricObjectNavigator.vue')),
    ObjectMetrics: defineAsyncComponent(() => import('./views/device/metrics/ObjectMetrics.vue')),
    DeviceProcessingTabs: defineAsyncComponent(() => import('./views/device/components/DeviceProcessingTabs.vue')),
    IotDeviceDetailView: defineAsyncComponent(() => import('./views/device/list/components/IotDeviceDetailView.vue')),
    IotCardDetail: defineAsyncComponent(() => import('./views/device/Instance/components/IotCard/index.vue')),
    DeviceDetailAgentHost: defineAsyncComponent(() => import('./views/device/list/agent/DeviceDetailAgentHost.vue')),
    IotAddDeviceDrawer: defineAsyncComponent(() => import('./views/device/list/components/IotAddDeviceDrawer.vue')),
    UnifiedDeviceList: defineAsyncComponent(() => import('./views/device/list/unified/index.vue')),
    IotDeviceScopeSidebar: defineAsyncComponent(() => import('./views/device/list/components/IotDeviceScopeSidebar.vue')),
    IotDeviceAssetSearchBar: defineAsyncComponent(() => import('./views/device/list/components/IotDeviceAssetSearchBar.vue')),
    // 网关详情复用 2.12 云边子设备映射，设备身份由宿主显式传入。
    DeviceChildMapping: defineAsyncComponent(() => import('./views/device/Instance/Detail/Child/DeviceChildMapping.vue')),
    AccessCard: defineAsyncComponent(() => import('./views/link/AccessConfig/components/AccessCard/index.vue')),
    // 跨模块对象详情复用同一设备接入实现，统一通过注册表公开，避免业务模块深层引用私有目录。
    IotDeviceAccessDetailTab: defineAsyncComponent(() => import('./views/device/list/components/device-detail/IotDeviceAccessDetailTab.vue')),
    pluginPage: defineAsyncComponent(() => import('./views/link/plugin/Content.vue')),
    ProductPage: defineAsyncComponent(() => import('./views/device/Product/index.vue')),
    InstancePage: defineAsyncComponent(() => import('./views/device/Instance/index.vue')),
    InstanceDetailPage: defineAsyncComponent(() => import('./views/device/Instance/Detail/index.vue')),
  },
  hooks: {
    useDeviceConnectionHeader,
    useSystemMonitorOverview,
    useDeviceScope,
    usePluginPermissionContext
  },
  stores: {
    useInstanceStore
  },
  homeAgentProviders: {
    ...homeAgentProviders,
    'device/function-guidance': {
      loader: () => import('./agentCapabilities/deviceGuidance/homeAgentProvider'),
      activation: {
        version: 'general-agent-provider-activation/v1',
        scopes: [
          { kind: 'menuCode', values: Object.values(DEVICE_GUIDANCE_MENU_CODES).flat() },
          { kind: 'routeName', values: Object.values(DEVICE_GUIDANCE_MENU_CODES).flat() },
        ],
      },
    } satisfies AgentCapabilityProviderResource,
  },
  generalAgentExtensions: {
    'device/function-guidance': {
      loader: () => import('./agentCapabilities/deviceGuidance/generalAgentExtension'),
      activation: {
        version: 'general-agent-provider-activation/v1',
        scopes: [
          { kind: 'menuCode', values: Object.values(DEVICE_GUIDANCE_MENU_CODES).flat() },
          { kind: 'routeName', values: Object.values(DEVICE_GUIDANCE_MENU_CODES).flat() },
        ],
      },
    } satisfies AgentCapabilityProviderResource,
    [IOT_DEVICE_ANALYSIS_EXTENSION_KEY]: {
      loader: () => import('./agentCapabilities/deviceAnalysis/generalAgentExtension'),
      activation: {
        version: 'general-agent-provider-activation/v1',
        scopes: [
          { kind: 'path', values: Object.values(IOT_DEVICE_MENU_ANCHORS).flatMap(values => values) },
          { kind: 'menuCode', values: Object.values(IOT_DEVICE_MENU_ANCHORS).flatMap(values => values) },
        ],
      },
    } satisfies AgentCapabilityProviderResource,
  },
}
