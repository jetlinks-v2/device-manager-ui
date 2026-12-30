/**
 * 只转换调用方传入的设备、物模型和快照，不持有会话，也不读取路由或 Store。
 * 字段缺失时由调用方提供本地化文案。原始值与展示值分开，0、false 和空串均可表示一次真实上报。
 */
import type {
  IotDevice,
  IotDeviceCommandCategory,
  IotDeviceCommandDefinition,
  IotDeviceCommandParam,
  IotDeviceCommandParamType,
  IotDeviceRule,
  IotDeviceRuleStatusCode,
  IotTelemetryPoint,
} from '../types'
import type { DeviceMetadata } from '@device-manager-ui/types/Product'
import type { DeviceTemplate } from '../services/device-library/types'
import type { DevicePropertyValue } from '../services/iotDeviceDetailReal.service'
import type { RealtimeEventRow, RealtimePropertyRow } from '../components/device-detail/iotDeviceDetail.types'
import type { DeviceInstance } from '@device-manager-ui/views/device/Instance/typings'
import { isKeyMetricProperty } from '@device-manager-ui/utils/deviceThingModel'

// managementRecords 的默认文案依赖浏览器语言初始化。这里仅复用信封与时间语义，文案由调用者显式提供。
function extractListRows(result: unknown): unknown[] {
  if (Array.isArray(result)) return result
  const envelope = fields(result)
  for (const key of ['data', 'records', 'result']) {
    const rows = envelope?.[key]
    if (Array.isArray(rows)) return rows
  }
  return []
}

function formatTimestamp(value: unknown, fallback: string): string {
  if (value === undefined || value === null || value === '') return fallback
  const date = new Date(typeof value === 'number' ? value : String(value))
  if (Number.isNaN(date.getTime())) return String(value)
  const pad = (input: number) => String(input).padStart(2, '0')
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
  return day + ' ' + [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':')
}

/**
 * 兼容旧详情摘要的简写与完整提示。占位符不参与去重或计数，最近活动时间不替代属性上报时间。
 * 新版头部直接编辑绑定关系，无需为每个详情实例创建这五个计算属性。
 */
export function formatDeviceDetailSummary(
  device: Partial<Pick<IotDevice, 'areaBindings' | 'area' | 'groupBindings' | 'groupName' | 'lastSeen'>>,
  translate: (key: string, params?: Record<string, string | number>) => string,
) {
  const separator = translate('IotDeviceList.presentation.separator')
  function summarize(values: (string | undefined)[]) {
    const items = [...new Set(values.map(value => String(value ?? '').trim())
      .filter(value => value && !['--', '未分组', '未设置位置'].includes(value)))]
    const visible = items.slice(0, 2).join(separator) || translate('comm.table.empty')
    return {
      text: items.length > 2 ? translate('IotDeviceDetail.detail.moreItems', { value: visible, count: items.length }) : visible,
      full: items.join(separator) || visible,
    }
  }
  const region = summarize([...(device.areaBindings ?? []).map(item => item.area), device.area])
  const group = summarize([...(device.groupBindings ?? []).map(item => item.name), device.groupName])
  const lastSeen = device.lastSeen?.trim()
  return {
    regionText: region.text,
    regionFullText: region.full,
    businessGroupText: group.text,
    businessGroupFullText: group.full,
    lastSeenText: lastSeen && lastSeen !== '--' ? lastSeen : translate('IotDeviceDetail.detail.notReported'),
  }
}

/** 摘要中的空白文本用占位符，数值零和布尔假保留原意。 */
export function displayDeviceText(value: unknown) {
  return value == null || !String(value).trim() ? '--' : String(value)
}

export function formatDeviceTypeText(device: IotDevice | null, translate: (key: string) => string) {
  const value = device?.deviceTypeValue || device?.deviceType
  if (value === 'gateway' || value === 'childrenDevice' || value === 'device') {
    return translate('IotDeviceList.deviceType.' + value)
  }
  return displayDeviceText(device?.deviceType)
}

type Fields = Record<string, unknown>
function fields(value: unknown): Fields | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : undefined
}

