import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { absent, and, binary, boolean, eq, ge, gt, input, le, lt, ne, now, number, or, param, ref, schedule, seconds, text, tree, when, type Text } from './healthRuleExpressions'
import { healthStatusIcon } from './healthLevel'
import { batteryEndurancePresentation, batteryFactsId, estimateIssue } from './batteryEndurancePresentation'

const id = 'battery-endurance'
const icon = 'ThunderboltOutlined'
const name = text('电池续航与换电窗口', 'Battery endurance and replacement window', '電池稼働時間と交換時期')
const description = text('按剩余电量、平台观测到的活动量和可选温度修正，估算到安全余量的剩余续航。',
  'Estimate endurance to the safety reserve from remaining charge, platform-observed activity and optional temperature correction.',
  '残量、プラットフォームで観測した活動量、および任意の温度補正から、安全余量までの稼働時間を見積もります。')
const notes = text('活动量是指定属性在统计周期内的平台历史样本数，不等于设备真实发送次数、失败重传次数或实际耗电量。参考满电续航和参考日样本数必须按电池型号、上报策略及参考工况确认。温度修正仅在启用后、温度读数与参数都有效时参与估算。温度可绑定被评估设备或其他有权限设备的属性；地区气温可作为环境参考，不能等同于设备实际温度；天气自动刷新需由来源保障。',
  'Activity is the platform history-sample count of the selected property in the statistics period. It is not a device-side send count, failed retry count, or measured energy use. Confirm the reference full-charge endurance and daily sample count for the battery model, reporting strategy and reference conditions. Temperature correction applies only when enabled and both its reading and settings are valid. Bind temperature to a property of the assessed device or another permitted device; regional air temperature may be used as an environmental reference, not as the actual device temperature; automatic weather refresh must be provided by the source.',
  '活動量は、指定プロパティの統計期間内におけるプラットフォーム履歴サンプル数です。端末側の送信回数、失敗した再送回数、実測消費電力とは異なります。満充電時の基準稼働日数と1日あたりの基準サンプル数は、電池型式、報告方針、基準条件に応じて確認してください。温度補正は有効化され、観測値と設定が有効な場合だけ適用します。評価対象機器または参照権限のある別の機器のプロパティを温度に設定できます。地域の気温は環境の参考値であり、機器の実際の温度とは異なります。天気の自動更新はデータソース側で行う必要があります。')
const messages: Record<string, Text> = { name, description, notes }
const label = (key: string, value: Text) => { messages[key] = value; return value.zh }
const battery = 'battery'
const activity = 'activity'
const temperature = 'temperature'
const periodKey = 'p'
const minute = 60_000
const hour = 60 * minute
const day = 24 * hour
const activityHistoryLimit = 4096
const template: MetricTemplate = {
  id: `iot-${id}`, version: '5', name: name.zh, thingType: 'device', enabled: true,
  inputDefinitions: [
    { id: battery, name: label('input.battery.name', text('剩余电量', 'Remaining battery charge', '残量')), valueType: { type: 'double', unit: '%' }, presence: 'optional' },
    { id: activity, name: label('input.activity.name', text('活动量计数属性', 'Activity-count property', '活動量計数プロパティ')), presence: 'optional', lookbackParameter: periodKey, source: { lookback: 'PT24H', maxPoints: activityHistoryLimit } },
    { id: temperature, name: label('input.temperature.name', text('环境温度', 'Ambient temperature', '周囲温度')), valueType: { type: 'double' }, presence: 'optional' },
  ],
  parameterDefinitions: [], parameters: {}, definitions: [], outputs: [],
  options: { category: 'maintenance', icon, description: description.zh, notes: notes.zh, i18nMessages: messages,
    inputHints: { [battery]: { sources: ['property'] }, [activity]: { sources: ['property'] }, [temperature]: { sources: ['property'] } },
    presentation: { settings: { primaryOutput: 'enduranceState', summaryOutputs: ['activityCount'], resultFactsOutput: batteryFactsId } } },
}

