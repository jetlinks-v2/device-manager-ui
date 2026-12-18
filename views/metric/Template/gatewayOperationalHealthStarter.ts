import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { addGatewayResultFacts } from './gatewayOperationalHealthFacts'
import { starterJapanese } from './starterJapanese'
import { healthLevelExpression, healthLevelName, healthLevelType, healthStatusIcon, type HealthStatusTone } from './healthLevel'
import { text, type Text, ref, param, number, boolean, absent, binary, eq, ne, ge, le, lt, gt, and, or, when, tree, input, schedule, now, enabledAt, since, knownActivation, monitoring } from './healthRuleExpressions'

const id = 'edge-gateway-operational-health'
const name = text('边缘节点运行健康', 'Edge node operational health', 'エッジノードの稼働健全性')
const description = text('按资源运行、资源上报和平台连接稳定性评估边缘节点健康度。',
  'Assess edge node health from resource conditions, resource reporting and platform connection stability.',
  'リソースの状態、報告状況、プラットフォーム接続の安定性からエッジノードの健全性を評価します。')
const notes = text(
  '每分钟评估。除磁盘容量使用最新有效值外，资源异常需持续 5 分钟确认、2 分钟回落恢复。权重归一到 100 分；超过上报容忍时长扣部分分，超过最长未上报时长扣满对应项。资源异常与停报取较大扣分，不重复扣分。持续离线按时长扣分。确认连续在线满 3 分钟后，若近 1 小时已确认的掉线次数达到阈值则扣部分连接分，否则不扣分；历史观测不足不阻塞评分。必要维度无法判定时不出分。CPU I/O 等待、JVM 堆使用率、网络收发速率仅用于诊断。',
  'Evaluates every minute. Disk capacity uses the latest valid value; other resource anomalies require 5 minutes to enter and 2 to recover. Weights are normalized to 100 points. Late reports deduct part of the dimension’s points; exceeding the maximum silence deducts them all. Use the greater of the resource and reporting deductions, not both. Sustained outages deduct connection points based on their duration. After 3 confirmed minutes online, deduct part of the connection points only when the number of confirmed disconnects in the last hour reaches the threshold. Insufficient history does not block scoring. Withhold the score if any required dimension cannot be assessed. CPU I/O wait, JVM heap usage and network throughput are diagnostic only.',
  '毎分評価します。ディスク容量は最新の有効値で判定し、その他のリソース異常は確定に 5 分、復旧に 2 分必要です。重みは合計 100 点に換算します。報告の猶予を超えると一部を、未報告の上限を超えると該当項目の全点を減点します。リソース異常と未報告は大きい方のみを減点します。継続的な切断は時間に応じて減点します。連続オンラインを 3 分間確認できれば、直近 1 時間の確認済み切断回数がしきい値に達した場合だけ接続項目を一部減点します。履歴データ不足でも採点できます。必須項目が判定不能の場合は採点しません。CPU I/O 待機、JVM ヒープ使用率、ネットワーク送受信速度は診断専用です。',
)
const messages: Record<string, Text> = { name, description, notes }
const label = (key: string, value: Text) => { messages[key] = value; return value.zh }
const suffix = (a: Text, b: Text) => text(`${a.zh}${b.zh}`, `${a.en} ${b.en}`, `${a.ja}${b.ja}`)
const sum = (terms: object[]) => terms.reduce((a, b) => binary('add', a, b))
// maxAge rejects > 3 min, while maxNoData rejects >= its bound. Align both on milliseconds.
const observedAge = 'PT3M'
const observationGap = 'PT3M0.001S'
const onlineRecoverySeconds = 3 * 60
const percent = '%'