function text(...values: unknown[]) {
  return values.find((value): value is string => typeof value === 'string' && value.length > 0)
}

/** 兼容字符串、值类型上的平铺单位和嵌套单位，未知对象不能显示成 [object Object]。 */
export function formatPropertyUnit(unit: unknown): string | undefined {
  if (typeof unit === 'string') return unit || undefined
  const source = fields(unit)
  if (!source) return
  const nested = fields(source.unit) ?? source
  return text(source.unitName, source.unitText, source.unitLabel, source.unit,
    nested.name, nested.text, nested.label, nested.symbol, nested.id)
}

export function normalizePropertyAccessTypes(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []
  return items.filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean)
}

export function serializeRealtimePropertyValue(value: unknown): string {
  if (value == null) return '--'
  if (typeof value !== 'object') return String(value)
  try {
    return JSON.stringify(value) ?? '--'
  } catch {
    // 循环引用等不可序列化的值不应中断其他属性的渲染。
    return '--'
  }
}

/** 同设备、同产品的回读只合并可比较的实时字段，其他定义及权限始终取自新响应。 */
export function mergeIncomingDeviceRealtime(incoming: IotDevice, previous: IotDevice | null,
  latestValues: Readonly<Record<string, DevicePropertyValue>>, afterStatusChange = false): IotDevice {
  if (!previous || previous.id !== incoming.id || previous.productKey !== incoming.productKey) return incoming
  const merged = { ...incoming }
  const seen = previous.lastSeenTimestamp, received = incoming.lastSeenTimestamp
  // 启停的回读状态以设备管理接口为准，连接推送的时间更新不代表新的启停操作。
  if (!afterStatusChange && typeof seen === 'number' && Number.isFinite(seen) && typeof received === 'number' && Number.isFinite(received) && seen > received) {
    const { status, connectionStatus, lastSeen, lastSeenTimestamp, onlineAt, offlineAt } = previous
    Object.assign(merged, { status, connectionStatus, lastSeen, lastSeenTimestamp, onlineAt, offlineAt })
  }
  const report = previous.lastReportAt
  if (typeof report === 'number' && Number.isFinite(report) && report > (incoming.lastReportAt ?? -Infinity)) merged.lastReportAt = report
  if (incoming.telemetry?.length) {
    merged.telemetry = incoming.telemetry.map(point => {
      const latest = latestValues[point.key]
      if (!latest || !Object.hasOwn(latest, 'value')) return point
      // 适配器用 -- 占位，设备级上报时间可能来自另一个点，不能据此丢掉该点最后一次有效读数。
      if (point.value !== '--' && (!Number.isFinite(latest.timestamp)
        || (latest.timestamp ?? -Infinity) < (incoming.lastReportAt ?? -Infinity))) return point
      return { ...point, value: serializeRealtimePropertyValue(latest.value), unit: undefined, status: 'normal',
        updatedAt: latest.timeString ?? formatTimestamp(latest.timestamp, point.updatedAt) }
    })
  }
  return merged
}

export function mapStatePayloadToStatus(payload: unknown): 'online' | 'offline' | 'disabled' | undefined {
  const source = fields(payload)
  const raw = fields(source?.value)?.type ?? source?.value ?? fields(source?.state)?.value ?? source?.state
  const value = String(raw ?? '').toLowerCase()
  if (value === 'online' || value === 'offline') return value
  if (value === 'disabled' || value === 'notactive') return 'disabled'
  return undefined
}

/** 精确命中优先，忽略大小写后只有唯一候选才能改名。未知键保留，缺键丢弃。 */
export function normalizeRealtimePropertyValue(value: DevicePropertyValue, knownKeys: string[], noReportText: string) {
  const raw = text(value.property, value.id, value.key)
  if (!raw) return
  const matches = knownKeys.includes(raw) ? [] : knownKeys.filter(key => key.toLowerCase() === raw.toLowerCase())
  return {
    ...value,
    property: matches.length === 1 ? matches[0] : raw,
    formatValue: value.formatValue ?? value.value ?? '--',
    timeString: value.timeString || formatTimestamp(value.timestamp, noReportText),
  }
}