function parameter(id: string, name: Text, description: Text, valueType: MetricTemplate['parameterDefinitions'][number]['valueType'], defaultValue?: number | boolean, expands: Record<string, unknown> = {}) {
  template.parameterDefinitions.push({ id, name: label(`parameter.${id}.name`, name), description: label(`parameter.${id}.description`, description),
    valueType, expands: { editable: true, ...expands, ...(defaultValue === undefined ? {} : { defaultValue }) } })
}
parameter(periodKey, text('活动量统计周期', 'Activity statistics period', '活動量の集計期間'),
  text(`回看指定属性历史样本的时长。每轮最多读取 ${activityHistoryLimit} 条，超出时本轮无法估算。`,
    `Lookback for samples of the selected property. The estimate is unavailable when more than ${activityHistoryLimit} samples must be read.`,
    `指定プロパティの履歴をさかのぼる期間です。${activityHistoryLimit} 件を超えると、その回は推定できません。`),
  { type: 'long', min: minute, max: 7 * day }, day, { editor: 'durationMillis' })
parameter('l', text('参考满电续航', 'Reference full-charge endurance', '満充電時の基準稼働日数'),
  text('该电池型号在参考工况下从满电到安全余量的天数，须与参考日样本数采用同一工况。',
    'Days from full charge to the safety reserve for this battery model under the same reference conditions as the daily sample count.',
    '同一型式の電池が基準条件で満充電から安全残量に達するまでの日数です。基準日次サンプル数と同じ条件を用います。'),
  { type: 'double', min: 0.0001, unit: '天' }, 365)
parameter('d', text('参考日样本数', 'Reference daily sample count', '基準日次サンプル数'),
  text('参考工况下一天内指定属性的历史样本数，须与活动量绑定属性及参考续航口径一致。',
    'Daily history samples under the reference conditions, using the same property and conditions as the endurance baseline.',
    '基準条件における指定プロパティの 1 日分の履歴サンプル数です。活動量と基準稼働日数の条件に合わせます。'),
  { type: 'double', min: 0.0001, unit: '次/天' }, 24)
parameter('r', text('安全电量余量', 'Safety battery reserve', '安全残量'),
  text('续航估算的终点。有效电量达到或低于该值时，显示「已到安全余量」。',
    'The endpoint for the endurance estimate. A valid charge at or below this level is at the safety reserve.',
    '稼働時間推定の終点です。有効な残量がこの値以下になると安全残量への到達を表示します。'),
  { type: 'double', min: 0, max: 99.9999, unit: '%' }, 10)
parameter('a', text('建议换电提前量', 'Replacement lead time', '交換推奨の前倒し期間'),
  text('预计剩余续航进入该天数以内时进入换电窗口；不得小于紧急换电提前量。',
    'The replacement window begins within this many estimated days. Must be at least the urgent lead time.',
    '推定残り日数がこの値以内になると交換推奨期間に入ります。緊急交換の前倒し期間以上に設定します。'),
  { type: 'double', min: 0, unit: '天' }, 14)
parameter('u', text('紧急换电提前量', 'Urgent replacement lead time', '緊急交換の前倒し期間'),
  text('预计剩余续航在该天数以内且尚未达到安全余量时，显示「需尽快换电」。',
    'A positive endurance estimate within this many days triggers Replace soon.',
    '安全残量に達しておらず、推定残り日数がこの値以内の場合に早急な交換を表示します。'),
  { type: 'double', min: 0, unit: '天' }, 3)
parameter('h', text('电量观测有效时长', 'Battery-reading validity', '残量観測の有効期間'),
  text('从电量原始上报时间起计算，达到该时长后不再用于判定或估算。',
    'Measured from the original battery report. At this age, the reading can no longer be used for assessment or estimation.',
    '電池残量の元の報告時刻から計測します。この時間に達した観測値は判定にも推定にも使いません。'),
  { type: 'long', min: minute, max: 7 * day }, 6 * 60 * minute, { editor: 'durationMillis' })
parameter('t', text('启用温度修正', 'Enable temperature correction', '温度補正を有効化'),
  text('开启后，估算需要有效温度读数和修正参数；关闭时温度不参与估算。',
    'When enabled, the estimate requires a valid temperature reading and correction settings. When disabled, temperature is ignored.',
    '有効時は有効な温度観測値と補正設定が必要です。無効時は温度を推定に使いません。'), { type: 'boolean' }, false)
parameter('tl', text('温度参考下限', 'Temperature reference lower bound', '温度基準下限'),
  text('低于该值才按范围外温度处理，等于下限仍在参考范围内。',
    'Only readings below this bound are out of range; the bound itself is included.', '下限を下回る場合だけ範囲外として扱い、下限と同じ値は範囲内です。'),
  { type: 'double' }, undefined, { unitFromInput: temperature })
