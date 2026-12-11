import type { MetricCalculatorSpec, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'

type Text = { zh:string; en:string; ja:string }
const text = (zh:string, en:string, ja:string):Text => ({ zh, en, ja })

/** Reuse the connection owner and its single statistics calculation. */
export function communicationStateStarter(source: MetricTemplateStarter): MetricTemplateStarter {
  const starter = structuredClone(source)
  const target = starter.template
  const name = text('设备在线情况', 'Device connectivity', 'デバイスの接続状況')
  const description = text('查看设备当前在线状态、连续时长及近 24 小时连接情况。',
    'View current connectivity, continuous state duration and connection observations over the last 24 hours.',
    '現在の接続状態、状態の継続時間、直近 24 時間の接続状況を確認します。')
  const notes = text('适用于常在线设备。连续时长从确认的上下线起点计算，起点未知时显示至少已持续多久。在线率按近 24 小时有记录的在线和离线时长计算；缺少记录的时间另行说明，不补成在线或离线。掉线次数只计确认的在线到离线变化。真实上下线记录持续到下一次变化，来源明确的有效期仍然生效。在线不代表正在作业；本结果不是 SLA。',
    'For normally connected devices. Continuous duration starts at a confirmed connection transition; an unknown start is shown as a minimum duration. The online ratio uses recorded online and offline time within the last 24 hours. Missing periods are shown separately, never filled as online or offline. Count only confirmed online-to-offline transitions. Authoritative state changes last until the next change, subject to explicit source expiry. Being online does not prove that the device is working. This is not an SLA.',
    '常時接続デバイス向けです。継続時間は確認済みの接続・切断の開始から計算し、開始が不明な場合は確認できた最短時間を表示します。オンライン率は直近 24 時間の記録済みオンライン・オフライン時間で計算します。記録の欠落は別に示し、どちらの状態にも補完しません。確認済みのオンラインからオフラインへの変化のみを数えます。正式な状態変更は次の変更まで継続し、ソースが明示した有効期限も適用します。オンラインは作業中を意味せず、SLA ではありません。')
  const names:Record<string,Text> = {
    currentConnection:text('当前在线状态', 'Current connection state', '現在の接続状態'),
    connectionStatistics:text('近 24 小时连接记录统计', 'Connection records over the last 24 hours', '直近 24 時間の接続記録統計'),
    observedOnlineRatio:text('近 24 小时在线率', 'Online ratio over the last 24 hours', '直近 24 時間のオンライン率'),
    windowDisconnectCount:text('近 24 小时掉线次数', 'Disconnects over the last 24 hours', '直近 24 時間の切断回数'),
  }
  const fields:Record<string,Text> = {
    activeDuration:text('近 24 小时已观测在线时长', 'Observed online duration over the last 24 hours', '直近 24 時間の観測済みオンライン時間'),
    inactiveDuration:text('近 24 小时已观测离线时长', 'Observed offline duration over the last 24 hours', '直近 24 時間の観測済みオフライン時間'),
    unknownDuration:text('近 24 小时未知时长', 'Unknown duration over the last 24 hours', '直近 24 時間の不明時間'),
    activeCount:text('近 24 小时确认上线次数', 'Confirmed connections over the last 24 hours', '直近 24 時間の確認済み接続回数'),
    inactiveCount:names.windowDisconnectCount,
    coverage:text('近 24 小时观测覆盖比例（0—1）', 'Observation coverage over the last 24 hours (0–1)', '直近 24 時間の観測カバー率（0～1）'),
  }
  starter.id = 'communication-state'
  starter.name = target.name = name.zh
  starter.description = description.zh
  target.id = 'iot-communication-state'
  target.version = '2'
  target.parameterDefinitions = []
  target.parameters = {}
  target.inputDefinitions = target.inputDefinitions.filter(item => item.id === 'connectionState')
  const input = target.inputDefinitions[0]
  input.source = { ...input.source, lookback:'PT24H' }
  input.historyReconciliation = 'PT5M'
  const keys = Object.keys(names)
  target.definitions = target.definitions.filter(item => keys.includes(String(item.id)))
  const statistics = target.definitions.find(item => item.id === 'connectionStatistics')!
  const calculator = statistics.calculator as MetricCalculatorSpec
  calculator.parameters = { ...calculator.parameters, duration:'PT24H' }
  const properties = calculator.outputType!.properties as Record<string,unknown>[]
  for (const field of properties) field.name = fields[String(field.id)].zh
  for (const rule of target.definitions) rule.name = names[String(rule.id)].zh
  target.outputs = target.outputs.filter(item => keys.includes(item.metricId))
  for (const output of target.outputs) {
    output.label = names[output.metricId].zh
    output.persist = output.metricId === 'currentConnection'
    output.publish = true
    output.options = { ...output.options, explain:false }
    if (output.persist) output.history = { mode:'onChange', deadband:0, intervalMillis:0, maxIntervalMillis:0 }
    else {
      delete output.history
      output.options.resultSummary = { kind:'coverage', unknown:'unknownDuration' }
    }
  }
  target.outputs.push({ metricId:'connectionStatistics', label:names.connectionStatistics.zh, valueType:'object', persist:false, publish:false, options:{ explain:false } })
  const options = target.options ||= {}
  const messages = Object.fromEntries(Object.entries(options.i18nMessages as Record<string,Text>).filter(([key]) =>
    key.startsWith('input.connectionState.') || keys.some(id => key.startsWith(`rule.${id}.`) || key === `output.${id}.label`)))
  Object.assign(messages, { name, description, notes, 'input.connectionState.name':text('设备在线状态', 'Device connection state', 'デバイスの接続状態') })
  input.name = messages['input.connectionState.name'].zh
  for (const [id, value] of Object.entries(names)) {
    messages[`rule.${id}.name`] = value
    messages[`output.${id}.label`] = value
  }
  for (const [id, value] of Object.entries(fields)) messages[`rule.connectionStatistics.output.field.${id}.name`] = value
  options.description = description.zh
  options.notes = notes.zh
  options.i18nMessages = messages
  options.presentation = { settings:{ primaryOutput:'currentConnection', summaryOutputs:['observedOnlineRatio','windowDisconnectCount'], resultFactsOutput:'connectionStatistics' } }
  options.inputHints = { connectionState:{ sources:['builtin'], recommendedPropertyId:'$online' } }
  if (starter.simulation) {
    const configuration = starter.simulation.configuration
    configuration.templateId = target.id
    configuration.templateVersion = target.version
    configuration.parameters = {}
    configuration.inputMappings = { connectionState:configuration.inputMappings.connectionState }
    const mapping = configuration.inputMappings.connectionState
    starter.simulation.samples = starter.simulation.samples.filter(sample =>
      sample.metricId === mapping.id && sample.thingType === mapping.thingType && sample.thingId === mapping.thingId)
  }
  return starter
}
