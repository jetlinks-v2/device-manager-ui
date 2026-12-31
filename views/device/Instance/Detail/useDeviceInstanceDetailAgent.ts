import { onScopeDispose, type ComputedRef } from 'vue'
import { useAIStore } from '@jetlinks-web-core/store'
import { createDeviceDetailClientToolRuntime, type DeviceClientToolContext } from './clientTools'
import { isEdgeDiagnosisAccessProvider } from './edgeDiagnosisTool'
import {
  DEVICE_DETAIL_AGENT_CLIENT_ID,
  DEVICE_AGENT_SUBJECT_TYPE,
  buildDeviceDetailAgentParametersSnapshot,
  isDeviceAgentTabLink,
  resolveDeviceAgentLinkTab,
  type DeviceAgentVisibleTab,
  type DeviceDetailTranslateFn,
} from './deviceInstanceDetailAgentConfig'
import type {
  AgentConversationComposerAction,
  AgentConversationMarkdownLinkHandler,
  AgentConversationReferenceProvider,
} from '@jetlinks-web-core/layout/components/AiChat/agentConversationContracts'
import type { DeviceInstanceDetailRecord } from './deviceInstanceDetailPresentation'
import { deviceDocumentAgentExtension, deviceDocumentLibraryId, type DeviceDocumentAgent } from './DeviceDocument/deviceDocumentKnowledge'

export interface UseDeviceInstanceDetailAgentOptions {
  enabled: () => boolean
  isActive: () => boolean
  getDevice: () => DeviceInstanceDetailRecord | undefined
  getReadyDevice?: () => DeviceInstanceDetailRecord | undefined
  getResolvedDeviceId: () => string
  getProjectId?: () => string
  getSessionEpoch?: () => number
  getVisibleTabs: () => DeviceAgentVisibleTab[]
  hasTab: (tabKey: string) => boolean
  onNavigateTab: (tabKey: string) => void
  referenceProviders: ComputedRef<AgentConversationReferenceProvider[]>
  composerAddActions: ComputedRef<AgentConversationComposerAction[]>
  t: DeviceDetailTranslateFn
}

type DeviceDetailAiStore = ReturnType<typeof useAIStore>
type DeviceDetailRuntime = ReturnType<typeof createDeviceDetailClientToolRuntime>
type AgentPhase = 'idle' | 'preparing' | 'querying' | 'ready'

/**
 * Agent 维护传统详情会话的阶段、参数引用和工具运行时。prepare 只登记设备占位，sync 只在本页详情已验收后查询。
 * 工具上下文和 Markdown 链接在执行时复核 active、owner、设备 ID 与 session epoch，旧闭包直接失效且不导航。
 * 停用仅释放 preparing/querying 且仍由本实例持有的会话，ready 会话保留给同设备 KeepAlive 恢复复用。
 * 作用域卸载取消订阅、销毁运行时并只释放仍归本实例的 AI 会话。
 */
const createAgentState = (options: UseDeviceInstanceDetailAgentOptions, aiStore: DeviceDetailAiStore,
                          knowledge?: DeviceDocumentAgent<DeviceClientToolContext>) => ({
  knowledge,
  options,
  aiStore,
  runtime: undefined as DeviceDetailRuntime | undefined,
  unsubscribeClientTools: (() => undefined) as () => void,
  clientToolsVersion: 0,
  pendingAgentParameters: undefined as Record<string, unknown> | undefined,
  activeMarkdownLinkHandler: undefined as AgentConversationMarkdownLinkHandler | undefined,
  boundDeviceId: '',
  boundSessionEpoch: -1,
  phase: 'idle' as AgentPhase,
  agentQueryVersion: 0,
  queryInFlight: false,
  disposed: false,
  refreshParameters: undefined as (() => void) | undefined,
  linkHandler: (() => false) as AgentConversationMarkdownLinkHandler,
  currentOrigin: typeof window !== 'undefined' ? window.location.origin : '',
})

