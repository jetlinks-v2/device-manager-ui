import { onActivated, onBeforeUnmount, onDeactivated, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import i18n from '@jetlinks-web-core/locales'
import { useAIStore } from '@jetlinks-web-core/store/ai'
import {
  createAiClientToolRuntime,
  type AiClientToolRuntime,
} from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import {
  IOT_DEVICE_DETAIL_AGENT_TABS,
} from './deviceDetailAgent.constants'
import { createDeviceDetailAgentService } from './deviceDetailAgent.service'
import { createDeviceDetailAgentTools } from './deviceDetailAgent.tools'
import { createDeviceDetailAgentWorkflows } from './deviceDetailAgent.workflows'
import { DEVICE_DETAIL_AGENT_BUILTIN_PARAMETERS } from './deviceDetailAgent.parameters'
import { isEdgeDiagnosisAccessProvider } from './deviceDetailEdge.shared'
import { resolveIotProjectId } from '../hooks/useIotDeviceRouting'
import { iotDeviceService } from '../services/iotDevice.service'
import type { IotDevice } from '../types'

export const DEVICE_DETAIL_AGENT_CLIENT_ID = 'deviceDetailChat'
export const DEVICE_AGENT_SUBJECT_TYPE = 'device'

export type DeviceDetailAgentDeviceSource = MaybeRefOrGetter<IotDevice | null | undefined>

export interface UseDeviceDetailAgentOptions {
  device?: DeviceDetailAgentDeviceSource
  deviceId?: MaybeRefOrGetter<string | undefined | null>
  enabled?: MaybeRefOrGetter<boolean>
  tabs?: MaybeRefOrGetter<readonly string[] | undefined>
  defaultTab?: MaybeRefOrGetter<string | undefined>
}

const t = (key: string, params?: Record<string, unknown>) => i18n.global.t(`IotDeviceDetailAgent.${key}`, params || {})
const normalizeText = (value: unknown) => String(value || '').trim()

const promptKeysByStatus = {
  online: ['prompts.today', 'prompts.messages', 'prompts.alarm'],
  offline: ['prompts.offline', 'prompts.access', 'prompts.offlineHistory'],
  notActive: ['prompts.activate', 'prompts.access', 'prompts.firstOnline'],
  default: ['prompts.today', 'prompts.traffic', 'prompts.property'],
} as const

const resolvePromptStatus = (value: unknown): keyof typeof promptKeysByStatus => {
  const status = normalizeText(value)
  if (status === 'online' || status === 'offline') return status
  if (status === 'notActive' || status === 'disabled') return 'notActive'
  return 'default'
}

const resolveMarkdownTab = (href: unknown) => {
  const value = normalizeText(href)
  if (value.startsWith('#')) {
    const fragment = value.slice(1)
    const params = new URLSearchParams(fragment.includes('=') ? fragment : `tab=${fragment}`)
    return normalizeText(params.get('tab'))
  }
  if (/^tab:\/\//i.test(value)) return value.replace(/^tab:\/\//i, '').split(/[?#]/)[0]
  return ''
}

/**
 * 独立页或嵌入方的页面宿主持有本地服务和运行时，AI Store 只保存当前所有者发布的参数。
 * 设备、项目或页签变化触发准备，只有未提供页面设备时才补查。版本与参数归属共同隔离旧返回。
 * 缓存停用时暂停发布，恢复时核对最新主体；切换和卸载清理本地资源，禁用的嵌入子页不释放外层助手。
 */
export function useDeviceDetailAgent(options?: UseDeviceDetailAgentOptions) {
  const route = useRoute()
  const router = useRouter()
  const aiStore = useAIStore()
  let requestVersion = 0
  let suspended = false
  let pendingParameters: object | undefined
  let activeDeviceId = ''
  let activeProjectId = ''
  let activeTabsKey = ''
  let activeService: ReturnType<typeof createDeviceDetailAgentService> | undefined
  let activeRuntime: AiClientToolRuntime | undefined
  let unsubscribeRuntime: (() => void) | undefined

  const disposeLocal = () => {
    unsubscribeRuntime?.()
    unsubscribeRuntime = undefined
    activeRuntime?.dispose()
    activeRuntime = undefined
    activeService?.dispose()
    activeService = undefined
    activeDeviceId = ''
    activeProjectId = ''
    activeTabsKey = ''
  }

  // 同一设备的旧页、网关和新页可以短暂并存。准备期比对 Store 占位对象，就绪后比对
  // 本实例的链接处理器，不能只按共用的 clientId 或 deviceId 判断更新和释放权限。
  const ownsConversation = () => (
    (pendingParameters !== undefined && pendingParameters === aiStore.parameters)
    || aiStore.parameters?.markdownLinkHandler === handleMarkdownLink
  )

  const release = () => {
    disposeLocal()
    if (ownsConversation()) aiStore.releaseAgentConversation(DEVICE_DETAIL_AGENT_CLIENT_ID)
    pendingParameters = undefined
  }

  const prepare = (deviceId: string) => {
    aiStore.prepareAgentConversation(DEVICE_DETAIL_AGENT_CLIENT_ID, deviceId
      ? {
          deviceId,
          subjectType: DEVICE_AGENT_SUBJECT_TYPE,
          subjectId: deviceId,
        }
      : {})
    pendingParameters = aiStore.parameters
  }

  const isEnabled = () => {
    if (!options || !('enabled' in options) || options.enabled === undefined) return true
    return toValue(options.enabled) !== false
  }

  const resolveDeviceId = () => {
    // 显式 deviceId 的宿主拥有设备上下文；为空时也不能回退到正在切换页面的路由参数。
    if (options && 'deviceId' in options) return normalizeText(toValue(options.deviceId))
    return normalizeText(route.params.deviceId ?? route.params.id ?? route.params.gatewayId)
  }

  const resolvePageDevice = () => {
    if (!options || !('device' in options)) return undefined
    return toValue(options.device)
  }

  // The embedding page owns its tab surface; route names are not a capability contract.
  const resolveTabs = () => toValue(options?.tabs) ?? IOT_DEVICE_DETAIL_AGENT_TABS
  const resolveDefaultTab = () => normalizeText(toValue(options?.defaultTab)) || resolveTabs()[0] || 'overview'
  const tabsKey = () => JSON.stringify([resolveTabs(), resolveDefaultTab()])

  const handleMarkdownLink = ({ href, event }: { href: string; event: MouseEvent }) => {
    const tab = resolveMarkdownTab(href)
    if (!resolveTabs().includes(tab)) return false
    event.preventDefault()
    void router.replace({
      query: { ...route.query, tab },
    })
    return true
  }

  const publishTools = (runtime: AiClientToolRuntime) => {
    // queryAgent 可能尚未把页面参数写回。不能替换它的空占位对象，版本变化在查询结束后补发。
    if (suspended || runtime !== activeRuntime || aiStore.parameters?.markdownLinkHandler !== handleMarkdownLink) return
    if (aiStore.activeClientId !== DEVICE_DETAIL_AGENT_CLIENT_ID
      && aiStore.pendingClientId !== DEVICE_DETAIL_AGENT_CLIENT_ID) return
    aiStore.parameters = {
      ...aiStore.parameters,
      clientTools: runtime.clientTools,
      clientToolsVersion: runtime.clientToolsVersion,
    }
  }

  const queryWithDevice = async (projectId: string, device: IotDevice, version: number) => {
    const tabs = [...resolveTabs()]
    const includeEdge = isEdgeDiagnosisAccessProvider(device.accessProvider)
    const service = createDeviceDetailAgentService(device, {
      getDevice: () => {
        const current = resolvePageDevice()
        return current?.id === device.id ? current : device
      },
      tabSurface: {
        tabs,
        defaultTab: resolveDefaultTab(),
        navigate: async (tab) => {
          await router.replace({ query: { ...route.query, tab } })
        },
      },
    })
    activeService = service
    activeDeviceId = device.id
    activeProjectId = projectId
    activeTabsKey = tabsKey()
    const tools = createDeviceDetailAgentTools(service, {
      accessProvider: device.accessProvider,
      tabs,
    })
    const toolsDescription = includeEdge
      ? [
        t('toolsDescription', { device: device.name }),
        i18n.global.t('DeviceDetail.edgeTools.description.supported.0'),
        i18n.global.t('DeviceDetail.edgeTools.description.supported.1'),
        i18n.global.t('DeviceDetail.edgeTools.description.supported.2'),
      ].join('\n')
      : t('toolsDescription', { device: device.name })
    const runtime = createAiClientToolRuntime(tools, {
      toolsName: t('toolsName'),
      toolsDescription,
      getContext: () => ({}),
      resultGuard: {
        maxJsonLength: 64 * 1024,
        maxArrayLength: 100,
        maxObjectKeys: 64,
      },
      riskDefaults: {
        readOnly: true,
        parallelSafe: true,
        needsApproval: false,
      },
    })
    activeRuntime = runtime
    const status = resolvePromptStatus(device.connectionStatus || device.status)
    const tabLinks = tabs
      .map(tab => `[${t(`tabs.${tab}`)}](#tab=${tab})`)
      .join('、')
    const parameters = {
      ...DEVICE_DETAIL_AGENT_BUILTIN_PARAMETERS,
      clientId: DEVICE_DETAIL_AGENT_CLIENT_ID,
      deviceId: device.id,
      deviceName: device.name,
      projectId,
      subjectType: DEVICE_AGENT_SUBJECT_TYPE,
      subjectId: device.id,
      subjectName: device.name,
      conversationTitle: t('conversationTitle'),
      clientTools: runtime.clientTools,
      clientToolsVersion: runtime.clientToolsVersion,
      clientToolHandler: runtime.handleClientToolCall,
      clientToolsName: runtime.clientToolsName,
      clientToolsDescription: runtime.clientToolsDescription,
      workflowGuides: createDeviceDetailAgentWorkflows(includeEdge),
      markdownLinkHandler: handleMarkdownLink,
      systemPrompt: [
        t('systemPrompt.subject', { device: device.name }),
        t('systemPrompt.readonly'),
        t('systemPrompt.evidence'),
        t('systemPrompt.internal'),
        t('systemPrompt.navigation'),
        t('systemPrompt.tabs', { links: tabLinks }),
        i18n.global.t('PropertyRuleAgent.usage'),
        i18n.global.t('DeviceConnectionAgent.usage'),
      ].join('\n'),
      openingStatement: t(`opening.${status}`, { device: device.name }),
      promptExamples: promptKeysByStatus[status].map(key => t(key)),
      bubbleIcon: 'HddOutlined',
      bubbleIconBadge: 'MessageOutlined',
      bubbleClassName: 'ai-float-btn-wrapper--device-agent',
      bubbleTooltip: t('bubbleTooltip', { device: device.name }),
    }

    unsubscribeRuntime = runtime.subscribeClientTools(() => publishTools(runtime))

    // 新查询会同步清空 Store 参数。记录新的占位引用，便于查询完成前卸载时只取消自己的请求。
    const query = aiStore.queryAgent(DEVICE_DETAIL_AGENT_CLIENT_ID, parameters)
    pendingParameters = aiStore.parameters
    await query
    if (version !== requestVersion || !ownsConversation()) {
      if (activeService === service) disposeLocal()
      return
    }
    if (parameters.clientToolsVersion !== runtime.clientToolsVersion) publishTools(runtime)
  }

  const sync = async () => {
    if (suspended) return
    if (!isEnabled()) {
      requestVersion += 1
      disposeLocal()
      return
    }

    const projectId = normalizeText(resolveIotProjectId(route))
    const deviceId = resolveDeviceId()
    if (!deviceId) {
      requestVersion += 1
      release()
      return
    }

    if (activeRuntime && activeProjectId === projectId && activeDeviceId === deviceId && activeTabsKey === tabsKey()) {
      if (ownsConversation()) publishTools(activeRuntime)
      return
    }

    const version = ++requestVersion
    disposeLocal()
    prepare(deviceId)
    if (!projectId) return

    const pageDevice = resolvePageDevice()
    if (pageDevice && normalizeText(pageDevice.id) === deviceId) {
      await queryWithDevice(projectId, pageDevice, version)
      return
    }

    if (options && 'device' in options) return

    const result = await iotDeviceService.getDevice(projectId, deviceId).catch(() => null)
    if (version !== requestVersion || !ownsConversation() || !result?.ok || !result.data) return
    await queryWithDevice(projectId, result.data, version)
  }

  watch(
    () => [
      isEnabled(),
      resolveIotProjectId(route),
      resolveDeviceId(),
      normalizeText(resolvePageDevice()?.id),
      tabsKey(),
    ] as const,
    () => void sync(),
    { immediate: true },
  )

  onDeactivated(() => {
    suspended = true
    // 仅作废尚未绑定运行时的设备补查，缓存中的已注册实例在恢复时复用。
    if (!activeRuntime) requestVersion += 1
  })

  onActivated(() => {
    if (!suspended) return
    suspended = false
    if (!ownsConversation()) disposeLocal()
    void sync()
  })

  onBeforeUnmount(() => {
    requestVersion += 1
    // Embedded hosts skip store release so a page-level owner can keep deviceDetailChat.
    if (!isEnabled()) {
      disposeLocal()
      return
    }
    release()
  })
}