function propertyKey(property: Fields) {
  return text(property.id, property.property, property.key, property.name)
}

export function collectDeviceRealtimePropertyKeys(device: IotDevice | null, template: DeviceTemplate | null) {
  const keys = new Set<string>()
  for (const item of device?.thingModelMetadata?.properties ?? []) {
    const key = propertyKey(fields(item) ?? {})
    if (key) keys.add(key)
  }
  for (const item of device?.telemetry ?? []) if (item.key) keys.add(item.key)
  for (const item of template?.dataPoints ?? []) if (item.key) keys.add(item.key)
  return [...keys]
}

/** 设备声明优先，缺少声明才使用遥测行和产品模板。hasValue 看字段是否出现，不看其真值。 */
export function buildRealtimePropertyRows(
  device: IotDevice | null,
  template: DeviceTemplate | null,
  propertyValues: Record<string, DevicePropertyValue>,
  labels: { noReport: string; defaultGroup: string },
): RealtimePropertyRow[] {
  const definitions = new Map<string, Fields>()
  const points: IotTelemetryPoint[] = []
  for (const item of device?.thingModelMetadata?.properties ?? []) {
    const definition = fields(item)
    if (!definition) continue
    const key = propertyKey(definition)
    if (!key) continue
    definitions.set(key, definition)
    const current = propertyValues[key]
    points.push({
      key, name: text(definition.name) ?? key,
      value: serializeRealtimePropertyValue(current?.formatValue ?? current?.value),
      unit: formatPropertyUnit(definition.valueType),
      status: current?.property ? 'normal' : 'stale',
      updatedAt: current?.timeString || formatTimestamp(current?.timestamp, labels.noReport),
      hint: text(definition.description) ?? '',
    })
  }
  for (const point of template?.dataPoints ?? []) {
    if (point.key && !definitions.has(point.key)) {
      definitions.set(point.key, {
        ...point, valueType: { type: point.kind === 'status' ? 'enum' : point.kind },
      })
    }
  }
  return (points.length ? points : device?.telemetry ?? []).map((point): RealtimePropertyRow => {
    const definition = definitions.get(point.key)
    const valueType = fields(definition?.valueType)
    const expands = fields(definition?.expands)
    const kind = text(valueType?.type, definition?.kind) ?? 'string'
    const numeric = ['int', 'long', 'float', 'double', 'number'].includes(kind)
      || Boolean(point.unit && !Number.isNaN(Number(point.value)))
    const access = normalizePropertyAccessTypes(expands?.type)
    const readable = access.includes('read'), writable = access.includes('write')
    const current = propertyValues[point.key]
    return {
      id: point.key, identifier: point.key, name: text(definition?.name) ?? point.name,
      value: serializeRealtimePropertyValue(point.value), rawValue: current?.value,
      hasValue: Object.prototype.hasOwnProperty.call(current ?? {}, 'value'),
      unit: formatPropertyUnit(valueType ?? point.unit), dataType: numeric ? 'number' : kind, valueType,
      accessMode: writable && readable ? 'readwrite' : writable ? 'write' : readable ? 'read' : 'none',
      writable, updatedAt: point.updatedAt,
      // 趋势按毫秒去重，不能用格式化到秒的展示时间代替。
      timestamp: current?.timestamp,
      groupId: text(expands?.groupId) ?? '__default__', groupName: text(expands?.groupName) ?? labels.defaultGroup,
      description: text(definition?.description, definition?.desc) ?? point.hint,
      tone: point.status, expands,
      sourceSemanticTypes: Array.isArray(definition?.sourceSemanticTypes)
        ? definition.sourceSemanticTypes.filter((item): item is string => typeof item === 'string') : undefined,
      metricEnabled: numeric || ['number', 'string', 'boolean', 'enum', 'status'].includes(text(definition?.kind) ?? 'string'),
      focused: isKeyMetricProperty(definition),
    }
  })
}