// 六项评分属性同时用于上报监测；诊断来源不进入这两条链路。
const readings = [
  { key: 'cpu', property: 'cpuSystemUsage', threshold: 'cr', limit: 92, name: text('系统 CPU 使用率', 'System CPU usage', 'システム CPU 使用率'), unit: percent },
  { key: 'memory', property: 'memorySystemUsage', threshold: 'mr', limit: 94, name: text('系统内存使用率', 'System memory usage', 'システムメモリー使用率'), unit: percent },
  { key: 'capacity', property: 'diskUsageRate', threshold: 'vr', limit: 95, name: text('磁盘容量使用率', 'Disk capacity utilization', 'ディスク使用率'), unit: percent },
  { key: 'busy', property: 'diskIoBusyRate', threshold: 'br', limit: 94, name: text('磁盘 I/O 繁忙率', 'Disk I/O busy rate', 'ディスク I/O 稼働率'), unit: percent },
  { key: 'queue', property: 'diskCurrentQueueLength', threshold: 'qr', limit: 4, name: text('磁盘 I/O 队列长度', 'Disk I/O queue length', 'ディスク I/O キュー長'), unit: '' },
  { key: 'drops', property: 'networkReceiveDropRate', threshold: 'nr', limit: 2, name: text('网关接收丢包率', 'Gateway receive discard rate', 'ゲートウェイ受信破棄率'), unit: percent },
] as const
const [cpu, memory, capacity, busy, queue, drops] = readings
const dimensions = [
  { id: 'cpuAbnormal', sources: [cpu], weight: 'wc', share: 20, scoreLabel: text('CPU', 'CPU', 'CPU'),
    name: text('CPU 持续高占用', 'Sustained high CPU usage', 'CPU 高使用率の継続') },
  { id: 'memoryAbnormal', sources: [memory], weight: 'wm', share: 20, scoreLabel: text('内存', 'Memory', 'メモリー'),
    name: text('内存持续高占用', 'Sustained high memory usage', 'メモリー高使用率の継続') },
  { id: 'diskCapacityAbnormal', sources: [capacity], weight: 'wv', share: 16, scoreLabel: text('磁盘容量', 'Disk capacity', 'ディスク容量'),
    name: text('磁盘空间不足', 'Low disk space', 'ディスク空き容量不足') },
  { id: 'diskIoAbnormal', sources: [busy, queue], weight: 'wi', share: 16, scoreLabel: text('磁盘 I/O', 'Disk I/O', 'ディスク I/O'),
    name: text('磁盘 I/O 持续压力', 'Sustained disk I/O pressure', 'ディスク I/O 負荷の継続') },
  { id: 'networkAbnormal', sources: [drops], weight: 'wn', share: 8, scoreLabel: text('网络', 'Network', 'ネットワーク'),
    name: text('网络持续丢包', 'Sustained receive discards', 'ネットワーク受信破棄の継続') },
] as const
const scoreName = text('健康度评分', 'Health score', '健全性スコア')
const template: MetricTemplate = {
  id: `iot-${id}`, version: '12', name: name.zh, thingType: 'device', enabled: true,
  inputDefinitions: readings.map(item => ({ id: item.key,
    name: label(`input.${item.key}.name`, item.name), presence: 'optional', valueType: { type: 'double' } })),
  parameterDefinitions: [], parameters: {}, definitions: [], outputs: [],
  options: { description: description.zh, notes: notes.zh, i18nMessages: messages,
    authoring: { references: [
      { kind: 'reference', name: 'ISO/IEC 25010:2023 — Product quality model', url: 'https://www.iso.org/standard/78176.html' },
      { kind: 'reference', name: 'Linux kernel — Block layer statistics', url: 'https://docs.kernel.org/admin-guide/iostats.html' },
      { kind: 'reference', name: 'RFC 2863 — Interface discards and errors', url: 'https://www.rfc-editor.org/rfc/rfc2863.html' },
    ] },
  },
}
function parameter(key: string, names: Text, value: number, min: number, max: number, unit: string, description: Text, type = 'int') {
  template.parameterDefinitions.push({ id: key, name: label(`parameter.${key}.name`, names),
    description: label(`parameter.${key}.description`, description), valueType: { type, min, max, unit }, expands: { defaultValue: value, editable: true } })
}
function rule(key: string, names: Text, fields: Record<string, unknown>) {
  template.definitions.push({ id: key, name: label(`rule.${key}.name`, names), type: 'composite', window: schedule, ...fields })
}
function output(key: string, names: Text, valueType: string, unit?: string) {
  template.outputs.push({ metricId: key, label: label(`output.${key}.label`, names), valueType, unit, persist: true, publish: false,
    ...(key === 'healthScore' ? { options: { explain: true } } : {}) })
}
function enumType(key: string, items: Text[], tones: readonly HealthStatusTone[], put = label) {
  return { type: 'enum', valueType: { type: 'int' }, elements: items.map((item, value) => ({
    value, text: put(`rule.${key}.result.enum.${value}`, item), textI18n: item,
    icon: healthStatusIcon[tones[value] ?? 'unknown'],
  })) }
}

