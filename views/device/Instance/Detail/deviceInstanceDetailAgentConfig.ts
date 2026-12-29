import type {
  AgentConversationComposerAction,
  AgentConversationMarkdownLinkHandler,
  AgentConversationReferenceProvider,
  AgentConversationWorkflowGuide,
} from '@jetlinks-web-core/layout/components/AiChat/agentConversationContracts'
import type { AiClientToolRuntime } from '@jetlinks-web-core/layout/components/AiChat/clientTools'
import {
  buildEdgeDiagnosisClientToolsDescription,
  createEdgeDiagnosisWorkflowGuides,
  isEdgeDiagnosisToolId,
} from './agentDiagnosisManual'
import { DEVICE_DETAIL_AGENT_BUILTIN_PARAMETERS } from '../../list/agent/deviceDetailAgent.parameters'

/**
 * 设备详情 AI 配置纯工厂。输入由宿主 Hook 提供，输出只包含会话参数、提示词、页签链接和工具快照。
 * 翻译函数由调用方注入，避免本模块触碰 Vue、Store、组件、DOM 或全局 Locale。边端扩展只在
 * isEdgeSupported 为真时追加诊断指南并保留工具，空工具列表直接返回以兼容无运行时的独立测试。未知工具字段只作透传，不参与路由判断。
 */

export const DEVICE_DETAIL_AGENT_CLIENT_ID = 'deviceDetailChat'
export const DEVICE_AGENT_SUBJECT_TYPE = 'device'

export type DeviceDetailTranslateFn = (key: string, params?: Record<string, unknown>) => string

export interface DeviceAgentVisibleTab {
  key: string
  label: string
}

export interface DeviceAgentClientToolLike {
  id?: string
  name?: string
  [key: string]: unknown
}

export interface DeviceDetailAgentParametersSnapshotOptions {
  deviceId?: string
  deviceName?: string
  t?: DeviceDetailTranslateFn
  isEdgeSupported: boolean
  visibleTabs?: readonly DeviceAgentVisibleTab[]
  stateValue?: string
  clientTools?: readonly DeviceAgentClientToolLike[]
  clientToolsVersion: number
  clientToolRuntime: Pick<AiClientToolRuntime, 'handleClientToolCall' | 'clientToolsName'>
  referenceProviders?: AgentConversationReferenceProvider[]
  composerAddActions?: AgentConversationComposerAction[]
  markdownLinkHandler?: AgentConversationMarkdownLinkHandler
  conversationTitle?: string
  bubbleTooltip?: string
}

// 基础系统提示与工作流只使用注入翻译函数生成，不缓存跨请求状态。
export const createDeviceDetailAgentSystemPromptLines = (t: DeviceDetailTranslateFn): string[] => [
  t('DeviceDetail.agent.systemPrompt.0'),
  t('DeviceDetail.agent.systemPrompt.1'),
  t('DeviceDetail.agent.systemPrompt.2'),
  t('DeviceDetail.agent.systemPrompt.3'),
  t('DeviceDetail.agent.systemPrompt.4'),
]

