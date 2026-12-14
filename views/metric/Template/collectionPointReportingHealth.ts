import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { text, type Text, ref, param, number, boolean, absent, binary, eq, ne, ge, le, lt, gt, and, or, when, tree, input, schedule, now, enabledAt, seconds, since, knownActivation, monitoring } from './healthRuleExpressions'

const id = 'collection-point-reporting-health'
const name = text('采集点位上报健康', 'Collection point reporting health', '収集点の報告健全性')
const description = text('监测单个设备数值属性的首报超时、停报、周期样本偏少及到达延迟。',
  'Monitor one numeric device property for first-report timeout, silence, too few periodic samples and delivery delay.',
  '単一のデバイス数値プロパティについて、初回報告の期限超過、報告停止、定期サンプル不足と到達遅延を監視します。')
const notes = text(
  '在数采子设备详情创建指标，每个需要监测的属性建一条配置。每分钟评估；三个阈值可分别调整。漏报按近 10 分钟样本数判断，不逐周期核对、不单独去重；变化上报的属性将最低样本数设为 0。到达延迟只用同一笔观测的明确采集时间和平台接收时间，缺少时间不出结果。仅观察平台收到的属性，不判断网关映射或转发链路。',
  'Create a configuration on the collection device for each property to monitor. Evaluates every minute; each of the three thresholds is editable. The 10-minute sample count is neither a per-period check nor separately deduplicated. Set the minimum to 0 for change-only reporting. Delay requires explicit acquisition and platform receipt times from the same observation. This observes platform property reports, not gateway membership or forwarding.',
  '収集デバイスで、監視対象プロパティごとに設定を作成します。毎分評価し、3 種類のしきい値は変更可能です。直近 10 分の件数は各周期の照合や重複排除を行いません。変化時のみ報告する場合は最小件数を 0 に設定します。遅延には同一観測の収集時刻とプラットフォーム受信時刻が必要です。ゲートウェイのマッピングや転送は判定しません。',
)
const messages: Record<string, Text> = { name, description, notes }
const label = (key: string, value: Text) => { messages[key] = value; return value.zh }
const point = 'point'
const template: MetricTemplate = {
  id: `iot-${id}`, version: '1', name: name.zh, thingType: 'device', enabled: true,
  inputDefinitions: [{ id: point, name: label('input.point.name', text('本设备的数采属性', 'Collection property on this device', 'このデバイスの収集プロパティ')),
    presence: 'optional', valueType: { type: 'double' } }],
  parameterDefinitions: [], parameters: {}, definitions: [], outputs: [],
  options: { description: description.zh, notes: notes.zh, i18nMessages: messages, inputHints: { point: { sources: ['property'] } },
    presentation: { settings: { primaryOutput: 'reportingState', summaryOutputs: ['ageSeconds', 'sampleShortage', 'delayExceeded'] } } },
}
function parameter(key: string, names: Text, defaultValue: number, min: number, max: number, unit?: string) {
  template.parameterDefinitions.push({ id: key, name: label(`parameter.${key}.name`, names), valueType: { type: 'int', min, max, unit }, expands: { defaultValue, editable: true } })
}
function rule(key: string, names: Text, fields: Record<string, unknown>) {
  template.definitions.push({ id: key, name: label(`rule.${key}.name`, names), type: 'composite', window: schedule, ...fields })
}
function output(key: string, names: Text, valueType: string, unit?: string, publish = false) {
  template.outputs.push({ metricId: key, label: label(`output.${key}.label`, names), valueType, unit, persist: true, publish })
}
parameter('silenceSeconds', text('最长无新数据间隔', 'Maximum time without new data', '無報告時間上限'), 3600, 60, 43_200, 's')
parameter('minimumSamples', text('10 分钟最低样本数（0 不检查）', 'Minimum samples per 10 min (0 disables)', '10 分間の最小件数（0 で無効）'), 8, 0, 600)
parameter('delaySeconds', text('到达延迟上限', 'Maximum delivery delay', '到達遅延上限'), 30, 1, 3600, 's')

const observed = ref('metricValues', point, 'inputTimeEnd')
const hasObservation = and(ne(ref(point), absent), ne(observed, absent), ge(observed, enabledAt), ge(now, observed))
const silence = param('silenceSeconds')
// Once the bounded historical read cannot cover activation, absence cannot prove no first report.
const fallback = when(gt(since(enabledAt), number(86_400)), number(4),
  when(gt(since(enabledAt), silence), number(2), number(0)))
const reportingName = text('点位上报状态', 'Point reporting state', '収集点の報告状態')
rule('reportingState', reportingName, { inputs: [input(point, 'optional')],
  expressionTree: tree(when(knownActivation, when(hasObservation,
    when(gt(since(observed), silence), number(3), number(1)), fallback), number(4))),
  resultType: { type: 'enum', valueType: { type: 'int' }, elements: monitoring.map((item, value) => ({
    value, text: label(`rule.reportingState.result.enum.${value}`, item), textI18n: item,
  })) } })
output('reportingState', reportingName, 'enum', undefined, true)
const ageName = text('距最近采集观测时长', 'Time since the last observation', '最終観測からの経過時間')
rule('ageSeconds', ageName, { inputs: [input(point, 'optional')],
  expressionTree: tree(when(and(knownActivation, hasObservation), since(observed), absent)), resultType: { type: 'double' } })
output('ageSeconds', ageName, 'double', 's')