const thresholdName = text('异常阈值', 'abnormal threshold', '異常しきい値')
const weightDescription = text('该维度的相对扣分权重。系统按总权重归一到 100 分，无需手动凑到 100。',
  'Relative weight of this dimension. The score is normalized to 100; the weights do not need to add up to 100.', 'この項目の相対的な減点の重みです。合計を 100 にする必要はなく、スコアは 100 点に正規化されます。')
for (const item of readings) {
  const fraction = item.key === 'drops'
  const explanation = item.key === 'capacity' ? text('最新有效的磁盘容量使用率达到该值时，判定为空间不足。',
    'Low disk space is detected when the latest valid utilization reaches this value.', '最新の有効なディスク使用率がこの値に達すると、空き容量不足と判定します。')
    : item.key === 'busy' || item.key === 'queue' ? text('同次观测的 I/O 繁忙率和队列长度均达到各自阈值，并满足异常确认时长后，判定为 I/O 持续压力。',
      'Sustained I/O pressure is confirmed when both readings reach their respective thresholds for the required confirmation period.', '同じ観測の I/O 稼働率とキュー長がそれぞれのしきい値に達し、確認時間を満たすと I/O 負荷の継続と判定します。')
      : text('读数达到该值并满足异常确认时长后，判定为持续异常。',
        'A sustained anomaly is confirmed once the reading reaches this value for the required confirmation period.', '観測値がこの値に達し、確認時間を満たすと継続異常と判定します。')
  parameter(item.threshold, suffix(item.name, thresholdName), item.limit, fraction ? 0.01 : 1,
    item.key === 'queue' ? 10_000 : 100, item.unit, explanation, fraction ? 'double' : 'int')
}
parameter('st', text('上报容忍时长', 'Reporting grace period', '報告の猶予時間'), 300, 180, 3600, 's',
  text('未上报或持续离线超过此时长后，扣除对应维度的部分分数。', 'Exceeding this duration without a report or while offline deducts part of the corresponding score.', '未報告またはオフラインがこの時間を超えると、該当項目を一部減点します。'))
parameter('mt', text('最长无上报时长', 'Maximum reporting silence', '未報告の最長時間'), 600, 240, 7200, 's',
  text('未上报或持续离线超过此时长后，扣满对应维度。必须大于上报容忍时长。', 'Exceeding this duration without a report or while offline deducts all points in the corresponding dimension. Must exceed the reporting grace period.', '未報告またはオフラインがこの時間を超えると、該当項目を全点減点します。報告の猶予時間より長くしてください。'))
parameter('pd', text('部分扣分比例', 'Partial deduction rate', '部分減点率'), 50, 1, 99, '%',
  text('需要部分扣分时，按此比例扣除该维度分数。', 'Proportion of the dimension’s points deducted when a partial deduction applies.', '一部減点する場合に、該当項目の配点から差し引く割合です。'))
parameter('wl', text('平台连接扣分权重', 'Platform connection deduction weight', 'プラットフォーム接続の減点の重み'), 20, 1, 100, '', weightDescription)
const weightName = text('扣分权重', 'deduction weight', '減点の重み')
for (const dimension of dimensions) {
  parameter(dimension.weight, suffix(dimension.name, weightName), dimension.share, 1, 100, '', weightDescription)
  const observed = dimension.sources.map(item => input(item.key, 'required', observedAge))
  const admissible = and(...dimension.sources.flatMap(item => [ge(ref(item.key), number(0)),
    ...(item.key === 'queue' ? [] : [le(ref(item.key), number(100))])]))
  const above = and(...dimension.sources.map(item => ge(ref(item.key), param(item.threshold))))
  const below = or(...dimension.sources.map(item => lt(ref(item.key), param(item.threshold))))
  if (dimension.id === 'diskCapacityAbnormal') {
    rule(dimension.id, dimension.name, { inputs: observed,
      expressionTree: tree(when(admissible, above, absent)), resultType: { type: 'boolean' } })
  } else {
    // 忙率和队列先对齐成一次联合观测，再计算异常持续时长。
    const paired = dimension.id === 'diskIoAbnormal' ? 'diskIoObservation' : undefined
    if (paired) rule(paired, text('磁盘 I/O 对齐观测', 'Aligned disk I/O observation', '磁盤 I/O 同時刻観測'), {
      inputs: observed, maxInputSkew: 'PT30S', expressionTree: tree(when(admissible, above, absent)), resultType: { type: 'boolean' },
    })
    rule(dimension.id, dimension.name, { type: 'feature',
      ...(paired ? { inputs: [input(paired, 'required', observedAge)] } : { inputs: observed, applicabilityTree: tree(admissible) }),
      temporalCondition: { dwell: 'PT5M', recovery: 'PT2M', maxNoData: observationGap,
        enterTree: tree(paired ? eq(ref(paired), boolean(true)) : above),
        exitTree: tree(paired ? eq(ref(paired), boolean(false)) : below) },
    })
  }
}