parameter('tu', text('温度参考上限', 'Temperature reference upper bound', '温度基準上限'),
  text('高于该值才按范围外温度处理；上限不得低于下限。',
    'Only readings above this bound are out of range. The upper bound must be at least the lower bound.',
    '上限を上回る場合だけ範囲外として扱います。上限は下限以上に設定します。'),
  { type: 'double' }, undefined, { unitFromInput: temperature })
parameter('tf', text('范围外耗电倍率', 'Out-of-range consumption factor', '範囲外の消費倍率'),
  text('范围外温度下，预计续航除以该倍率。至少为 1，应以厂家资料或实测为依据。',
    'Outside the reference range, estimated endurance is divided by this factor. Use at least 1, based on manufacturer data or measurements.',
    '基準範囲外では推定稼働日数をこの倍率で割ります。メーカー資料または実測に基づき、1 以上に設定します。'),
  { type: 'double', min: 1 }, 1.2)
parameter('th', text('温度观测有效时长', 'Temperature-reading validity', '温度観測の有効期間'),
  text('从温度原始上报时间起计算，达到该时长后不再用于修正。',
    'Measured from the original temperature report. At this age, the reading can no longer be used for correction.',
    '温度の元の報告時刻から計測します。この時間に達した観測値は補正に使いません。'),
  { type: 'long', min: minute, max: 7 * day }, 90 * minute, { editor: 'durationMillis' })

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
const batteryInRange = and(ge(batteryValue, zero), le(batteryValue, hundred))
const batteryFresh = and(batteryObserved, batteryInRange, gt(param('h'), zero), lt(subtract(now, batteryTime), param('h')))
const reserveValid = and(ne(param('r'), absent), ge(param('r'), zero), lt(param('r'), hundred))
const atReserve = and(batteryFresh, reserveValid, le(batteryValue, param('r')))
const count = ref(countKey), countReady = and(fromThisEvaluation(countKey), gt(count, zero))
const temperatureEnabled = eq(param('t'), boolean(true))
const temperatureValue = ref(temperature), temperatureTime = ref('metricValues', temperature, 'inputTimeEnd')
const temperatureObserved = and(ne(temperatureValue, absent), ne(temperatureTime, absent), gt(temperatureTime, zero), ge(now, temperatureTime))
const temperatureFresh = and(temperatureObserved, lt(subtract(now, temperatureTime), param('th')))
const temperatureParameters = and(ne(param('tl'), absent), ne(param('tu'), absent), le(param('tl'), param('tu')), ge(param('tf'), one), gt(param('th'), zero))
const temperatureReady = or(eq(temperatureEnabled, boolean(false)), and(temperatureFresh, temperatureParameters))
const validParameters = and(gt(param('l'), zero), gt(param('d'), zero), reserveValid, ge(param('a'), zero), ge(param('u'), zero), le(param('u'), param('a')), gt(param(periodKey), zero), gt(param('h'), zero), or(eq(temperatureEnabled, boolean(false)), temperatureParameters))
const outsideTemperature = or(lt(temperatureValue, param('tl')), gt(temperatureValue, param('tu')))
const temperatureFactor = when(and(temperatureEnabled, temperatureParameters, temperatureFresh, outsideTemperature), param('tf'), one)
const usableBatteryFraction = when(and(batteryFresh, reserveValid),
  divide(max(zero, subtract(batteryValue, param('r'))), subtract(hundred, param('r'))), absent)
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
output('enduranceState', text('电池续航状态', 'Battery endurance status', '電池稼働状態'),
  when(atReserve, number(3), when(hasDays, when(le(ref(daysKey), param('u')), number(2), when(le(ref(daysKey), param('a')), one, zero)), number(4))),
  { type: 'enum', valueType: { type: 'int' }, elements: stateItems.map(item => ({ value: item.value, text: label(`rule.enduranceState.result.enum.${item.value}`, item.name), textI18n: item.name, icon: item.icon })) },
  { dependencies: [battery, daysKey], cardOptions: { cardTrendInput: battery, cardReading: {
    detailOutput: daysKey, detailLabel: enduranceLabel, detailMatch: 'evaluation', detailDecimals: 1,
    ...batteryEndurancePresentation.enduranceState,
  } } })
