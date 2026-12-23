import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { absent, and, binary, boolean, eq, ge, gt, input, le, lt, ne, now, number, or, param, ref, schedule, seconds, text, tree, when, type Text } from './healthRuleExpressions'
import { healthStatusIcon } from './healthLevel'

const id = 'battery-endurance'
const icon = 'ThunderboltOutlined'
const name = text('电池续航与换电窗口', 'Battery endurance and replacement window', '電池稼働時間と交換時期')
const description = text('按剩余电量、平台观测到的活动量和可选温度修正，估算到安全余量的剩余续航。',
  'Estimate endurance to the safety reserve from remaining charge, platform-observed activity and optional temperature correction.',
  '残量、プラットフォームで観測した活動量、および任意の温度補正から、安全余量までの稼働時間を見積もります。')
const notes = text('活动量是指定属性在统计周期内的平台历史样本数，不等于设备真实发送次数、失败重传次数或实际耗电量。参考满电续航和参考日样本数必须按电池型号、上报策略及参考工况确认。温度修正仅在启用后、温度读数与参数都有效时参与估算；地区气温可作为环境参考，不能等同于设备实际温度；天气自动刷新需由来源保障。',
  'Activity is the platform history-sample count of the selected property in the statistics period. It is not a device-side send count, failed retry count, or measured energy use. Confirm the reference full-charge endurance and daily sample count for the battery model, reporting strategy and reference conditions. Temperature correction applies only when enabled and both its reading and settings are valid; regional air temperature may be used as an environmental reference, not as the actual device temperature; automatic weather refresh must be provided by the source.',
  '活動量は、指定プロパティの統計期間内におけるプラットフォーム履歴サンプル数です。端末側の送信回数、失敗した再送回数、実測消費電力とは異なります。満充電時の基準稼働日数と1日あたりの基準サンプル数は、電池型式、報告方針、基準条件に応じて確認してください。温度補正は有効化され、観測値と設定が有効な場合だけ適用します。地域の気温は環境の参考値であり、機器の実際の温度とは異なります。天気の自動更新はデータソース側で行う必要があります。')
const messages: Record<string, Text> = { name, description, notes }
const label = (key: string, value: Text) => { messages[key] = value; return value.zh }
const battery = 'battery'
const activity = 'activity'
const temperature = 'temperature'
const periodKey = 'p'
const minute = 60_000
const day = 24 * 60 * minute
const template: MetricTemplate = {
  id: `iot-${id}`, version: '4', name: name.zh, thingType: 'device', enabled: true,
  inputDefinitions: [
    { id: battery, name: label('input.battery.name', text('剩余电量', 'Remaining battery charge', '残量')), valueType: { type: 'double', unit: '%' }, presence: 'optional' },
    { id: activity, name: label('input.activity.name', text('活动量计数属性', 'Activity-count property', '活動量計数プロパティ')), presence: 'optional', lookbackParameter: periodKey, source: { lookback: 'PT24H', maxPoints: 4096 } },
    { id: temperature, name: label('input.temperature.name', text('环境温度', 'Ambient temperature', '周囲温度')), valueType: { type: 'double' }, presence: 'optional' },
  ],
  parameterDefinitions: [], parameters: {}, definitions: [], outputs: [],
  options: { category: 'maintenance', icon, description: description.zh, notes: notes.zh, i18nMessages: messages,
    inputHints: { [battery]: { sources: ['property'] }, [activity]: { sources: ['property'] }, [temperature]: { sources: ['property'] } },
    presentation: { settings: { primaryOutput: 'enduranceState', summaryOutputs: ['activityCount'] } } },
}

