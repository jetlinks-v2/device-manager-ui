import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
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
import type { AgentConversationMarkdownLinkPayload } from '@jetlinks-web-core/layout/components/AiChat/agentConversationContracts'
import { deviceDocumentAgentExtension, deviceDocumentLibraryId } from '../../Instance/Detail/DeviceDocument/deviceDocumentKnowledge'

export const DEVICE_DETAIL_AGENT_CLIENT_ID = 'deviceDetailChat'
export const DEVICE_AGENT_SUBJECT_TYPE = 'device'

export type DeviceDetailAgentDeviceSource = MaybeRefOrGetter<IotDevice | null | undefined>

export interface UseDeviceDetailAgentOptions {
  device?: DeviceDetailAgentDeviceSource
  deviceId?: MaybeRefOrGetter<string | undefined | null>
  enabled?: MaybeRefOrGetter<boolean>
  tabs?: MaybeRefOrGetter<readonly string[] | undefined>
  tabLabels?: MaybeRefOrGetter<Readonly<Record<string, string>> | undefined>
  navigateTab?: (tab: string) => Promise<unknown>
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
 * 每个页面宿主管理自己的服务、运行时与订阅，当前所有者向共享 AI Store 发布参数。
 * 首次进入、重新启用、缓存恢复或项目/设备变化可接管会话。页签和详情刷新只供当前所有者使用。
 * 未提供页面设备时才补查。请求版本隔离本页旧结果，占位引用和链接处理器区分并存宿主。
 * 停用时取消自己的在途查询、暂停已就绪工具的发布；切换和卸载由本实例清理资源，释放前核对归属。
 */
export function useDeviceDetailAgent(options?: UseDeviceDetailAgentOptions) {
  const route = useRoute()
  const router = useRouter()
  const aiStore = useAIStore()
  let requestVersion = 0
  const suspended = ref(false)
  let pendingParameters: object | undefined
  // 等待详情和失主清理后都可能没有运行时，仍须记住本次已准备过的导航身份。
  let preparedKey = ''
  let preparedTabs = ''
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
  }

  // 同一设备的旧页、网关和新页可以短暂并存。准备期比对 Store 占位对象，就绪后比对
  // 本实例的链接处理器，不能只按共用的 clientId 或 deviceId 判断更新和释放权限。
  const ownsPending = () => pendingParameters !== undefined && pendingParameters === aiStore.parameters
  const ownsConversation = () => ownsPending() || aiStore.parameters?.markdownLinkHandler === handleMarkdownLink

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

  // 旧宿主可能只提供设备 ID。若详情声明了项目，注册和服务后续读取都要匹配同一项目。
  const matchingPageDevice = (projectId: string, deviceId: string) => {
    const device = resolvePageDevice()
    const pageProjectId = normalizeText(device?.projectId)
    if (pageProjectId && pageProjectId !== projectId) return
    return normalizeText(device?.id) === deviceId ? device : undefined
  }

  // 页签范围由嵌入方决定，不能从路由名称推断。
  const resolveTabs = () => toValue(options?.tabs) ?? IOT_DEVICE_DETAIL_AGENT_TABS
  const resolveDefaultTab = () => normalizeText(toValue(options?.defaultTab)) || resolveTabs()[0] || 'overview'
  const currentProjectId = computed(() => normalizeText(resolveIotProjectId(route)))
  const currentDeviceId = computed(resolveDeviceId)
  const navigation = computed(() => {
    const projectId = currentProjectId.value
    const deviceId = currentDeviceId.value
    const key = JSON.stringify([projectId, deviceId])
    const tabsKey = JSON.stringify([resolveTabs(), resolveDefaultTab(), toValue(options?.tabLabels)])
    return { projectId, deviceId, key, tabsKey }
  })

  const useKnowledge = deviceDocumentAgentExtension()
  const knowledge = useKnowledge?.(() => ({
    scopeKey: currentProjectId.value,
    contextObject: { type: 'device', id: suspended.value || !isEnabled() ? '' : currentDeviceId.value },
    libraryIds: [deviceDocumentLibraryId],
    resourcesOnly: true,
  }))

  // 链接与工具走同一条宿主切页路径，兼容参数由各自的路由入口清理。
  const navigateTab = async (tab: string) => {
    if (options?.navigateTab) await options.navigateTab(tab)
    else await router.replace({ query: { ...route.query, tab } })
  }