template.outputs.push({ metricId: daysKey, label: label('output.remainingDays.label', enduranceLabel),
  valueType: 'double', unit: '天', persist: true, publish: false,
  displayHint: text('预计到达安全电量余量的时间。', 'Estimated time until the battery reaches its safety reserve.', '安全残量に達するまでの推定時間です。') })
output('activityCount', text('活动量样本数', 'Activity sample count', '活動量サンプル数'), when(fromThisEvaluation(countKey), count, absent), { type: 'long' },
  { dependencies: [countKey], hint: text('统计周期内指定属性的历史样本数。', 'History samples of the selected property within the statistics period.', '集計期間内における指定プロパティの履歴サンプル数です。') })
output('batteryObservationAge', text('电量观测距今', 'Battery-reading age', '残量観測からの経過時間'), when(batteryObserved, seconds(subtract(now, batteryTime)), absent), { type: 'double', unit: 's' },
  { dependencies: [battery], persist: false, hint: text('距最近一次电量上报的时间。', 'Time since the last battery report.', '最新の電池残量報告からの経過時間です。') })
const temperatureStateItems = [
  { value: 0, name: text('未启用', 'Not enabled', '無効'), icon: healthStatusIcon.unknown },
  { value: 1, name: text('处于参考范围', 'Within reference range', '基準範囲内'), icon: healthStatusIcon.normal },
  { value: 2, name: text('超出参考范围', 'Outside reference range', '基準範囲外'), icon: healthStatusIcon.attention },
  { value: 3, name: text('温度依据不足', 'Temperature evidence unavailable', '温度根拠不足'), icon: healthStatusIcon.unknown },
  { value: 4, name: text('温度修正配置无效', 'Invalid temperature settings', '温度補正設定が無効'), icon: healthStatusIcon.unknown },
]
output('temperatureAdjustment', text('温度修正状态', 'Temperature-correction status', '温度補正状態'), when(eq(temperatureEnabled, boolean(false)), zero, when(temperatureParameters, when(temperatureFresh, when(outsideTemperature, number(2), one), number(3)), number(4))),
  { type: 'enum', valueType: { type: 'int' }, elements: temperatureStateItems.map(item => ({ value: item.value, text: label(`rule.temperatureAdjustment.result.enum.${item.value}`, item.name), textI18n: item.name, icon: item.icon })) },
  { dependencies: [temperature], persist: false, cardOptions: { cardReading: batteryEndurancePresentation.temperatureAdjustment } })

const temperatureResult = 'temperatureAdjustment'
const notReady = (key: string) => and(fromThisEvaluation(key), eq(ref(key), boolean(false)))
const issueKey = 'enduranceEstimateIssue'
const issue = (key: keyof typeof estimateIssue) => number(estimateIssue[key])
// Record one reason from the same checks used for estimation. This is a display-only diagnosis.
definition(issueKey, text('续航无法估算的原因', 'Endurance estimate issue', '稼働時間を推定できない理由'),
  when(notReady(modelParametersKey), when(and(fromThisEvaluation('temperatureAdjustment'), eq(ref('temperatureAdjustment'), number(4))), issue('temperatureConfig'), issue('parameters')),
    when(notReady(batteryEvidenceKey), when(batteryObserved, when(batteryInRange, issue('batteryExpired'), issue('batteryRange')), issue('batteryMissing')),
      when(notReady(activityEvidenceKey), when(and(fromThisEvaluation(countKey), eq(count, zero)), issue('activityZero'), issue('activityMissing')),
        when(notReady(temperatureEvidenceKey), when(temperatureObserved, issue('temperatureExpired'), issue('temperatureMissing')), absent)))),
  { type: 'int' }, [modelParametersKey, batteryEvidenceKey, activityEvidenceKey, temperatureEvidenceKey, 'temperatureAdjustment', countKey, battery, temperature])