function parameter(id: string, name: Text, valueType: MetricTemplate['parameterDefinitions'][number]['valueType'], defaultValue?: number | boolean, expands: Record<string, unknown> = {}) {
  template.parameterDefinitions.push({ id, name: label(`parameter.${id}.name`, name), valueType, expands: { editable: true, ...expands, ...(defaultValue === undefined ? {} : { defaultValue }) } })
}
parameter(periodKey, text('活动量统计周期', 'Activity statistics period', '活動量の集計期間'), { type: 'long', min: minute, max: 7 * day }, day, { editor: 'durationMillis' })
parameter('l', text('参考满电续航', 'Reference full-charge endurance', '満充電時の基準稼働日数'), { type: 'double', min: 0.0001, unit: '天' }, 365)
parameter('d', text('参考日样本数', 'Reference daily sample count', '基準日次サンプル数'), { type: 'double', min: 0.0001, unit: '次/天' }, 24)
parameter('r', text('安全电量余量', 'Safety battery reserve', '安全残量'), { type: 'double', min: 0, max: 99.9999, unit: '%' }, 10)
parameter('a', text('建议换电提前量', 'Replacement lead time', '交換推奨の前倒し期間'), { type: 'double', min: 0, unit: '天' }, 14)
parameter('u', text('紧急换电提前量', 'Urgent replacement lead time', '緊急交換の前倒し期間'), { type: 'double', min: 0, unit: '天' }, 3)
parameter('h', text('电量观测有效时长', 'Battery-reading validity', '残量観測の有効期間'), { type: 'long', min: minute, max: 7 * day }, 6 * 60 * minute, { editor: 'durationMillis' })
parameter('t', text('启用温度修正', 'Enable temperature correction', '温度補正を有効化'), { type: 'boolean' }, false)
parameter('tl', text('温度参考下限', 'Temperature reference lower bound', '温度基準下限'), { type: 'double' }, undefined, { unitFromInput: temperature })
parameter('tu', text('温度参考上限', 'Temperature reference upper bound', '温度基準上限'), { type: 'double' }, undefined, { unitFromInput: temperature })
parameter('tf', text('范围外耗电倍率', 'Out-of-range consumption factor', '範囲外の消費倍率'), { type: 'double', min: 1 }, 1.2)
parameter('th', text('温度观测有效时长', 'Temperature-reading validity', '温度観測の有効期間'), { type: 'long', min: minute, max: 7 * day }, 90 * minute, { editor: 'durationMillis' })

const countKey = 'historyCount'
template.definitions.push({ id: countKey, name: label('rule.historyCount.name', text('活动量历史样本数', 'Activity history sample count', '活動量の履歴サンプル数')), type: 'composite', inputs: [{ ...input(activity, 'optional'), id: 'point' }], window: schedule,
  calculator: { provider: 'historySampleCount', providerVersion: '1', inputTypes: { point: { type: 'array', elementType: { type: 'string' } } }, outputType: { type: 'long' } }, resultType: { type: 'long' } })

const subtract = (left: object, right: object) => binary('subtract', left, right)
const multiply = (left: object, right: object) => binary('multiply', left, right)
const divide = (left: object, right: object) => binary('divide', left, right)
const max = (left: object, right: object) => ({ type: 'call', function: 'math.max', arguments: [left, right] })
const zero = number(0), one = number(1), hundred = number(100)
const fromThisEvaluation = (key: string) => and(ne(ref(key), absent), eq(ref('metricValues', key, 'evaluationTime'), now))
const batteryValue = ref(battery), batteryTime = ref('metricValues', battery, 'inputTimeEnd')
const batteryObserved = and(ne(batteryValue, absent), ne(batteryTime, absent), gt(batteryTime, zero), ge(now, batteryTime))
const batteryFresh = and(batteryObserved, lt(subtract(now, batteryTime), param('h')), ge(batteryValue, zero), le(batteryValue, hundred))
const count = ref(countKey), countReady = and(fromThisEvaluation(countKey), gt(count, zero))
const temperatureEnabled = eq(param('t'), boolean(true))
const temperatureValue = ref(temperature), temperatureTime = ref('metricValues', temperature, 'inputTimeEnd')
const temperatureFresh = and(ne(temperatureValue, absent), ne(temperatureTime, absent), gt(temperatureTime, zero), ge(now, temperatureTime), lt(subtract(now, temperatureTime), param('th')))
const temperatureParameters = and(ne(param('tl'), absent), ne(param('tu'), absent), le(param('tl'), param('tu')), ge(param('tf'), one))
const temperatureReady = or(eq(temperatureEnabled, boolean(false)), and(temperatureFresh, temperatureParameters))
const validParameters = and(gt(param('l'), zero), gt(param('d'), zero), ge(param('r'), zero), lt(param('r'), hundred), ge(param('a'), zero), ge(param('u'), zero), le(param('u'), param('a')), gt(param(periodKey), zero), gt(param('h'), zero), gt(param('th'), zero), or(eq(temperatureEnabled, boolean(false)), temperatureParameters))
const outsideTemperature = or(lt(temperatureValue, param('tl')), gt(temperatureValue, param('tu')))
const temperatureFactor = when(and(temperatureEnabled, outsideTemperature), param('tf'), one)
const usableBatteryFraction = divide(max(zero, subtract(batteryValue, param('r'))), subtract(hundred, param('r')))
const daysKey = 'remainingDays'
// Both the period and the sample count are integers; keep the activity adjustment fractional.
const activityAdjustment = divide(param(periodKey), multiply(count, { type: 'literal', valueType: 'double', value: String(day) }))