const createAgentGuards = (ctx: ReturnType<typeof createAgentState>) => {
  const getReadyDevice = ctx.options.getReadyDevice || ctx.options.getDevice
  const getSessionEpoch = ctx.options.getSessionEpoch || (() => 0)
  const destroyRuntime = () => {
    ctx.unsubscribeClientTools()
    ctx.unsubscribeClientTools = () => undefined
    ctx.runtime?.dispose()
    ctx.runtime = undefined
    ctx.clientToolsVersion = 0
  }
  const getReadyBoundDevice = () => {
    const device = getReadyDevice()
    if (!device || !ctx.boundDeviceId || String(device.id || '') !== ctx.boundDeviceId
      || ctx.options.getResolvedDeviceId() !== ctx.boundDeviceId || getSessionEpoch() !== ctx.boundSessionEpoch) return undefined
    return device
  }
  const getGuardedDevice = (): DeviceInstanceDetailRecord => {
    if (ctx.disposed || !ctx.options.enabled() || !ctx.options.isActive() || !getReadyBoundDevice()) {
      throw new DOMException('Device detail agent context expired', 'AbortError')
    }
    return getReadyBoundDevice() || {}
  }
  const makeLinkHandler = (deviceId: string, sessionEpoch: number): AgentConversationMarkdownLinkHandler => {
    const handler: AgentConversationMarkdownLinkHandler = (payload) => {
      const { href, event } = payload
      const current = getReadyDevice()
      if (ctx.disposed || !ctx.options.enabled() || !ctx.options.isActive() || ctx.activeMarkdownLinkHandler !== handler
        || !ownsReady() || !current || String(current.id || '') !== deviceId
        || ctx.options.getResolvedDeviceId() !== deviceId || getSessionEpoch() !== sessionEpoch) return false
      if (ctx.knowledge?.markdownLinkHandler(payload)) {
        event.preventDefault()
        return true
      }
      const visibleTabs = ctx.options.getVisibleTabs()
      const targetTab = resolveDeviceAgentLinkTab(href, visibleTabs, ctx.currentOrigin)
      if (!targetTab) return false
      if (!ctx.options.hasTab(targetTab)) return isDeviceAgentTabLink(href, visibleTabs, ctx.currentOrigin)
      event.preventDefault()
      ctx.options.onNavigateTab(targetTab)
      return true
    }
    return handler
  }
  const ensureRuntime = () => {
    if (!ctx.runtime && ctx.options.enabled()) {
      ctx.runtime = createDeviceDetailClientToolRuntime(getGuardedDevice, ctx.options.t, ctx.knowledge?.tools)
      ctx.clientToolsVersion = ctx.runtime.clientToolsVersion
      ctx.unsubscribeClientTools = ctx.runtime.subscribeClientTools(version => {
        ctx.clientToolsVersion = version
        ctx.refreshParameters?.()
      })
    }
    return ctx.runtime
  }
  const isStoreClientActive = () => {
    const storeRecord = ctx.aiStore as unknown as Record<string, unknown>
    if ('activeClientId' in storeRecord || 'pendingClientId' in storeRecord) {
      return ctx.aiStore.activeClientId === DEVICE_DETAIL_AGENT_CLIENT_ID
        && !ctx.aiStore.pendingClientId && ctx.aiStore.agentList.length > 0
    }
    const list = Array.isArray(storeRecord.agentList) ? storeRecord.agentList : []
    const parameters = storeRecord.parameters as Record<string, unknown> | undefined
    return list.length > 0 && parameters?.deviceId === ctx.boundDeviceId
  }
  const ownsPending = () => {
    if (!ctx.pendingAgentParameters || ctx.aiStore.parameters !== ctx.pendingAgentParameters) return false
    if (!('pendingClientId' in (ctx.aiStore as unknown as Record<string, unknown>))) return true
    return ctx.aiStore.pendingClientId === DEVICE_DETAIL_AGENT_CLIENT_ID
      || (ctx.queryInFlight && ctx.aiStore.activeClientId === DEVICE_DETAIL_AGENT_CLIENT_ID)
  }
  const ownsReady = () => ctx.phase === 'ready' && ctx.activeMarkdownLinkHandler !== undefined
    && ctx.aiStore.parameters?.markdownLinkHandler === ctx.activeMarkdownLinkHandler
    && ctx.aiStore.parameters?.deviceId === ctx.boundDeviceId && isStoreClientActive()
    && Boolean(getReadyBoundDevice())
  return {
    getReadyDevice, getSessionEpoch, getReadyBoundDevice, getGuardedDevice, makeLinkHandler, ensureRuntime,
    destroyRuntime, isStoreClientActive, ownsPending, ownsReady,
    ownsAgentConversation: () => ownsPending() || ownsReady(),
    ownsReleasedConversation: () => ownsPending() || ownsReady()
      || (ctx.pendingAgentParameters !== undefined && ctx.aiStore.parameters === ctx.pendingAgentParameters)
      || (ctx.activeMarkdownLinkHandler !== undefined && ctx.aiStore.parameters?.markdownLinkHandler === ctx.activeMarkdownLinkHandler),
  }
}