  const handleMarkdownLink = (payload: AgentConversationMarkdownLinkPayload) => {
    if (suspended.value || !ownsConversation()) return false
    if (knowledge?.markdownLinkHandler(payload)) {
      payload.event.preventDefault()
      return true
    }
    const { href, event } = payload
    const tab = resolveMarkdownTab(href)
    if (!resolveTabs().includes(tab)) return false
    event.preventDefault()
    void navigateTab(tab)
    return true
  }

  const publishTools = (runtime: AiClientToolRuntime) => {
    // queryAgent 可能尚未把页面参数写回。不能替换它的空占位对象，版本变化在查询结束后补发。
    if (suspended.value || runtime !== activeRuntime || aiStore.parameters?.markdownLinkHandler !== handleMarkdownLink) return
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
      getDevice: () => matchingPageDevice(projectId, device.id) ?? device,
      tabSurface: {
        tabs,
        defaultTab: resolveDefaultTab(),
        navigate: navigateTab,
      },
    })
    activeService = service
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
    const runtime = createAiClientToolRuntime([...tools, ...(knowledge?.tools ?? [])], {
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
    const labels = toValue(options?.tabLabels)
    const tabLinks = tabs
      .map(tab => `[${labels?.[tab] || t(`tabs.${tab}`)}](#tab=${tab})`)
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
        knowledge?.systemPrompt,
      ].filter(Boolean).join('\n'),
      openingStatement: t(`opening.${status}`, { device: device.name }),
      promptExamples: promptKeysByStatus[status].map(key => t(key)),
      bubbleIcon: 'HddOutlined',
      bubbleIconBadge: 'MessageOutlined',
      bubbleClassName: 'ai-float-btn-wrapper--device-agent',
      bubbleTooltip: t('bubbleTooltip', { device: device.name }),
    }

    unsubscribeRuntime = runtime.subscribeClientTools(() => publishTools(runtime))

    // 新查询同步清空参数，停用和卸载靠占位引用只取消自己的请求。同步复用已发布参数时只认处理器。
    const query = aiStore.queryAgent(DEVICE_DETAIL_AGENT_CLIENT_ID, parameters)
    pendingParameters = aiStore.parameters?.markdownLinkHandler === handleMarkdownLink ? undefined : aiStore.parameters
    await query
    if (version !== requestVersion || !ownsConversation()) {
      if (activeService === service) disposeLocal()
      return
    }
    if (parameters.clientToolsVersion !== runtime.clientToolsVersion) publishTools(runtime)
  }

  const sync = async (reactivated = false) => {
    if (suspended.value) return
    if (!isEnabled()) {
      requestVersion += 1
      preparedKey = ''
      disposeLocal()
      return
    }

    const { projectId, deviceId, key, tabsKey } = navigation.value
    if (!deviceId) {
      requestVersion += 1
      preparedKey = ''
      release()
      return
    }

    const pageDevice = matchingPageDevice(projectId, deviceId)
    let reuseConversation = false
    if (preparedKey === key) {
      // 先核对归属再 prepare，否则旧页迟到的详情会覆盖新页占位，甚至使旧页卸载时误释放新会话。
      const owned = ownsConversation()
      if (!owned && !reactivated) return
      if (owned && activeRuntime && preparedTabs === tabsKey) {
        publishTools(activeRuntime)
        return
      }
      // 异步能力变化只替换当前设备的工具。重新 prepare 会关闭已打开的助手抽屉。
      reuseConversation = owned && !!activeRuntime && !!pageDevice
    }

    const version = ++requestVersion
    disposeLocal()
    preparedKey = key
    preparedTabs = tabsKey
    if (!reuseConversation) prepare(deviceId)
    if (!projectId) return

    if (pageDevice) {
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
      navigation.value.key,
      navigation.value.tabsKey,
      normalizeText(resolvePageDevice()?.id),
      normalizeText(resolvePageDevice()?.projectId),
    ] as const,
    () => void sync(),
    { immediate: true },
  )

  onDeactivated(() => {
    suspended.value = true
    // Store 在 queryAgent 返回前就会写入气泡。只有本实例仍持有查询占位时才能推进 Store 版本。
    if (!activeRuntime) {
      requestVersion += 1
    } else if (aiStore.pendingClientId === DEVICE_DETAIL_AGENT_CLIENT_ID && ownsPending()) {
      requestVersion += 1
      release()
    }
  })

  onActivated(() => {
    if (!suspended.value) return
    suspended.value = false
    void sync(true)
  })

  onBeforeUnmount(() => {
    requestVersion += 1
    // 禁用的嵌入子页只清理本地资源，外层页面仍可能使用同一客户端。
    if (!isEnabled()) {
      disposeLocal()
      return
    }
    release()
  })
  return { KnowledgePanels: knowledge?.Panels }
}