function definition(key: string, names: Text, expression: object, resultType: Record<string, unknown>, dependencies: string[]) {
  template.definitions.push({ id: key, name: label(`rule.${key}.name`, names), type: 'composite', window: schedule, inputs: dependencies.map(item => input(item, 'optional')), expressionTree: tree(expression), resultType })
}
function output(key: string, names: Text, expression: object, resultType: Record<string, unknown>, options: { dependencies?: string[]; persist?: boolean; hint?: Text; cardOptions?: Record<string, unknown> } = {}) {
  definition(key, names, expression, resultType, options.dependencies || [daysKey])
  template.outputs.push({ metricId: key, label: label(`output.${key}.label`, names), valueType: String(resultType.type), unit: resultType.unit as string | undefined, persist: options.persist ?? true, publish: false,
    ...(options.hint ? { displayHint: options.hint } : {}), ...(options.cardOptions ? { options: options.cardOptions } : {}) })
}

// The structured-expression compiler limits every tree to 128 nodes. Keep these internal
// definitions separate so a formula change cannot turn the published endurance rule into one
// large, repeated AST. They are intentionally not template outputs.
const modelParametersKey = 'modelParametersValid'
const batteryEvidenceKey = 'batteryEvidenceReady'
const activityEvidenceKey = 'activityEvidenceReady'
const temperatureEvidenceKey = 'temperatureEvidenceReady'
const estimateAvailableKey = 'estimateAvailable'
const usableFractionKey = 'usableBatteryFraction'
const temperatureFactorKey = 'temperatureFactor'
definition(modelParametersKey, text('模型参数有效', 'Model parameters valid', 'モデルパラメーターが有効'), validParameters, { type: 'boolean' }, [])
definition(batteryEvidenceKey, text('电量依据可用', 'Battery evidence ready', '残量根拠が利用可能'), batteryFresh, { type: 'boolean' }, [battery])
definition(activityEvidenceKey, text('活动量依据可用', 'Activity evidence ready', '活動量根拠が利用可能'), countReady, { type: 'boolean' }, [countKey])
definition(temperatureEvidenceKey, text('温度依据可用', 'Temperature evidence ready', '温度根拠が利用可能'), temperatureReady, { type: 'boolean' }, [temperature])
definition(estimateAvailableKey, text('续航可估算', 'Endurance estimate available', '稼働時間を推定可能'), and(ref(modelParametersKey), ref(batteryEvidenceKey), ref(activityEvidenceKey), ref(temperatureEvidenceKey)), { type: 'boolean' }, [modelParametersKey, batteryEvidenceKey, activityEvidenceKey, temperatureEvidenceKey])
definition(usableFractionKey, text('可用电量比例', 'Usable battery fraction', '利用可能な残量比率'), usableBatteryFraction, { type: 'double', min: 0, max: 1 }, [battery])
definition(temperatureFactorKey, text('温度耗电倍率', 'Temperature consumption factor', '温度消費倍率'), temperatureFactor, { type: 'double', min: 1 }, [temperature])
definition(daysKey, text('预计剩余续航', 'Estimated remaining endurance', '推定残り稼働日数'), when(ref(estimateAvailableKey),
  divide(multiply(multiply(multiply(ref(usableFractionKey), param('l')), param('d')), activityAdjustment), ref(temperatureFactorKey)), absent),
{ type: 'double', min: 0, unit: '天' }, [estimateAvailableKey, usableFractionKey, countKey, temperatureFactorKey])
const hasDays = fromThisEvaluation(daysKey)
const enduranceLabel = text('预计剩余续航', 'Estimated remaining endurance', '推定残り稼働日数')
const stateItems = [
  { value: 0, name: text('续航充足', 'Endurance sufficient', '稼働時間は十分'), icon: healthStatusIcon.normal },
  { value: 1, name: text('进入换电窗口', 'Replacement window open', '交換推奨期間'), icon: healthStatusIcon.attention },
  { value: 2, name: text('需尽快换电', 'Replace soon', '早急な交換が必要'), icon: healthStatusIcon.abnormal },
  { value: 3, name: text('已到安全余量', 'At safety reserve', '安全余量に到達'), icon: healthStatusIcon.critical },
  { value: 4, name: text('无法估算', 'Unable to estimate', '推定不能'), icon: healthStatusIcon.unknown },
]
output('enduranceState', text('电池续航状态', 'Battery endurance status', '電池稼働状態'), when(hasDays, when(le(ref(daysKey), zero), number(3), when(le(ref(daysKey), param('u')), number(2), when(le(ref(daysKey), param('a')), number(1), zero))), number(4)),
  { type: 'enum', valueType: { type: 'int' }, elements: stateItems.map(item => ({ value: item.value, text: label(`rule.enduranceState.result.enum.${item.value}`, item.name), textI18n: item.name, icon: item.icon })) },
  { cardOptions: { cardTrendInput: battery, cardReading: { detailOutput: daysKey, detailLabel: enduranceLabel, detailMatch: 'evaluation', detailDecimals: 1 } },
    hint: text('按预计到达安全电量余量的天数判定。缺少新鲜电量、活动量历史样本，或已启用但缺少有效温度修正依据时，不输出估算，显示「无法估算」。', 'Classified by estimated days until the safety reserve. It is Unable to estimate when fresh battery data, activity history samples, or enabled temperature-correction evidence is unavailable.', '安全残量に達するまでの推定日数で判定します。新鮮な残量、活動量履歴、または有効化した温度補正の根拠が不足する場合は推定せず、「推定不能」と表示します。') })