const createTodayWorkflowGuide = (t: DeviceDetailTranslateFn): AgentConversationWorkflowGuide => ({
  id: 'device-today-operation',
  name: t('DeviceDetail.agentGuides.today.name'),
  description: t('DeviceDetail.agentGuides.today.description'),
  scenarios: [0, 1, 2, 3, 4].map(index => t(`DeviceDetail.agentGuides.today.scenarios.${index}`)),
  keywords: [0, 1, 2, 3, 4, 5, 6].map(index => t(`DeviceDetail.agentGuides.today.keywords.${index}`)),
  priority: 100,
  steps: [
    { title: t('DeviceDetail.agentGuides.today.steps.identify.title'), description: t('DeviceDetail.agentGuides.today.steps.identify.description'), capability: 'subject.schema.search', evidence: 'subject-property-id' },
    { title: t('DeviceDetail.agentGuides.today.steps.alarmRecords.title'), tools: ['device_alarm_records_query'], inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.today') } },
    { title: t('DeviceDetail.agentGuides.today.steps.alarmHistory.title'), tools: ['device_alarm_history_summary'], inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.today') } },
    { title: t('DeviceDetail.agentGuides.today.steps.onlineOffline.title'), tools: ['device_online_offline_summary'], inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.today'), type: 'both' } },
    { title: t('DeviceDetail.agentGuides.today.steps.latestProperties.title'), description: t('DeviceDetail.agentGuides.today.steps.latestProperties.description'), capability: 'subject.property.latest', evidence: 'property-snapshot' },
    { title: t('DeviceDetail.agentGuides.today.steps.trend.title'), description: t('DeviceDetail.agentGuides.today.steps.trend.description'), capability: 'subject.property.aggregate', evidence: 'property-aggregate', inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.today'), interval: '1h' }, required: true },
  ],
  output: [0, 1, 2, 3].map(index => t(`DeviceDetail.agentGuides.today.output.${index}`)),
  notes: [t('DeviceDetail.agentGuides.today.notes.0')],
})

const createOfflineWorkflowGuide = (t: DeviceDetailTranslateFn): AgentConversationWorkflowGuide => ({
  id: 'device-offline-diagnosis',
  name: t('DeviceDetail.agentGuides.offline.name'),
  description: t('DeviceDetail.agentGuides.offline.description'),
  scenarios: [0, 1, 2, 3, 4].map(index => t(`DeviceDetail.agentGuides.offline.scenarios.${index}`)),
  keywords: [0, 1, 2, 3, 4, 5].map(index => t(`DeviceDetail.agentGuides.offline.keywords.${index}`)),
  priority: 90,
  steps: [
    { title: t('DeviceDetail.agentGuides.offline.steps.access.title'), tools: ['device_access_summary'] },
    { title: t('DeviceDetail.agentGuides.offline.steps.onlineOffline.title'), tools: ['device_online_offline_summary'], inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.recent24h'), type: 'both' } },
    { title: t('DeviceDetail.agentGuides.offline.steps.logs.title'), tools: ['device_logs_summary'], inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.recent24h') } },
    { title: t('DeviceDetail.agentGuides.offline.steps.alarms.title'), tools: ['device_alarm_records_query', 'device_alarm_history_summary'], inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.recent24h') } },
    { title: t('DeviceDetail.agentGuides.offline.steps.trace.title'), tools: ['device_trace_capture'], inputs: { action: 'start', seconds: t('DeviceDetail.agentGuides.inputs.secondsByScenario') }, tips: [t('DeviceDetail.agentGuides.offline.steps.trace.tips.0')] },
  ],
  output: [0, 1, 2, 3].map(index => t(`DeviceDetail.agentGuides.offline.output.${index}`)),
})

const createTraceWorkflowGuide = (t: DeviceDetailTranslateFn): AgentConversationWorkflowGuide => ({
  id: 'device-trace-diagnosis',
  name: t('DeviceDetail.agentGuides.trace.name'),
  description: t('DeviceDetail.agentGuides.trace.description'),
  scenarios: [0, 1, 2, 3, 4, 5, 6].map(index => t(`DeviceDetail.agentGuides.trace.scenarios.${index}`)),
  keywords: [...Array(8).keys()].map(index => t(`DeviceDetail.agentGuides.trace.keywords.${index}`)).concat('trace'),
  priority: 95,
  steps: [
    { title: t('DeviceDetail.agentGuides.trace.steps.start.title'), description: t('DeviceDetail.agentGuides.trace.steps.start.description'), tools: ['device_trace_capture'], inputs: { action: 'start', seconds: t('DeviceDetail.agentGuides.inputs.secondsByUserScenario'), maxEvents: t('DeviceDetail.agentGuides.inputs.maxEventsHighFrequency') } },
    { title: t('DeviceDetail.agentGuides.trace.steps.feedback.title'), description: t('DeviceDetail.agentGuides.trace.steps.feedback.description'), tools: ['device_function_invoke', 'device_access_summary'] },
    { title: t('DeviceDetail.agentGuides.trace.steps.summary.title'), description: t('DeviceDetail.agentGuides.trace.steps.summary.description'), tools: ['device_trace_capture'], inputs: { action: 'stop', taskId: t('DeviceDetail.agentGuides.inputs.startTaskId') } },
  ],
  output: [0, 1, 2, 3, 4].map(index => t(`DeviceDetail.agentGuides.trace.output.${index}`)),
  notes: [0, 1].map(index => t(`DeviceDetail.agentGuides.trace.notes.${index}`)),
})

const createBringOnlineWorkflowGuide = (t: DeviceDetailTranslateFn): AgentConversationWorkflowGuide => ({
  id: 'device-bring-online',
  name: t('DeviceDetail.agentGuides.bringOnline.name'),
  description: t('DeviceDetail.agentGuides.bringOnline.description'),
  scenarios: [0, 1, 2, 3, 4].map(index => t(`DeviceDetail.agentGuides.bringOnline.scenarios.${index}`)),
  keywords: [0, 1, 2, 3, 4, 5].map(index => t(`DeviceDetail.agentGuides.bringOnline.keywords.${index}`)),
  priority: 80,
  steps: [
    { title: t('DeviceDetail.agentGuides.bringOnline.steps.access.title'), tools: ['device_access_summary'] },
    { title: t('DeviceDetail.agentGuides.bringOnline.steps.docs.title'), tools: ['device_documents_query', 'device_document_reference'] },
    { title: t('DeviceDetail.agentGuides.bringOnline.steps.evidence.title'), tools: ['device_online_offline_summary', 'device_logs_summary'], inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.recent24h') } },
  ],
  output: [0, 1, 2].map(index => t(`DeviceDetail.agentGuides.bringOnline.output.${index}`)),
})

const createPropertyTrendWorkflowGuide = (t: DeviceDetailTranslateFn): AgentConversationWorkflowGuide => ({
  id: 'device-property-trend',
  name: t('DeviceDetail.agentGuides.propertyTrend.name'),
  description: t('DeviceDetail.agentGuides.propertyTrend.description'),
  scenarios: [0, 1, 2, 3].map(index => t(`DeviceDetail.agentGuides.propertyTrend.scenarios.${index}`)),
  keywords: [0, 1, 2, 3, 4, 5].map(index => t(`DeviceDetail.agentGuides.propertyTrend.keywords.${index}`)),
  priority: 70,
  steps: [
    { title: t('DeviceDetail.agentGuides.propertyTrend.steps.identify.title'), capability: 'subject.schema.search', evidence: 'subject-property-id' },
    { title: t('DeviceDetail.agentGuides.propertyTrend.steps.latest.title'), capability: 'subject.property.latest', evidence: 'property-snapshot' },
    { title: t('DeviceDetail.agentGuides.propertyTrend.steps.aggregate.title'), description: t('DeviceDetail.agentGuides.propertyTrend.steps.aggregate.description'), capability: 'subject.property.aggregate', evidence: 'property-aggregate', inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.userTimeRangeOrToday') }, required: true },
  ],
  output: [0, 1, 2, 3].map(index => t(`DeviceDetail.agentGuides.propertyTrend.output.${index}`)),
})

const createAlarmWorkflowGuide = (t: DeviceDetailTranslateFn): AgentConversationWorkflowGuide => ({
  id: 'device-alarm-diagnosis',
  name: t('DeviceDetail.agentGuides.alarm.name'),
  description: t('DeviceDetail.agentGuides.alarm.description'),
  scenarios: [0, 1, 2, 3, 4, 5, 6].map(index => t(`DeviceDetail.agentGuides.alarm.scenarios.${index}`)),
  keywords: [0, 1, 2, 3].map(index => t(`DeviceDetail.agentGuides.alarm.keywords.${index}`)).concat('warning'),
  priority: 75,
  steps: [
    { title: t('DeviceDetail.agentGuides.alarm.steps.records.title'), tools: ['device_alarm_records_query'], inputs: { timeRange: t('DeviceDetail.agentGuides.inputs.userTimeRangeOrToday') } },
    { title: t('DeviceDetail.agentGuides.alarm.steps.history.title'), tools: ['device_alarm_history_summary'], inputs: { timeRange: 'same-as-alarm-query' } },
    { title: t('DeviceDetail.agentGuides.alarm.steps.evidence.title'), tools: ['device_logs_summary', 'device_online_offline_summary'], inputs: { timeRange: 'same-as-alarm-query' } },
    { title: t('DeviceDetail.agentGuides.alarm.steps.properties.title'), tools: ['device_metadata_search', 'device_property_history_summary', 'device_event_history_query'] },
  ],
  output: [0, 1, 2, 3, 4].map(index => t(`DeviceDetail.agentGuides.alarm.output.${index}`)),
  notes: [t('DeviceDetail.agentGuides.alarm.notes.0')],
})

export const createDeviceDetailAgentWorkflowGuides = (t: DeviceDetailTranslateFn): AgentConversationWorkflowGuide[] => [
  createTodayWorkflowGuide(t),
  createOfflineWorkflowGuide(t),
  createTraceWorkflowGuide(t),
  createBringOnlineWorkflowGuide(t),
  createPropertyTrendWorkflowGuide(t),
  createAlarmWorkflowGuide(t),
]

// 页签别名归一化只负责识别目标，是否可见由调用方传入的 visibleTabs 决定。
export const DEVICE_AGENT_TAB_ALIASES: Readonly<Record<string, string>> = {
  info: 'Info', instanceinfo: 'Info', detail: 'Info', 详情: 'Info', 实例信息: 'Info',
  running: 'Running', status: 'Running', property: 'Running', properties: 'Running', 运行状态: 'Running', 属性: 'Running',
  metadata: 'Metadata', thingmodel: 'Metadata', 物模型: 'Metadata',
  function: 'Function', functions: 'Function', devicefunction: 'Function', 设备功能: 'Function',
  log: 'Log', logs: 'Log', 日志: 'Log', 日志管理: 'Log',
  alarm: 'AlarmRecord', alarms: 'AlarmRecord', alarmrecord: 'AlarmRecord', 告警: 'AlarmRecord', 告警记录: 'AlarmRecord',
  deviceaccess: 'Diagnose', access: 'Diagnose', diagnose: 'Diagnose', 设备接入: 'Diagnose',
  device_document: 'DeviceDocument', devicedocument: 'DeviceDocument', document: 'DeviceDocument', documents: 'DeviceDocument', 设备文档: 'DeviceDocument', 文档: 'DeviceDocument',
  devicerelationship: 'DeviceRelationship', relationship: 'DeviceRelationship', relation: 'DeviceRelationship', 设备关系: 'DeviceRelationship',
  invalid: 'Invalid', invaliddata: 'Invalid', 无效数据: 'Invalid',
  threshold: 'AlarmConfig', thresholdconfig: 'AlarmConfig', 阈值配置: 'AlarmConfig', alarmconfig: 'AlarmConfig', propertyrules: 'AlarmConfig', 规则配置: 'AlarmConfig',
  dashboard: 'Dashboard', 仪表盘: 'Dashboard', child: 'Child', childdevice: 'ChildDevice', 子设备: 'ChildDevice',
  parsing: 'Parsing', 数据解析: 'Parsing', metadatamap: 'MetadataMap', 物模型映射: 'MetadataMap',
  terminal: 'Terminal', 远程调试: 'Terminal', visionmodel: 'VisionModel', visionmodels: 'VisionModel', cvmodel: 'VisionModel', cvmodels: 'VisionModel', 视觉模型: 'VisionModel',
  shadow: 'Shadow', 设备影子: 'Shadow', firmware: 'Firmware', 远程升级: 'Firmware',
}

export const DEVICE_AGENT_KNOWN_TABS: ReadonlySet<string> = new Set(Object.values(DEVICE_AGENT_TAB_ALIASES))

export const normalizeDeviceAgentTabAliasKey = (value?: string): string => (
  String(value || '').trim().replace(/[\s_-]+/g, '').toLowerCase()
)

export const resolveDeviceAgentCurrentTabByLabel = (
  value: string | undefined,
  visibleTabs: readonly DeviceAgentVisibleTab[] = [],
): string => {
  const normalized = normalizeDeviceAgentTabAliasKey(value)
  if (!normalized) return ''
  return visibleTabs.find((item) => (
    normalizeDeviceAgentTabAliasKey(item.key) === normalized
      || normalizeDeviceAgentTabAliasKey(item.label) === normalized
  ))?.key || ''
}

export const normalizeDeviceAgentTabKey = (
  value?: string,
  visibleTabs: readonly DeviceAgentVisibleTab[] = [],
): string => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  const normalized = normalizeDeviceAgentTabAliasKey(raw)
  return DEVICE_AGENT_TAB_ALIASES[normalized] || resolveDeviceAgentCurrentTabByLabel(raw, visibleTabs) || raw
}

export const buildDeviceDetailAgentTabPrompt = (
  visibleTabs: readonly DeviceAgentVisibleTab[],
  t: DeviceDetailTranslateFn,
): string => {
  const links = visibleTabs
    .map((item) => `[${item.label}](#tab=${encodeURIComponent(item.key)})`)
    .join('、')
  return links
    ? t('DeviceDetail.agent.tabPrompt.visible', { links })
    : t('DeviceDetail.agent.tabPrompt.empty')
}

export const buildDeviceDetailAgentSystemPrompt = (options: {
  isEdgeSupported: boolean
  visibleTabs: readonly DeviceAgentVisibleTab[]
  t: DeviceDetailTranslateFn
}): string => {
  const lines = [...createDeviceDetailAgentSystemPromptLines(options.t)]
  lines.splice(
    lines.length - 1,
    0,
    options.t(options.isEdgeSupported
      ? 'DeviceDetail.agent.systemPrompt.edgeSupported'
      : 'DeviceDetail.agent.systemPrompt.edgeUnsupported'),
  )
  lines.splice(lines.length - 1, 0, buildDeviceDetailAgentTabPrompt(options.visibleTabs, options.t))
  return lines.join('\n')
}

export const getDeviceDetailWorkflowGuides = (
  isEdgeSupported: boolean,
  t: DeviceDetailTranslateFn,
): AgentConversationWorkflowGuide[] => (
  isEdgeSupported
    ? [...createDeviceDetailAgentWorkflowGuides(t), ...createEdgeDiagnosisWorkflowGuides(t)]
    : createDeviceDetailAgentWorkflowGuides(t)
)

export const filterDeviceDetailClientTools = <T extends DeviceAgentClientToolLike>(
  tools: readonly T[] | undefined,
  isEdgeSupported: boolean,
): T[] => {
  if (!tools?.length) return []
  const withoutLegacy = tools.filter((tool) => {
    const toolId = String(tool.id || tool.name || '')
    return !toolId.startsWith('edge_remote_file_')
  })
  if (isEdgeSupported || !withoutLegacy.length) return [...withoutLegacy]
  return withoutLegacy.filter((tool) => !isEdgeDiagnosisToolId(String(tool.id || tool.name || '')))
}

export const buildDeviceDetailClientToolsDescription = (
  isEdgeSupported: boolean,
  t: DeviceDetailTranslateFn,
): string => [
  t('DeviceDetail.agentTools.description.0'),
  buildEdgeDiagnosisClientToolsDescription(isEdgeSupported, t),
  t('DeviceDetail.agentTools.description.1'),
  t('DeviceDetail.agentTools.description.2'),
  t('DeviceDetail.agentTools.description.3'),
].join('\n')

// 提示示例按设备状态选择，边端设备优先走 edgeOnline/edgeOffline/edgeDefault。
export const DEVICE_DETAIL_AGENT_PROMPT_CONFIGS = {
  edgeOnline: {
    opening: 'DeviceDetail.agent.opening.edgeOnline',
    prompts: ['DeviceDetail.agent.prompt.edge.online.health', 'DeviceDetail.agent.prompt.edge.online.connection', 'DeviceDetail.agent.prompt.edge.online.logs'],
  },
  edgeOffline: {
    opening: 'DeviceDetail.agent.opening.edgeOffline',
    prompts: ['DeviceDetail.agent.prompt.edge.offline.reason', 'DeviceDetail.agent.prompt.edge.offline.connection', 'DeviceDetail.agent.prompt.edge.offline.logs'],
  },
  edgeDefault: {
    opening: 'DeviceDetail.agent.opening.edgeDefault',
    prompts: ['DeviceDetail.agent.prompt.edge.default.health', 'DeviceDetail.agent.prompt.edge.default.backlog', 'DeviceDetail.agent.prompt.edge.default.logs'],
  },
  online: {
    opening: 'DeviceDetail.agent.opening.online',
    prompts: ['DeviceDetail.agent.prompt.online.todayStatus', 'DeviceDetail.agent.prompt.online.alarm', 'DeviceDetail.agent.prompt.online.propertyTrend'],
  },
  offline: {
    opening: 'DeviceDetail.agent.opening.offline',
    prompts: ['DeviceDetail.agent.prompt.offline.bringOnline', 'DeviceDetail.agent.prompt.offline.reason', 'DeviceDetail.agent.prompt.offline.history'],
  },
  notActive: {
    opening: 'DeviceDetail.agent.opening.notActive',
    prompts: ['DeviceDetail.agent.prompt.notActive.activate', 'DeviceDetail.agent.prompt.notActive.accessConfig', 'DeviceDetail.agent.prompt.notActive.firstOnline'],
  },
  default: {
    opening: 'DeviceDetail.agent.opening.default',
    prompts: ['DeviceDetail.agent.prompt.default.status', 'DeviceDetail.agent.prompt.default.alarm', 'DeviceDetail.agent.prompt.default.accessConfig'],
  },
} as const

export type DeviceDetailAgentPromptConfig = typeof DEVICE_DETAIL_AGENT_PROMPT_CONFIGS[keyof typeof DEVICE_DETAIL_AGENT_PROMPT_CONFIGS]

export const getDeviceDetailAgentPromptConfig = (
  stateValue: string | undefined,
  isEdgeSupported: boolean,
): DeviceDetailAgentPromptConfig => {
  const state = String(stateValue || '')
  if (isEdgeSupported) {
    if (state === 'online') return DEVICE_DETAIL_AGENT_PROMPT_CONFIGS.edgeOnline
    if (state === 'offline') return DEVICE_DETAIL_AGENT_PROMPT_CONFIGS.edgeOffline
    return DEVICE_DETAIL_AGENT_PROMPT_CONFIGS.edgeDefault
  }
  if (state === 'online' || state === 'offline' || state === 'notActive') {
    return DEVICE_DETAIL_AGENT_PROMPT_CONFIGS[state]
  }
  return DEVICE_DETAIL_AGENT_PROMPT_CONFIGS.default
}

export const buildDeviceDetailAgentOpeningStatement = (
  stateValue: string | undefined,
  isEdgeSupported: boolean,
  t: DeviceDetailTranslateFn,
): string => t(getDeviceDetailAgentPromptConfig(stateValue, isEdgeSupported).opening)

export const buildDeviceDetailAgentPromptExamples = (
  stateValue: string | undefined,
  isEdgeSupported: boolean,
  t: DeviceDetailTranslateFn,
): string[] => getDeviceDetailAgentPromptConfig(stateValue, isEdgeSupported).prompts.map((key) => t(key))

// 链接解析支持 hash、同源 URL、tab://、jetlinks:// 和裸别名，跨源 URL 必须返回空。
export const resolveDeviceAgentLinkTab = (
  href: string,
  visibleTabs: readonly DeviceAgentVisibleTab[] = [],
  currentOrigin = '',
): string => {
  const raw = String(href || '').trim()
  if (!raw) return ''
  if (raw.startsWith('#')) {
    const fragment = raw.slice(1)
    const params = new URLSearchParams(fragment.includes('=') ? fragment : `tab=${fragment}`)
    return normalizeDeviceAgentTabKey(params.get('tab') || params.get('deviceTab') || fragment, visibleTabs)
  }
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw)
      if (currentOrigin && url.origin === currentOrigin && url.hash) {
        return resolveDeviceAgentLinkTab(url.hash, visibleTabs, currentOrigin)
      }
    } catch {
      return ''
    }
    return ''
  }
  if (/^tab:\/\//i.test(raw)) {
    return normalizeDeviceAgentTabKey(raw.replace(/^tab:\/\//i, '').split(/[?#]/)[0], visibleTabs)
  }
  const match = raw.match(/^jetlinks:\/\/device-detail\/tab\/([^?#]+)/i)
  if (match?.[1]) {
    try {
      return normalizeDeviceAgentTabKey(decodeURIComponent(match[1]), visibleTabs)
    } catch {
      return normalizeDeviceAgentTabKey(match[1], visibleTabs)
    }
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    const tabKey = normalizeDeviceAgentTabKey(raw, visibleTabs)
    if (visibleTabs.some((item) => item.key === tabKey) || DEVICE_AGENT_KNOWN_TABS.has(tabKey)) return tabKey
  }
  return ''
}

export const isDeviceAgentTabLink = (
  href: string,
  visibleTabs: readonly DeviceAgentVisibleTab[] = [],
  currentOrigin = '',
): boolean => {
  const raw = String(href || '').trim()
  if (/^tab:\/\//i.test(raw) || /^jetlinks:\/\/device-detail\/tab\//i.test(raw)) return true
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw)
      if (!currentOrigin || url.origin !== currentOrigin || !url.hash) return false
      return isDeviceAgentTabLink(url.hash, visibleTabs, currentOrigin)
    } catch {
      return false
    }
  }
  if (!raw.startsWith('#')) {
    const tabKey = normalizeDeviceAgentTabKey(raw, visibleTabs)
    return visibleTabs.some((item) => item.key === tabKey)
  }
  const fragment = raw.slice(1)
  if (fragment.includes('=')) {
    const params = new URLSearchParams(fragment)
    const tabKey = normalizeDeviceAgentTabKey(params.get('tab') || params.get('deviceTab') || '', visibleTabs)
    return !!tabKey && visibleTabs.some((item) => item.key === tabKey)
  }
  const tabKey = normalizeDeviceAgentTabKey(fragment, visibleTabs)
  return visibleTabs.some((item) => item.key === tabKey)
}

// 快照是一次性装配结果，deviceId 缺失时不发布任何参数，运行时对象由宿主负责释放。
export const buildDeviceDetailAgentParametersSnapshot = (
  options: DeviceDetailAgentParametersSnapshotOptions,
): Record<string, unknown> | undefined => {
  const deviceId = String(options.deviceId || '').trim()
  if (!deviceId) return undefined
  const visibleTabs = options.visibleTabs || []
  const stateValue = options.stateValue
  const t: DeviceDetailTranslateFn = options.t || ((key) => key)
  return {
    ...DEVICE_DETAIL_AGENT_BUILTIN_PARAMETERS,
    deviceId,
    subjectType: DEVICE_AGENT_SUBJECT_TYPE,
    subjectId: deviceId,
    clientTools: filterDeviceDetailClientTools(options.clientTools, options.isEdgeSupported),
    clientToolsVersion: options.clientToolsVersion,
    clientToolHandler: options.clientToolRuntime.handleClientToolCall,
    clientToolsName: options.clientToolRuntime.clientToolsName,
    clientToolsDescription: buildDeviceDetailClientToolsDescription(options.isEdgeSupported, t),
    workflowGuides: getDeviceDetailWorkflowGuides(options.isEdgeSupported, t),
    referenceProviders: options.referenceProviders || [],
    composerAddActions: options.composerAddActions || [],
    markdownLinkHandler: options.markdownLinkHandler,
    systemPrompt: buildDeviceDetailAgentSystemPrompt({ isEdgeSupported: options.isEdgeSupported, visibleTabs, t }),
    openingStatement: buildDeviceDetailAgentOpeningStatement(stateValue, options.isEdgeSupported, t),
    promptExamples: buildDeviceDetailAgentPromptExamples(stateValue, options.isEdgeSupported, t),
    conversationTitle: options.conversationTitle || t('DeviceDetail.agent.conversationTitle'),
    bubbleIcon: 'HddOutlined',
    bubbleIconBadge: 'MessageOutlined',
    bubbleClassName: 'ai-float-btn-wrapper--device-agent',
    bubbleTooltip: options.bubbleTooltip || t('DeviceDetail.agent.bubbleTooltip'),
    ...(options.deviceName ? { deviceName: options.deviceName, subjectName: options.deviceName } : {}),
  }
}


export { DEVICE_DETAIL_AGENT_BUILTIN_PARAMETERS }