const createAgentCore = (
  ctx: ReturnType<typeof createAgentState>,
  guards: ReturnType<typeof createAgentGuards>,
) => {
  const buildParameters = (markdownLinkHandler = ctx.activeMarkdownLinkHandler): Record<string, unknown> | undefined => {
    const current = ctx.options.getDevice() || {}
    const currentRuntime = guards.ensureRuntime()
    if (!currentRuntime) return undefined
    const deviceId = String(current.id || ctx.options.getResolvedDeviceId() || '').trim()
    if (!deviceId) return undefined
    const parameters = buildDeviceDetailAgentParametersSnapshot({
      deviceId, deviceName: current.name, isEdgeSupported: isEdgeDiagnosisAccessProvider(current.accessProvider),
      visibleTabs: ctx.options.getVisibleTabs(), stateValue: current.state?.value,
      clientTools: currentRuntime.clientTools, clientToolsVersion: ctx.clientToolsVersion,
      clientToolRuntime: currentRuntime, referenceProviders: ctx.options.referenceProviders.value,
      composerAddActions: ctx.options.composerAddActions.value, markdownLinkHandler, t: ctx.options.t,
    })
    if (!parameters) return undefined
    return { ...parameters, projectId: ctx.options.getProjectId?.(),
      systemPrompt: [parameters.systemPrompt, ctx.knowledge?.systemPrompt].filter(Boolean).join('\n'),
    }
  }
  const prepare = (deviceId?: string) => {
    if (ctx.disposed || !ctx.options.enabled() || !ctx.options.isActive()) return
    const id = String(deviceId || '').trim()
    if (!id) {
      ctx.phase = 'idle'
      ctx.pendingAgentParameters = undefined
      return
    }
    ctx.boundDeviceId = id
    ctx.boundSessionEpoch = guards.getSessionEpoch()
    ctx.activeMarkdownLinkHandler = undefined
    ctx.phase = 'preparing'
    ctx.aiStore.prepareAgentConversation(DEVICE_DETAIL_AGENT_CLIENT_ID, {
      deviceId: id, subjectType: DEVICE_AGENT_SUBJECT_TYPE, subjectId: id,
    })
    ctx.pendingAgentParameters = ctx.aiStore.parameters as Record<string, unknown>
  }
  const refreshParameters = () => {
    if (ctx.disposed || !ctx.options.enabled() || !ctx.options.isActive() || !guards.ownsAgentConversation()) return
    if (ctx.phase === 'preparing') {
      if (!ctx.aiStore.agentList.length) return
      const parameters = buildParameters(undefined)
      if (!parameters || ctx.aiStore.parameters?.deviceId !== ctx.boundDeviceId) return
      const { markdownLinkHandler: _ignored, ...withoutLinkHandler } = parameters
      ctx.aiStore.parameters = { ...ctx.aiStore.parameters, ...withoutLinkHandler }
      ctx.pendingAgentParameters = ctx.aiStore.parameters as Record<string, unknown>
      return
    }
    if (ctx.phase !== 'ready' || !guards.ownsReady()) return
    const parameters = buildParameters(ctx.activeMarkdownLinkHandler)
    if (!parameters || ctx.aiStore.parameters?.deviceId !== ctx.boundDeviceId) return
    ctx.aiStore.parameters = { ...ctx.aiStore.parameters, ...parameters }
  }
  ctx.refreshParameters = refreshParameters
  const sync = () => {
    if (ctx.disposed || !ctx.options.enabled() || !ctx.options.isActive()) return
    const ready = guards.getReadyDevice()
    const id = String(ready?.id || '')
    if (!ready || !id || id !== ctx.options.getResolvedDeviceId()) return
    if (!guards.ownsPending() && ctx.phase !== 'preparing' && !guards.ownsReady()) return
    ctx.boundDeviceId = id
    ctx.boundSessionEpoch = guards.getSessionEpoch()
    ctx.linkHandler = guards.makeLinkHandler(ctx.boundDeviceId, ctx.boundSessionEpoch)
    ctx.activeMarkdownLinkHandler = ctx.linkHandler
    const parameters = buildParameters(ctx.linkHandler)
    if (!parameters) return
    const version = ++ctx.agentQueryVersion
    ctx.phase = 'querying'
    ctx.queryInFlight = true
    let query: Promise<unknown>
    try {
      query = Promise.resolve(ctx.aiStore.queryAgent(DEVICE_DETAIL_AGENT_CLIENT_ID, parameters))
      if (ctx.aiStore.parameters?.markdownLinkHandler === ctx.activeMarkdownLinkHandler) {
        ctx.pendingAgentParameters = undefined
        ctx.phase = 'ready'
        ctx.queryInFlight = false
      } else {
        ctx.pendingAgentParameters = ctx.aiStore.parameters as Record<string, unknown>
      }
    } catch (reason) {
      ctx.queryInFlight = false
      ctx.phase = 'idle'
      ctx.pendingAgentParameters = undefined
      throw reason
    }
    void query.then(() => {
      if (version !== ctx.agentQueryVersion || ctx.disposed || !ctx.options.isActive()) return
      if (guards.getReadyDevice()?.id !== ctx.boundDeviceId
        || guards.getSessionEpoch() !== ctx.boundSessionEpoch
        || ctx.aiStore.parameters?.markdownLinkHandler !== ctx.activeMarkdownLinkHandler) {
        ctx.phase = 'idle'
        ctx.pendingAgentParameters = undefined
        return
      }
      ctx.phase = 'ready'
      ctx.pendingAgentParameters = undefined
      refreshParameters()
    }).catch(() => {
      if (version === ctx.agentQueryVersion) {
        ctx.phase = 'idle'
        ctx.pendingAgentParameters = undefined
      }
    }).finally(() => {
      if (version === ctx.agentQueryVersion) ctx.queryInFlight = false
    })
  }
  return { prepare, sync, refreshParameters }
}