template.outputs.push({ metricId: daysKey, label: label('output.remainingDays.label', enduranceLabel),
  valueType: 'double', unit: '天', persist: true, publish: false,
  displayHint: text('以参考满电续航和参考日样本数为基线，并用统计周期内的平台历史样本数修正。它是维护估算，不是电池寿命或安全承诺。', 'Uses the reference full-charge endurance and daily sample count, adjusted by platform history samples in the statistics period. It is a maintenance estimate, not a battery-life or safety guarantee.', '満充電時の基準稼働日数と基準日次サンプル数を基に、統計期間のプラットフォーム履歴サンプル数で補正します。これは保守上の推定であり、寿命や安全の保証ではありません。') })
output('activityCount', text('活动量样本数', 'Activity sample count', '活動量サンプル数'), when(fromThisEvaluation(countKey), count, absent), { type: 'long' },
  { dependencies: [countKey], persist: false, hint: text('统计周期内指定属性的可读历史样本数，是平台观测到的活动量代理。不能当作真实发送、重传或耗电计数。', 'Readable history samples of the selected property in the statistics period. This is a proxy for platform-observed activity, not an actual send, retry, or energy count.', '統計期間における指定プロパティの読み取り可能な履歴サンプル数です。プラットフォーム観測上の活動量の代理であり、実送信、再送、消費電力の回数ではありません。') })
output('batteryObservationAge', text('电量观测距今', 'Battery-reading age', '残量観測からの経過時間'), when(batteryObserved, seconds(subtract(now, batteryTime)), absent), { type: 'double', unit: 's' },
  { dependencies: [battery], persist: false, hint: text('最近电量观测的原始时间距本次评估的秒数；达到电量观测有效时长即不再用于估算。', 'Seconds from the original battery-reading timestamp to this evaluation; it cannot be used once the configured validity expires.', '最新の残量観測の元時刻から今回の評価までの秒数です。設定した有効期間に達すると推定には使用しません。') })