output('healthScore', scoreName, 'int', '分')
const normal = text('正常', 'Normal', '正常')
const insufficient = text('数据不足，无法判断', 'Insufficient data', 'データ不足で判定不能')
// Match the score's freshness requirement without requiring all resource results for an independent state.
const currentResource = (key: string) => input(key, 'optional', observedAge)
const isAbnormal = (key: string) => eq(ref(key), boolean(true))
const isNormal = (key: string) => eq(ref(key), boolean(false))
const resourceState = (key: string, names: Text, conditions: string[], states: Text[], tones: readonly HealthStatusTone[], expression: object) => {
  rule(key, names, { inputs: conditions.map(currentResource), expressionTree: tree(expression), resultType: enumType(key, states, tones) })
  output(key, names, 'enum')
}
const [cpuDimension, memoryDimension, diskCapacity, diskIo, networkDimension] = dimensions
const singleResourceState = (key: string, names: Text, dimension: typeof cpuDimension | typeof memoryDimension | typeof networkDimension) => {
  resourceState(key, names, [dimension.id], [normal, dimension.name, insufficient], ['normal', 'abnormal', 'unknown'],
    when(isAbnormal(dimension.id), number(1), when(isNormal(dimension.id), number(0), number(2))))
}
singleResourceState('cpuState', text('CPU 运行状态', 'CPU operating state', 'CPU 稼働状態'), cpuDimension)
singleResourceState('memoryState', text('内存运行状态', 'Memory operating state', 'メモリー稼働状態'), memoryDimension)
const capacityAbnormal = isAbnormal(diskCapacity.id)
const ioAbnormal = isAbnormal(diskIo.id)
// A confirmed fault remains visible even if the other disk check has no usable result.
resourceState('diskState', text('磁盘运行状态', 'Disk operating state', 'ディスク稼働状態'), [diskCapacity.id, diskIo.id],
  [normal, text('空间不足', 'Low disk space', '空き容量不足'), text('I/O 持续压力', 'Sustained I/O pressure', 'I/O 負荷の継続'),
    text('空间不足且 I/O 持续压力', 'Low disk space and sustained I/O pressure', '空き容量不足と I/O 負荷の継続'), insufficient],
  ['normal', 'abnormal', 'abnormal', 'critical', 'unknown'],
  when(capacityAbnormal, when(ioAbnormal, number(3), number(1)), when(ioAbnormal, number(2),
    when(and(isNormal(diskCapacity.id), isNormal(diskIo.id)), number(0), number(4)))))
singleResourceState('networkState', text('网络运行状态', 'Network operating state', 'ネットワーク稼働状態'), networkDimension)

const connectionState = ref('connection')
// The tracked state has a duration only when the start of the current interval is known.
const connectionSeconds = ref('metricValues', 'connection', 'state', 'duration')
const timingsValid = and(gt(param('st'), number(0)), gt(param('mt'), param('st')))
const fullPenalty = number(100)
const partialPenalty = param('pd')
const noPenalty = number(0)
const silenceTier = (elapsed: object, withinGrace: number, overdue: number, maximum: number) => when(gt(elapsed, param('mt')), number(maximum),
  when(gt(elapsed, param('st')), number(overdue), number(withinGrace)))