const countKey = 'countAtReport'
// Clock ticks check inactivity separately; they must not insert synthetic samples into the window.
rule(countKey, text('上次上报时的近 10 分钟样本数', '10-minute sample count at last report', '最終報告時の直近 10 分間の件数'), {
  type: 'feature', sourceMetric: point, inputs: [input(point, 'optional')], aggregation: 'count',
  window: { mode: 'time', timeMode: 'event', emitPolicy: 'onEvent', size: 'PT10M', maxEntries: 1024 }, resultType: { type: 'long' },
})
const countTime = ref('metricValues', countKey, 'inputTimeEnd')
const emptyWindow = or(and(hasObservation, ge(since(observed), number(600))),
  and(eq(ref(point), absent), ge(since(enabledAt), number(600)), le(since(enabledAt), number(86_400))))
const fullAtReport = and(ne(ref(countKey), absent), ne(countTime, absent), ge(countTime, binary('add', enabledAt, number(600_000))))
const latestCount = and(fullAtReport, eq(countTime, observed))
const countName = text('10 分钟样本数（最近可用）', '10-minute sample count (last available)', '10 分間の件数（直近の有効値）')
rule('sampleCount', countName, { inputs: [input(point, 'optional'), input(countKey, 'optional')],
  expressionTree: tree(when(knownActivation, when(emptyWindow, number(0), when(fullAtReport, ref(countKey), absent)), absent)),
  resultType: { type: 'long' } })
output('sampleCount', countName, 'long')
const shortage = text('样本数低于预期', 'Fewer samples than expected', 'サンプル数不足')
const minimum = param('minimumSamples')
// A confirmed shortfall remains a valid upper bound until another sample arrives.
rule('sampleShortage', shortage, { inputs: [input(point, 'optional'), input(countKey, 'optional')],
  expressionTree: tree(when(and(knownActivation, gt(minimum, number(0))),
    when(or(emptyWindow, and(latestCount, lt(ref(countKey), minimum))), boolean(true),
      when(and(latestCount, le(since(observed), number(60))), boolean(false), absent)), absent)), resultType: { type: 'boolean' } })
output('sampleShortage', shortage, 'boolean', undefined, true)

const delayKey = 'delayAtReport'
const source = ref('metricValues', point, 'tags', 'sourceTime')
const received = ref('metricValues', point, 'ingestTime')
// Evaluate on the live observation before history reads can lose explicit source-time evidence.
rule(delayKey, text('该笔数据的采集到达延迟', 'Delivery delay at receipt', '受信時の到達遅延'), {
  sourceMetric: point, inputs: [input(point, 'optional')],
  window: { mode: 'latestN', size: '1', timeMode: 'processing', emitPolicy: 'onEvent' },
  expressionTree: tree(when(and(knownActivation, hasObservation, ne(source, absent), ne(received, absent), gt(source, number(0)),
    eq(source, observed), ge(received, source), ge(now, received)), seconds(binary('subtract', received, source)), absent)),
  resultType: { type: 'double' },
})
const delayName = text('采集到达延迟', 'Collection delivery delay', '収集から到達までの遅延')
rule('deliveryDelay', delayName, { inputs: [input(point, 'optional'), input(delayKey, 'optional')],
  expressionTree: tree(when(and(knownActivation, hasObservation, ne(ref(delayKey), absent), eq(ref('metricValues', delayKey, 'inputTimeEnd'), observed),
    le(since(observed), silence)), ref(delayKey), absent)), resultType: { type: 'double' } })
output('deliveryDelay', delayName, 'double', 's')
const delayExceeded = text('到达延迟超限', 'Excessive delivery delay', '到達遅延超過')
rule('delayExceeded', delayExceeded, { inputs: [input('deliveryDelay', 'optional')],
  expressionTree: tree(when(ne(ref('deliveryDelay'), absent), gt(ref('deliveryDelay'), param('delaySeconds')), absent)), resultType: { type: 'boolean' } })
output('delayExceeded', delayExceeded, 'boolean', undefined, true)

const child = 'example-collection-device'
const property = 'pressure'
const start = 1_794_800_000_000
const reports = Array.from({ length: 24 }, (_, minute) => {
  if (minute < 6 || (minute >= 10 && minute < 16)) return []
  const time = start + minute * 60_000
  const received = time + (minute >= 17 && minute < 20 ? 30_500 : 2_500)
  return [{ thingType: 'device', thingId: child, metricId: property, sampleId: `${point}-${minute}`, value: 21,
    eventTime: time, ingestTime: received, processTime: received, quality: { valid: true }, tags: { sourceTime: time } }]
}).flat()

export const collectionPointReportingHealth: MetricTemplateStarter = {
  id, name: name.zh, description: description.zh, groupId: 'connectivity', icon: 'ClockCircleOutlined',
  providerName: '通用 IoT 模板', providerNameI18n: text('通用 IoT 模板', 'General IoT templates', '汎用 IoT テンプレート'),
  groupName: '连接与通信', groupNameI18n: text('连接与通信', 'Connectivity', '接続と通信'), template,
  simulation: {
    configuration: { ownerType: 'device', ownerId: child, targetType: 'device', targetId: child, slot: 'example',
      templateId: template.id, templateVersion: template.version, state: 'disabled', revision: 0, enabledAt: start,
      parameters: { silenceSeconds: 240 }, inputMappings: { point: { kind: 'property', id: property } } },
    // The simulator starts at its first record. An invalid, empty record opens the clock without supplying a first report.
    samples: [{ thingType: 'device', thingId: child, metricId: property, sampleId: 'example-clock-start', value: null,
      eventTime: start, ingestTime: start, processTime: start, quality: { valid: false } }, ...reports],
    endAt: start + 24 * 60_000,
  },
}