const createAgentLifecycle = (
  ctx: ReturnType<typeof createAgentState>,
  guards: ReturnType<typeof createAgentGuards>,
  core: ReturnType<typeof createAgentCore>,
) => {
  const pause = () => {
    ctx.agentQueryVersion += 1
    if (ctx.options.enabled() && (ctx.phase === 'preparing' || ctx.phase === 'querying') && guards.ownsPending()) {
      ctx.queryInFlight = false
      ctx.aiStore.releaseAgentConversation(DEVICE_DETAIL_AGENT_CLIENT_ID)
      ctx.pendingAgentParameters = undefined
      ctx.activeMarkdownLinkHandler = undefined
      ctx.phase = 'idle'
    }
  }
  const resume = () => {
    if (ctx.disposed || !ctx.options.enabled() || !ctx.options.isActive()) return
    const ready = guards.getReadyDevice()
    const id = String(ready?.id || '')
    if (!ready || !id || id !== ctx.options.getResolvedDeviceId()) return
    if (ctx.phase === 'ready' && guards.isStoreClientActive() && guards.ownsReady() && ctx.aiStore.parameters?.deviceId === id) {
      core.refreshParameters()
      return
    }
    core.prepare(id)
    core.sync()
  }
  const releaseIfOwned = () => {
    if (ctx.disposed || !guards.ownsReleasedConversation()) return
    ctx.aiStore.releaseAgentConversation(DEVICE_DETAIL_AGENT_CLIENT_ID)
    ctx.pendingAgentParameters = undefined
    ctx.activeMarkdownLinkHandler = undefined
    ctx.phase = 'idle'
  }
  const handleEnabledChange = (nextEnabled: boolean) => {
    if (ctx.disposed) return
    if (!nextEnabled) {
      ctx.agentQueryVersion += 1
      ctx.queryInFlight = false
      releaseIfOwned()
      guards.destroyRuntime()
      return
    }
    if (!ctx.options.isActive()) return
    const resolvedId = ctx.options.getResolvedDeviceId()
    if (!resolvedId) return
    core.prepare(resolvedId)
    if (guards.getReadyDevice()?.id === resolvedId) core.sync()
  }
  const dispose = () => {
    if (ctx.disposed) return
    ctx.disposed = true
    ctx.agentQueryVersion += 1
    ctx.queryInFlight = false
    const ownsConversation = guards.ownsReleasedConversation()
    guards.destroyRuntime()
    if (ownsConversation) ctx.aiStore.releaseAgentConversation(DEVICE_DETAIL_AGENT_CLIENT_ID)
    ctx.pendingAgentParameters = undefined
    ctx.activeMarkdownLinkHandler = undefined
    ctx.phase = 'idle'
  }
  return { pause, resume, releaseIfOwned, handleEnabledChange, dispose }
}

export function useDeviceInstanceDetailAgent(options: UseDeviceInstanceDetailAgentOptions) {
  const useKnowledge = deviceDocumentAgentExtension<DeviceClientToolContext>()
  const knowledge = useKnowledge?.(() => ({
    scopeKey: options.getProjectId?.(),
    contextObject: { type: 'device', id: options.enabled() && options.isActive() ? options.getResolvedDeviceId() : '' },
    libraryIds: [deviceDocumentLibraryId],
    resourcesOnly: true,
  }))
  const ctx = createAgentState(options, useAIStore(), knowledge)
  const guards = createAgentGuards(ctx)
  const core = createAgentCore(ctx, guards)
  const lifecycle = createAgentLifecycle(ctx, guards, core)
  if (options.enabled()) {
    guards.ensureRuntime()
    const id = options.getResolvedDeviceId()
    if (id) core.prepare(id)
  }
  onScopeDispose(lifecycle.dispose)
  return { ...core, ...lifecycle, KnowledgePanels: knowledge?.Panels }
}