const sinceEnabled = since(enabledAt)
const offlineAge = 'offlineReportingAge'
rule(offlineAge, text('启用后的连续离线时长', 'Continuous offline time since activation', '有効化後の連続オフライン時間'), {
  inputs: [input('connection', 'optional')],
  expressionTree: tree(when(and(knownActivation, eq(connectionState, number(0)), ne(connectionSeconds, absent)),
    when(lt(connectionSeconds, sinceEnabled), connectionSeconds, sinceEnabled), noPenalty)),
  resultType: { type: 'double' },
})
const monitoringTones = ['unknown', 'normal', 'attention', 'critical', 'unknown'] as const
const reporting = readings.map(item => {
  const code = `${item.key}Reporting`
  const names = suffix(item.name, text('上报状态', 'reporting status', '報告状態'))
  const observed = ref('metricValues', item.key, 'inputTimeEnd')
  const offlineSilence = ref(offlineAge)
  // 不给评分喂过期值。未读取到历史时，仅用已确认的连续离线作为停报依据；否则只在可覆盖的首报回看范围内判定。
  rule(code, names, { inputs: [input(item.key, 'optional'), input(offlineAge, 'optional')],
    expressionTree: tree(when(and(knownActivation, timingsValid),
      when(and(ne(ref(item.key), absent), ge(observed, enabledAt), ge(now, observed)), silenceTier(since(observed), 1, 3, 6),
        when(and(ne(offlineSilence, absent), gt(offlineSilence, param('st'))),
          silenceTier(offlineSilence, 0, 3, 6),
          when(gt(sinceEnabled, number(86400)), number(4), silenceTier(sinceEnabled, 0, 2, 5)))), number(4))),
    resultType: enumType(code, [...monitoring,
      text('首次上报超出最长时长', 'First report exceeds maximum silence', '初回報告が最長時間を超過'),
      text('持续停报超出最长时长', 'Stopped reporting beyond maximum silence', '報告停止が最長時間を超過'),
    ], [...monitoringTones, 'abnormal', 'critical']),
  })
  return code
})
const monitorName = text('监测状态', 'Monitoring status', '監視状態')
const reportIs = (value: number) => or(...reporting.map(key => eq(ref(key), number(value))))
const allReports = and(...reporting.map(key => eq(ref(key), number(1))))
const reportingAvailability = 'reportingAvailability'
rule(reportingAvailability, text('资源观测可用性', 'Resource observation availability', 'リソース観測の可用性'), {
  inputs: reporting.map(key => input(key, 'optional')),
  expressionTree: tree(when(reportIs(4), number(4), when(reportIs(0), number(0), when(allReports, number(1), number(4))))),
  resultType: enumType(reportingAvailability, monitoring, monitoringTones),
})
rule('monitoringState', monitorName, { inputs: [...reporting.map(key => input(key, 'optional')), input(reportingAvailability)],
  expressionTree: tree(when(or(reportIs(3), reportIs(6)), number(3), when(or(reportIs(2), reportIs(5)), number(2), ref(reportingAvailability)))),
  resultType: enumType('monitoringState', monitoring, monitoringTones),
})
output('monitoringState', monitorName, 'enum')

const gateway = 'example-edge-gateway'
const start = 1_794_800_000_000
const inputMappings = Object.fromEntries(readings.map(item => [item.key, { kind: 'property' as const, id: item.property }]))
const samples = Array.from({ length: 31 }, (_, minute) => {
  if (minute % 2 || (minute > 14 && minute < 28)) return []
  const time = start + minute * 60_000
  const values: Partial<Record<(typeof readings)[number]['key'], number>> = {
    cpu: minute >= 4 && minute <= 12 ? 96 : 42,
    memory: 52,
    capacity: minute >= 10 && minute <= 14 ? 98 : 58,
    busy: minute >= 6 && minute <= 14 ? 98 : 25,
    queue: minute >= 6 && minute <= 14 ? 6 : 0,
    drops: minute < 8 ? undefined : 0,
  }
  return Object.entries(values).flatMap(([key, value]) => value === undefined ? [] : [{
    thingType: 'device', thingId: gateway, metricId: inputMappings[key].id, sampleId: `${key}-${minute}`, value,
    eventTime: time, ingestTime: time, processTime: time, quality: { valid: true },
  }])
}).flat()
const gatewayResourceStarter: MetricTemplateStarter = {
  id, name: name.zh, description: description.zh, groupId: 'condition', icon: 'FundOutlined',
  providerName: '通用 IoT 模板', providerNameI18n: text('通用 IoT 模板', 'General IoT templates', '汎用 IoT テンプレート'),
  groupName: '条件与观察', groupNameI18n: text('条件与观察', 'Conditions and observations', '条件と観察'), template,
  simulation: { configuration: { ownerType: 'device', ownerId: gateway, targetType: 'device', targetId: gateway, slot: 'example',
    templateId: template.id, templateVersion: template.version, state: 'disabled', revision: 0, enabledAt: start, parameters: {}, inputMappings },
    samples, endAt: start + 30 * 60_000 },
}