const metric = (key: string) => `metrics['${key}']`
const envelope = (key: string) => `metricValues['${key}']`
const thisEvaluation = "#root.getReference('sample','processTime')"
const sameRound = (key: string) => `${metric(key)} != null && ${envelope(key)}.getEvaluationTime() == ${thisEvaluation}`
const temperatureUsable = `${sameRound(temperatureResult)} && (${metric(temperatureResult)} == 1 || ${metric(temperatureResult)} == 2) && ${metric(temperature)} != null`
const temperatureTimeFact = `${envelope(temperature)}.getInputTimeEnd()`
const snapshot = text('续航判定详情', 'Endurance assessment details', '稼働時間の判定詳細')
// Use the same read-only facts projection as other starters; no raw configuration is read by the result page.
template.definitions.push({ id: batteryFactsId, name: label(`rule.${batteryFactsId}.name`, snapshot), type: 'composite', window: schedule,
  inputs: [battery, temperature, daysKey, issueKey, batteryEvidenceKey, temperatureResult].map(key => input(key, 'optional')),
  language: 'spel', resultType: { type: 'object' }, expression: `{${[
    `'battery': (${sameRound(batteryEvidenceKey)} && ${metric(batteryEvidenceKey)} == true) ? ${metric(battery)} : null`,
    "'reserve': params['r']", "'recommended': params['a']", "'urgent': params['u']",
    `'issue': (${sameRound(issueKey)}) ? ${metric(issueKey)} : null`,
    `'temperature': (${temperatureUsable}) ? ${metric(temperature)} : null`,
    `'temperatureUnit': (${temperatureUsable}) ? ${envelope(temperature)}.getUnit() : null`,
    "'lower': params['tl']", "'upper': params['tu']",
    `'temperatureAge': (${sameRound(temperatureResult)} && ${metric(temperatureResult)} == 3 && ${metric(temperature)} != null && ${temperatureTimeFact} > 0 && ${temperatureTimeFact} <= ${thisEvaluation}) ? (${thisEvaluation} - ${temperatureTimeFact}) / 1000.0 : null`,
    `'appliedFactor': (${temperatureUsable} && ${metric(temperatureResult)} == 2 && ${sameRound(daysKey)}) ? params['tf'] : null`,
  ].join(', ')}}`,
})
template.outputs.push({ metricId: batteryFactsId, label: label(`output.${batteryFactsId}.label`, snapshot), valueType: 'object', persist: false, publish: false })

const device = 'example-battery-device'
const temperatureDevice = 'example-weather-station'
const start = 1_794_800_000_000
const samples = [
  { thingType: 'device', thingId: device, metricId: 'batteryLevel', sampleId: 'battery-0', unit: '%', value: 68, eventTime: start, ingestTime: start, processTime: start, quality: { valid: true } },
  { thingType: 'device', thingId: temperatureDevice, metricId: 'ambientTemperature', sampleId: 'temperature-0', unit: '°C', value: 35, eventTime: start, ingestTime: start, processTime: start, quality: { valid: true } },
  // The first activity sample arrives at minute 60. Refresh the temperature before it,
  // then allow it to expire naturally so the trial demonstrates both outcomes.
  { thingType: 'device', thingId: temperatureDevice, metricId: 'ambientTemperature', sampleId: 'temperature-45', unit: '°C', value: 35,
    eventTime: start + 45 * minute, ingestTime: start + 45 * minute, processTime: start + 45 * minute, quality: { valid: true } },
  ...Array.from({ length: 3 }, (_, index) => { const time = start + (index + 1) * hour; return { thingType: 'device', thingId: device, metricId: 'telemetry', sampleId: `activity-${index}`, value: index, eventTime: time, ingestTime: time, processTime: time, quality: { valid: true } } }),
]
export const batteryEndurance: MetricTemplateStarter = {
  id, name: name.zh, description: description.zh, groupId: 'maintenance', icon, groupName: '维护与寿命', groupNameI18n: text('维护与寿命', 'Maintenance and service life', '保守と寿命'),
  providerName: '通用 IoT 模板', providerNameI18n: text('通用 IoT 模板', 'General IoT templates', '汎用 IoT テンプレート'), template,
  simulation: { configuration: { ownerType: 'device', ownerId: device, targetType: 'device', targetId: device, slot: 'example', state: 'disabled', revision: 0, templateId: template.id, templateVersion: template.version, enabledAt: start,
    inputMappings: { battery: { kind: 'property', id: 'batteryLevel' }, activity: { kind: 'property', id: 'telemetry' }, temperature: { kind: 'property', thingId: temperatureDevice, id: 'ambientTemperature' } }, parameters: { p: day, l: 365, d: 24, r: 10, a: 14, u: 3, h: 6 * 60 * minute, t: true, tl: 5, tu: 30, tf: 1.2, th: 60 * minute } }, samples, endAt: start + 3 * hour },
}