/** 不同协议的事件输出可能直接为数组，也可能包在 properties 内。缺少标识与名称的行无法定位。 */
export function buildRealtimeEventRows(device: IotDevice | null): RealtimeEventRow[] {
  const rows: RealtimeEventRow[] = []
  for (const item of device?.thingModelMetadata?.events ?? []) {
    const event = fields(item)
    if (!event) continue
    const id = text(event.id, event.name)
    if (!id) continue
    const expands = fields(event.expands)
    const level = expands?.level || event.level
    const source = event.outputs ?? event.output ?? event.valueType
    const outputs = Array.isArray(source) ? source : fields(source)?.properties
    rows.push({
      id, name: text(event.name) ?? id, time: '-',
      level: level === 'critical' || level === 'urgent' ? 'critical' : level === 'major' || level === 'warn' ? 'major' : 'info',
      description: text(event.description), valueType: fields(event.valueType), expands,
      outputs: Array.isArray(outputs) ? outputs : [],
    })
  }
  return rows
}

/** 旧物模型编辑器依赖序列化的双份定义、能力限制与协议上下文，不能沿用上一设备的传输类型。 */
export function buildLegacyDeviceInstance(current: IotDevice): DeviceInstance {
  const metadata = current.thingModelMetadata ?? { properties: [], functions: [], events: [], tags: [] }
  return {
    id: current.id, name: current.name, describe: current.summary, description: current.summary,
    productId: current.productId || current.productKey || '', productName: current.productName,
    parentId: current.parentId, features: current.features ?? [],
    protocol: current.protocol, transport: current.transport, accessProvider: current.accessProvider, accessId: current.accessId,
    metadata: JSON.stringify(metadata), productMetadata: JSON.stringify(current.productThingModelMetadata ?? metadata),
    independentMetadata: Boolean(current.independentMetadata),
    state: { value: current.status, text: current.status },
    deviceType: { value: current.deviceTypeValue || current.deviceType, text: current.deviceType },
    configuration: current.configuration || {}, tags: current.tags,
  } as DeviceInstance
}

/** 显式总数 0 优先于分页总数和列表长度。 */
export function extractChildDeviceCount(response: unknown) {
  const result = fields(response)?.result
  const page = fields(result)
  return Number(page?.total ?? fields(page?.page)?.total ?? extractListRows(result).length)
}

const LEGACY_RULE_STATUS_CODES: Record<string, IotDeviceRuleStatusCode> = {
  enabled: 'enabled',
  active: 'enabled',
  'needs-adjust': 'needs-adjust',
  needs_adjust: 'needs-adjust',
  watch: 'needs-adjust',
  adjust: 'needs-adjust',
  disabled: 'disabled',
  inactive: 'disabled',
  启用: 'enabled',
  建议调整: 'needs-adjust',
  停用: 'disabled',
}

/** 统一归一化规则状态码，页面与 Hook 只按语义值判断，不散落中文文案比较。 */
export function resolveRuleStatusCode(rule: Pick<IotDeviceRule, 'status' | 'statusCode'>): IotDeviceRuleStatusCode {
  if (rule.statusCode) return rule.statusCode
  const key = String(rule.status ?? '').trim()
  return LEGACY_RULE_STATUS_CODES[key] ?? LEGACY_RULE_STATUS_CODES[key.toLowerCase()] ?? 'enabled'
}

export function isRuleNeedsAdjust(rule: Pick<IotDeviceRule, 'status' | 'statusCode'>): boolean {
  return resolveRuleStatusCode(rule) === 'needs-adjust'
}

function normalizeCommandParamType(type: string): IotDeviceCommandParamType {
  if (type === 'int' || type === 'long' || type === 'float' || type === 'double' || type === 'number') return 'number'
  if (type === 'boolean' || type === 'bool') return 'boolean'
  if (type === 'enum') return 'enum'
  if (type === 'date' || type === 'datetime') return 'datetime'
  if (type === 'object') return 'object'
  if (type === 'array') return 'array'
  return 'string'
}