/** Keep the gateway-level score independent of all collection point monitoring. */
export function gatewayOperationalHealth(communication: MetricTemplate, duration: MetricTemplate): MetricTemplateStarter {
  const { template: target, simulation } = structuredClone(gatewayResourceStarter)
  if (!simulation) throw new Error('Gateway health starter requires simulation facts')
  const i18n = target.options!.i18nMessages as Record<string, Text>
  const put = (key: string, value: Text) => { i18n[key] = value; return value.zh }
  const lastMinute = 30
  target.options!.presentation = { settings: { primaryOutput: 'healthScore', summaryOutputs: ['connectionHealth', 'monitoringState'] } }
  const connectionNotes = text('连接来源选择本边缘节点的平台连接状态。子设备属性的周期上报请使用「属性周期上报质量」模板。',
    'Bind the platform connection state of this edge node. Use the Periodic property reporting quality template for periodic reports from child-device properties.',
    'このエッジノードのプラットフォーム接続状態を指定します。子デバイスのプロパティの定期報告には「プロパティの定期報告品質」を使用します。')
  target.options!.notes = put('notes', { zh: `${notes.zh} ${connectionNotes.zh}`, en: `${notes.en} ${connectionNotes.en}`, ja: `${notes.ja} ${connectionNotes.ja}` })
  const mappings = simulation.configuration.inputMappings
  // Keep the graph small: use the same state calculator and tracking as the connection examples.
  const connectionSource = structuredClone(duration.inputDefinitions.find(item => item.id === 'connectionState')!)
  // Use ordinary bounded history reads; the portable starter's trial does not declare maintained history.
  delete connectionSource.historyReconciliation
  target.inputDefinitions.push({ ...connectionSource, name: put('input.connectionState.name', text('本边缘节点的平台连接状态', 'Edge node platform connection state', 'エッジノードの接続状態')) })
  mappings.connectionState = { kind: 'property', id: '$online' }
  const addRule = (key: string, names: Text, fields: Record<string, unknown>) => {
    target.definitions.push({ id: key, name: put(`rule.${key}.name`, names), type: 'composite', window: schedule, ...fields })
  }
  const addOutput = (key: string, names: Text, valueType: string, unit?: string, publish = false) => {
    target.outputs.push({ metricId: key, label: put(`output.${key}.label`, names), valueType, unit, persist: true, publish })
  }
  const addParam = (key: string, names: Text, explanation: Text, defaultValue: number, min: number, max: number) => {
    target.parameterDefinitions.push({ id: key, name: put(`parameter.${key}.name`, names), description: put(`parameter.${key}.description`, explanation),
      valueType: { type: 'int', min, max }, expands: { defaultValue, editable: true } })
  }
  const conn = text('当前连接', 'Current connection', '現在の接続')
  const stats = text('近一小时连接观测', 'Connection observations in the last hour', '直近 1 時間の接続観測')
  const offline = text('离线', 'Offline', 'オフライン')
  const online = text('在线', 'Online', 'オンライン')
  put('input.connectionState.enum.0', offline)
  put('input.connectionState.enum.1', online)
  const unknown = text('无法判定', 'Unknown', '判定不能')
  addRule('connection', conn, { ...structuredClone(duration.definitions.find(item => item.id === 'connection')!), name: put('rule.connection.name', conn),
    resultType: enumType('connection', [offline, online], ['critical', 'normal'], put) })
  addRule('connectionStatistics', stats, { ...structuredClone(communication.definitions.find(item => item.id === 'connectionStatistics')!),
    name: put('rule.connectionStatistics.name', stats) })
  // Preserve names of the calculator result fields in the authoring form.
  for (const [key, value] of Object.entries(communication.options?.i18nMessages as Record<string, Text> || {})) {
    if (key.startsWith('rule.connectionStatistics.') && !i18n[key]) {
      i18n[key] = { ...value, ja: starterJapanese['communication-observation']?.[key] ?? value.ja }
    }
  }
  const connectionHealth = text('连接稳定性', 'Connection stability', '接続の安定性')
  const dropsInHour = ref('connectionStatistics', 'inactiveCount')
  const coverage = ref('connectionStatistics', 'coverage')
  const hasCurrentStatistics = eq(ref('metricValues', 'connectionStatistics', 'evaluationTime'), now)
  const recoveryTime = number(onlineRecoverySeconds)
  const inRecovery = and(ne(connectionSeconds, absent), lt(connectionSeconds, recoveryTime))
  const onlineWithDisruptions = number(2)
  addParam('cd', text('近 1 小时掉线次数异常阈值', 'Disconnect threshold per hour', '1 時間の切断回数しきい値'),
    text('确认连续在线满 3 分钟后，近 1 小时已确认的掉线次数达到该值，连接项扣部分分。',
      'After 3 confirmed minutes online, the connection dimension receives a partial deduction if confirmed disconnects in the last hour reach this value.',
      '連続オンラインを 3 分確認した後、直近 1 時間の確認済み切断回数がこの値に達すると接続項目を一部減点します。'), 3, 1, 60)
  addRule('connectionHealth', connectionHealth, { inputs: [input('connection', 'optional'), input('connectionStatistics', 'optional')],
    expressionTree: tree(when(eq(connectionState, number(0)), number(0),
      when(eq(connectionState, number(1)), when(eq(connectionSeconds, absent), number(4), when(inRecovery, number(5),
        when(and(hasCurrentStatistics, ne(dropsInHour, absent), ge(dropsInHour, param('cd'))), onlineWithDisruptions,
          when(or(and(hasCurrentStatistics, ne(coverage, absent), ge(coverage, number(0.9))),
            and(ne(connectionSeconds, absent), ge(connectionSeconds, number(3600)))), number(1), number(4))))), number(3)))),
    resultType: enumType('connectionHealth', [offline, text('稳定在线', 'Stably online', '安定してオンライン'),
      text('在线但有波动', 'Online with disruptions', 'オンライン（接続変動あり）'), unknown,
      text('在线 · 观察中', 'Online · Observing', 'オンライン（観測中）'),
      text('在线 · 恢复观察中', 'Online · Confirming recovery', 'オンライン（復旧確認中）')],
    ['critical', 'normal', 'attention', 'unknown', 'observing', 'observing'], put) })
  addOutput('connectionHealth', connectionHealth, 'enum', undefined, true)
  const durationName = text('当前连接时长', 'Current connection duration', '現在の接続継続時間')
  addRule('connectionDuration', durationName, { inputs: [input('connection')],
    expressionTree: tree(ref('metricValues', 'connection', 'state', 'duration')), resultType: { type: 'double' } })
  addOutput('connectionDuration', durationName, 'double', 's')
  // 每个维度取当前资源异常和所有必需输入停报的最大扣分比例。
  const deductions: { key: string; weight: string }[] = dimensions.map(dimension => {
    const key = `${dimension.id}Deduction`
    const reports = dimension.sources.map(item => `${item.key}Reporting`)
    const anyReport = (...states: number[]) => or(...reports.flatMap(report => states.map(state => eq(ref(report), number(state)))))
    const abnormal = ref(dimension.id)
    addRule(key, suffix(dimension.name, text('扣分比例', 'deduction rate', '減点率')), {
      inputs: [input(dimension.id, 'optional', observedAge), ...reports.map(report => input(report, 'optional'))],
      expressionTree: tree(when(or(eq(abnormal, boolean(true)), anyReport(5, 6)), fullPenalty,
        when(anyReport(2, 3), partialPenalty,
          when(and(eq(abnormal, boolean(false)), ...reports.map(report => eq(ref(report), number(1)))), noPenalty, absent)))),
      resultType: { type: 'int', min: 0, max: 100 },
    })
    return { key, weight: dimension.weight }
  })
  const connectionDeduction = 'connectionDeduction'
  // 已确认达到阈值的掉线才扣分；历史缺口既不阻塞评分，也不代表稳定。
  addRule(connectionDeduction, suffix(conn, text('扣分比例', 'deduction rate', '減点率')), {
    inputs: [input('connection', 'optional'), input('connectionHealth', 'optional')],
    expressionTree: tree(when(ne(connectionSeconds, absent),
      when(eq(connectionState, number(0)),
        when(gt(connectionSeconds, param('mt')), fullPenalty, when(gt(connectionSeconds, param('st')), partialPenalty, noPenalty)),
        when(and(eq(connectionState, number(1)), ge(connectionSeconds, recoveryTime)),
          when(and(eq(ref('metricValues', 'connectionHealth', 'evaluationTime'), now), eq(ref('connectionHealth'), onlineWithDisruptions)),
            partialPenalty, noPenalty), absent)),
      absent)),
    resultType: { type: 'int', min: 0, max: 100 },
  })
  deductions.push({ key: connectionDeduction, weight: 'wl' })
  const totalWeight = sum(deductions.map(item => param(item.weight)))
  const hundred = { type: 'literal', valueType: 'double', value: '100.0' }
  const retained = sum(deductions.map(item => binary('multiply', param(item.weight), binary('subtract', hundred, ref(item.key)))))
  const weightedScore = binary('divide', retained, totalWeight)
  // Deductions are clock decisions: their input observation may be old by design.
  // Require the current evaluation, not a recent source timestamp.
  const rawScoreKey = 'rawHealthScore'
  addRule(rawScoreKey, text('取整前健康分', 'Unrounded health score', '丸め前の健全性スコア'), { inputs: deductions.map(item => input(item.key)),
    expressionTree: tree(when(and(timingsValid, gt(partialPenalty, noPenalty), lt(partialPenalty, fullPenalty),
      ...deductions.flatMap(item => [gt(param(item.weight), noPenalty), eq(ref('metricValues', item.key, 'evaluationTime'), now)])),
      weightedScore, absent)),
    resultType: { type: 'double', min: 0, max: 100 },
  })
  const rawScore = ref(rawScoreKey)
  const hasCurrentScore = and(ne(rawScore, absent), eq(ref('metricValues', rawScoreKey, 'evaluationTime'), now))
  addRule('healthScore', scoreName, { inputs: [input(rawScoreKey, 'optional')],
    expressionTree: tree(when(hasCurrentScore, { type: 'call', function: 'math.round', arguments: [rawScore] }, absent)),
    resultType: { type: 'int', min: 0, max: 100 },
  })
  addRule('healthLevel', healthLevelName, { inputs: [input(rawScoreKey, 'optional')],
    expressionTree: tree(healthLevelExpression(rawScore, hasCurrentScore)), resultType: healthLevelType(put),
  })
  addOutput('healthLevel', healthLevelName, 'enum')
  // The trial contains first-report timeout, online reporting gaps, extended offline and recovery.
  let stateSince = start - 3600_000
  let previousConnection = 1
  for (let minute = 0; minute <= lastMinute; minute++) {
    const time = start + minute * 60_000
    const value = [4, 9, 13].includes(minute) || (minute >= 15 && minute < 28) ? 0 : 1
    if (previousConnection !== value) stateSince = time
    previousConnection = value
    simulation.samples.push({ thingType: 'device', thingId: gateway, metricId: '$online', sampleId: `connection-${minute}`,
      value, eventTime: time, ingestTime: time, processTime: time, quality: { valid: true, attributes: { stateSince } } })
  }
  addGatewayResultFacts(target, simulation, readings, observedAge, schedule, put, [
    ...dimensions.map(({ id, weight, scoreLabel }) => ({ id: `${id}Deduction`, weight, name: scoreLabel })),
    { id: connectionDeduction, weight: 'wl', name: text('平台连接', 'Platform connection', 'プラットフォーム接続') },
  ], onlineRecoverySeconds)
  target.options!.inputHints = Object.fromEntries(target.inputDefinitions.map(item => [item.id, {
    sources: [item.id === 'connectionState' ? 'builtin' : 'property'],
    recommendedPropertyId: mappings[item.id].id,
  }]))
  simulation.samples.sort((left, right) => Number(left.processTime) - Number(right.processTime))
  return { ...gatewayResourceStarter, template: target, simulation, description: String(target.options!.description) }
}