const temperatureStateItems = [
  { value: 0, name: text('未启用', 'Not enabled', '無効'), icon: healthStatusIcon.unknown },
  { value: 1, name: text('处于参考范围', 'Within reference range', '基準範囲内'), icon: healthStatusIcon.normal },
  { value: 2, name: text('已应用范围外修正', 'Out-of-range correction applied', '範囲外補正を適用'), icon: healthStatusIcon.attention },
  { value: 3, name: text('温度依据不足', 'Temperature evidence unavailable', '温度根拠不足'), icon: healthStatusIcon.unknown },
  { value: 4, name: text('温度修正配置无效', 'Invalid temperature settings', '温度補正設定が無効'), icon: healthStatusIcon.unknown },
]
output('temperatureAdjustment', text('温度修正状态', 'Temperature-correction status', '温度補正状態'), when(eq(temperatureEnabled, boolean(false)), zero, when(temperatureParameters, when(temperatureFresh, when(outsideTemperature, number(2), one), number(3)), number(4))),
  { type: 'enum', valueType: { type: 'int' }, elements: temperatureStateItems.map(item => ({ value: item.value, text: label(`rule.temperatureAdjustment.result.enum.${item.value}`, item.name), textI18n: item.name, icon: item.icon })) },
  { dependencies: [temperature], persist: false, hint: text('温度可以绑定被评估设备或其他有权限设备的属性，也可以绑定地区气温。地区气温仅作为环境参考。范围外耗电倍率只在启用温度修正、温度新鲜且配置有效时参与续航估算。', 'Temperature may bind a property on the assessed device or another permitted device, or regional air temperature as an environmental reference. The out-of-range consumption factor affects endurance only when correction is enabled, the reading is fresh, and settings are valid.', '温度は評価対象デバイス、権限のある別デバイスのプロパティ、または環境の参考値として地域の気温にバインドできます。範囲外の消費倍率は、補正が有効で、観測値が新鮮かつ設定が有効な場合だけ稼働時間の推定に使われます。') })

const device = 'example-battery-device'
const temperatureDevice = 'example-weather-station'
const start = 1_794_800_000_000
const samples = [
  { thingType: 'device', thingId: device, metricId: 'batteryLevel', sampleId: 'battery-0', unit: '%', value: 68, eventTime: start, ingestTime: start, processTime: start, quality: { valid: true } },
  { thingType: 'device', thingId: temperatureDevice, metricId: 'ambientTemperature', sampleId: 'temperature-0', unit: '°C', value: 35, eventTime: start, ingestTime: start, processTime: start, quality: { valid: true } },
  ...Array.from({ length: 24 }, (_, index) => { const time = start + (index + 1) * 60 * minute; return { thingType: 'device', thingId: device, metricId: 'telemetry', sampleId: `activity-${index}`, value: index, eventTime: time, ingestTime: time, processTime: time, quality: { valid: true } } }),
]
export const batteryEndurance: MetricTemplateStarter = {
  id, name: name.zh, description: description.zh, groupId: 'maintenance', icon, groupName: '维护与寿命', groupNameI18n: text('维护与寿命', 'Maintenance and service life', '保守と寿命'),
  providerName: '通用 IoT 模板', providerNameI18n: text('通用 IoT 模板', 'General IoT templates', '汎用 IoT テンプレート'), template,
  simulation: { configuration: { ownerType: 'device', ownerId: device, targetType: 'device', targetId: device, slot: 'example', state: 'disabled', revision: 0, templateId: template.id, templateVersion: template.version, enabledAt: start,
    inputMappings: { battery: { kind: 'property', id: 'batteryLevel' }, activity: { kind: 'property', id: 'telemetry' }, temperature: { kind: 'property', thingId: temperatureDevice, id: 'ambientTemperature' } }, parameters: { p: day, l: 365, d: 24, r: 10, a: 14, u: 3, h: 6 * 60 * minute, t: true, tl: 5, tu: 30, tf: 1.2, th: 60 * minute } }, samples, endAt: start + day },
}