function resolveCommandCategory(fn: Fields): IotDeviceCommandCategory {
  const summary = `${fn.id ?? ''} ${fn.name ?? ''} ${fn.description ?? ''}`
  if (/查询|读取|read|get/i.test(summary)) return 'query'
  if (/重启|复位|校准|维护|reset|restart/i.test(summary)) return 'maintenance'
  if (/开门|门禁|解锁|lock|door/i.test(summary)) return 'security'
  return 'control'
}

function stringifyValue(value: unknown, fallback = ''): string {
  return value === undefined || value === null ? fallback : String(value)
}

function mapCommandParam(value: unknown, translate: (key: string) => string): IotDeviceCommandParam {
  const input = fields(value) ?? {}
  const valueType = fields(input.valueType) ?? {}
  const expands = fields(input.expands) ?? {}
  const rawType = stringifyValue(valueType.type || valueType.id || valueType.name || input.type, 'string')
  const type = normalizeCommandParamType(rawType)
  const options = Array.isArray(valueType.elements)
    ? valueType.elements.map(entry => {
        const item = fields(entry) ?? {}
        return { label: stringifyValue(item.text || item.name || item.value || item.id), value: item.value ?? item.id }
      })
    : type === 'boolean'
      ? [
          { label: stringifyValue(valueType.trueText || translate('IotDeviceDetail.common.yes')), value: valueType.trueValue ?? true },
          { label: stringifyValue(valueType.falseText || translate('IotDeviceDetail.common.no')), value: valueType.falseValue ?? false },
        ]
      : undefined

  return {
    key: stringifyValue(input.id || input.name),
    name: stringifyValue(input.name || input.id),
    type,
    required: Boolean(expands.required),
    description: input.description === undefined ? undefined : stringifyValue(input.description),
    unit: valueType.unitName || valueType.unitText || valueType.unit ? stringifyValue(valueType.unitName || valueType.unitText || valueType.unit) : undefined,
    defaultValue: (fields(valueType.expands) ?? {}).defaultValue ?? expands.defaultValue,
    placeholder: input.description === undefined ? undefined : stringifyValue(input.description),
    options,
  }
}

function mapCommandOutputs(fn: Fields, translate: (key: string) => string): IotDeviceCommandParam[] {
  const output = fn.output
  const outputRecord = fields(output) ?? {}
  const sources = Array.isArray(fn.outputs)
    ? fn.outputs
    : Array.isArray(outputRecord.properties)
      ? outputRecord.properties
      : Array.isArray(output)
        ? output
        : output
          ? [output]
          : []

  const params = sources.map(item => mapCommandParam(item, translate)).filter(item => item.key)
  if (params.length || !output || typeof output !== 'object') return params

  return [mapCommandParam({
    ...outputRecord,
    id: 'output',
    name: outputRecord.name || translate('IotDeviceDetail.commandCenter.outputResult'),
  }, translate)]
}

/** 从已加载的设备物模型直接派生指令定义，避免首屏二次请求设备详情接口。 */
export function mapDeviceCommandsFromMetadata(
  metadata: DeviceMetadata | null | undefined,
  translate: (key: string) => string,
): IotDeviceCommandDefinition[] {
  return (metadata?.functions ?? [])
    .map(value => {
      const fn = fields(value) ?? {}
      const output = fields(fn.output) ?? {}
      const category = resolveCommandCategory(fn)
      return {
        id: stringifyValue(fn.id || fn.name),
        name: stringifyValue(fn.name || fn.id),
        identifier: stringifyValue(fn.id || fn.name),
        description: stringifyValue(fn.description) || '',
        category,
        riskLevel: category === 'security' ? 'critical' as const : category === 'maintenance' ? 'caution' as const : 'normal' as const,
        callMode: fn.async ? 'async' as const : 'sync' as const,
        inputParams: Array.isArray(fn.inputs) ? fn.inputs.map(item => mapCommandParam(item, translate)).filter(item => item.key) : [],
        outputParams: mapCommandOutputs(fn, translate),
        outputDescription: stringifyValue(output.name || output.description) || translate('IotDeviceApiAdapter.functionOutput'),
        enabled: true,
      }
    })
    .filter(item => item.id)
}
