import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { absent, and, binary, enabledAt, eq, ge, gt, input, knownActivation, le, lt, ne, now, number, or, param, ref, schedule, text, tree, when, type Text } from './healthRuleExpressions'
import { healthLevelExpression, healthLevelHint, healthLevelName, healthLevelType, healthStatusIcon } from './healthLevel'

const id = 'periodic-reporting-quality'
const name = text('属性周期上报质量', 'Periodic property reporting quality', 'プロパティの定期報告品質')
const description = text(
  '按统计周期内的设备属性历史样本数评估漏报、超额与健康度。',
  'Assess shortfalls, excess and reporting health from property samples in the configured period.',
  '設定した集計期間のプロパティ履歴から、報告の不足、超過、健全性を評価します。',
)
const notes = text(
  '每分钟按统计周期回看，默认 5 分钟。每个实例配置一个设备属性。应报次数 5 是示例，最低达标次数留空时等于应报次数，最高允许次数留空时不限制多报。启用满一个统计周期后，查到 0 条按漏报不达标计 0 分；未满时查空不扣分，查询失败仍报错。相邻回看范围可能重叠，不能累加各次结果。',
  'Evaluate every minute using the configured lookback, five minutes by default, and one device property per configuration. The expected count of 5 is an example. Leave the minimum blank to use the expected count and the maximum blank to allow excess. After one full period since activation, a successful read of zero samples scores 0. Empty history before then is unassessed; query errors remain errors. Do not sum counts across overlapping ranges.',
  '1分ごとに1つのデバイスプロパティを指定した期間（既定は5分間）で評価します。予定件数の5は例です。下限を省略すると予定件数を使用し、上限を省略すると超過を許容します。有効化から集計期間が一巡した後に0件なら報告不足で0点、それ以前の0件は未評価とします。照会失敗は実行エラーになります。重複する集計範囲の件数は合算しません。',
)
const messages: Record<string, Text> = { name, description, notes }
const label = (key: string, value: Text) => { messages[key] = value; return value.zh }
const point = 'point'
const lookback = 'PT5M'
const lookbackMillis = 5 * 60_000
const periodKey = 'p'
const template: MetricTemplate = {
  id: `iot-${id}`, version: '3', name: name.zh, thingType: 'device', enabled: true,
  inputDefinitions: [{ id: point, name: label(`input.${point}.name`, text('监测的设备属性', 'Device property to monitor', '監視するデバイスプロパティ')),
    presence: 'optional', lookbackParameter: periodKey, source: { lookback, maxPoints: 4096 } }],
  parameterDefinitions: [], parameters: {}, definitions: [], outputs: [],
  options: {
    category: 'connectivity', icon: 'ClockCircleOutlined', description: description.zh, notes: notes.zh, i18nMessages: messages,
    inputHints: { [point]: { sources: ['property'] } },
    presentation: { settings: { primaryOutput: 'healthScore', summaryOutputs: ['actualCount', 'missingRate'] } },
  },
}
template.parameterDefinitions.push({
  id: periodKey, name: label(`parameter.${periodKey}.name`, text('统计周期', 'Statistics period', '集計期間')),
  valueType: { type: 'long', min: 1_000, max: 7 * 24 * 60 * 60_000 },
  expands: { editable: true, editor: 'durationMillis', defaultValue: lookbackMillis },
})

function parameter(key: string, names: Text, defaultValue?: number) {
  template.parameterDefinitions.push({
    id: key, name: label(`parameter.${key}.name`, names), valueType: { type: 'int', min: 1 },
    expands: { editable: true, ...(defaultValue === undefined ? {} : { defaultValue }) },
  })
}
parameter('e', text('应报次数', 'Expected count', '予定件数'), 5)
parameter('m', text('最低达标次数', 'Minimum acceptable count', '許容下限'))
parameter('u', text('最高允许次数', 'Maximum allowed count', '許容上限'))

const countKey = 'historyCount'
template.definitions.push({
  id: countKey, name: label(`rule.${countKey}.name`, text('本轮历史样本数', 'Samples read this evaluation', '今回の履歴サンプル数')),
  type: 'composite', inputs: [input(point, 'optional')], window: schedule,
  calculator: { provider: 'historySampleCount', providerVersion: '1',
    inputTypes: { [point]: { type: 'array', elementType: { type: 'string' } } }, outputType: { type: 'long' } },
  resultType: { type: 'long' },
})

const expected = param('e')
const minimum = { type: 'call', function: 'data.coalesce', arguments: [param('m'), expected] }
const maximum = param('u')
const hasMaximum = ne(maximum, absent)
const validParameters = and(ge(expected, number(1)), ge(minimum, number(1)), le(minimum, expected),
  or(eq(maximum, absent), ge(maximum, expected)))
const fromThisEvaluation = (key: string) => and(ne(ref(key), absent), eq(ref('metricValues', key, 'evaluationTime'), now))
const historyCount = ref(countKey)
const hasCount = fromThisEvaluation(countKey)
const assessedCountKey = 'assessedCount'
const actual = ref(assessedCountKey)
const hasAssessableCount = fromThisEvaluation(assessedCountKey)
const subtract = (a: object, b: object) => binary('subtract', a, b)
const multiply = (a: object, b: object) => binary('multiply', a, b)
const divide = (a: object, b: object) => binary('divide', a, b)
const max = (a: object, b: object) => ({ type: 'call', function: 'math.max', arguments: [a, b] })
const min = (a: object, b: object) => ({ type: 'call', function: 'math.min', arguments: [a, b] })
const decimal = (value: number) => ({ type: 'literal', valueType: 'double', value: value.toFixed(1) })
const zero = number(0)
const one = number(1)
const hundred = decimal(100)
const windowStart = subtract(now, param(periodKey))
const assessable = and(validParameters, hasAssessableCount)
const missing = max(zero, subtract(expected, actual))
const excess = max(zero, subtract(actual, expected))
const belowMinimum = lt(actual, minimum)
const aboveMaximum = and(hasMaximum, gt(actual, maximum))
const missingTolerance = subtract(expected, minimum)
const extraMissing = subtract(minimum, actual)
const lowerAnchor = subtract(minimum, missingTolerance)
const excessTolerance = subtract(maximum, expected)
const extraExcess = subtract(actual, maximum)
const shortageScore = when(gt(missingTolerance, zero),
  when(ge(actual, minimum), subtract(hundred, divide(multiply(decimal(10), missing), missingTolerance)),
    when(le(extraMissing, missingTolerance), subtract(number(90), divide(multiply(decimal(30), extraMissing), missingTolerance)),
      divide(multiply(decimal(60), actual), lowerAnchor))),
  divide(multiply(decimal(80), actual), subtract(expected, one)),
)
const excessScore = when(hasMaximum,
  when(gt(excessTolerance, zero),
    when(aboveMaximum, max(number(60), subtract(number(90), divide(multiply(decimal(30), extraExcess), excessTolerance))),
      subtract(hundred, divide(multiply(decimal(10), excess), excessTolerance))),
    when(eq(extraExcess, one), number(80), number(60))),
  hundred,
)

function rule(key: string, names: Text, expression: object, resultType: Record<string, unknown>, dependencies = [assessedCountKey]) {
  template.definitions.push({
    id: key, name: label(`rule.${key}.name`, names), type: 'composite', window: schedule,
    inputs: dependencies.map(dependency => input(dependency, 'optional')),
    expressionTree: tree(expression), resultType,
  })
}
// A positive count is usable on the first round; an empty startup window is not a full period of monitored silence.
const hasFullWindow = and(knownActivation, ge(windowStart, enabledAt))
rule(assessedCountKey, text('可评估样本数', 'Assessable sample count', '評価可能な件数'),
  when(and(hasCount, or(gt(historyCount, zero), hasFullWindow)), historyCount, absent), { type: 'long' }, [countKey])

const scoreType = { type: 'double', min: 0, max: 100 }
const shortageKey = 'shortageScore'
const excessKey = 'excessScore'
const scoreKey = 'healthScore'
rule(shortageKey, text('少报评分', 'Shortfall score', '不足スコア'),
  when(assessable, when(eq(actual, zero), zero, when(lt(actual, expected), shortageScore, hundred)), absent), scoreType)
rule(excessKey, text('超额评分', 'Excess score', '超過スコア'),
  when(assessable, when(gt(actual, expected), excessScore, hundred), absent), scoreType)

function output(key: string, names: Text, expression: object, resultType: Record<string, unknown>,
  options: { dependencies?: string[]; publish?: boolean } = {}) {
  rule(key, names, expression, resultType, options.dependencies)
  template.outputs.push({
    metricId: key, label: label(`output.${key}.label`, names), valueType: String(resultType.type),
    unit: resultType.unit as string | undefined, persist: true, publish: options.publish ?? false,
  })
}

const statusItems = [
  { value: 0, name: text('未评估', 'Not assessed', '未評価'), icon: healthStatusIcon.unknown },
  { value: 1, name: text('达标', 'Within limits', '基準内'), icon: healthStatusIcon.normal },
  { value: 2, name: text('漏报不达标', 'Below minimum', '報告不足'), icon: healthStatusIcon.abnormal },
  { value: 3, name: text('超额不达标', 'Above maximum', '上限超過'), icon: healthStatusIcon.abnormal },
  { value: 4, name: text('次数配置无效', 'Invalid count settings', '件数設定が無効'), icon: healthStatusIcon.unknown },
]
output('reportingStatus', text('上报质量', 'Reporting quality', '報告品質'),
  when(validParameters, when(hasAssessableCount, when(belowMinimum, number(2), when(aboveMaximum, number(3), one)), zero), number(4)),
  { type: 'enum', valueType: { type: 'int' }, elements: statusItems.map(item => ({
    value: item.value, text: label(`rule.reportingStatus.result.enum.${item.value}`, item.name), textI18n: item.name, icon: item.icon,
  })) }, { publish: true })
output('expectedCount', text('应报次数', 'Expected count', '予定件数'), when(validParameters, expected, absent), { type: 'int' }, { dependencies: [] })
output('actualCount', text('实际样本数', 'Actual sample count', '実際のサンプル数'), when(hasCount, historyCount, absent), { type: 'long' }, { dependencies: [countKey] })
output('missingCount', text('漏报次数', 'Missing count', '不足件数'), when(assessable, missing, absent), { type: 'long' })
output('excessCount', text('超出应报次数', 'Count above expected', '予定件数の超過'), when(assessable, excess, absent), { type: 'long' })
output('overLimitCount', text('超出上限次数', 'Count above maximum', '許容上限の超過件数'),
  when(and(assessable, hasMaximum), max(zero, extraExcess), absent), { type: 'long' })
output('missingRate', text('漏报率', 'Missing rate', '報告不足率'),
  when(assessable, divide(multiply(hundred, missing), expected), absent), { type: 'double', unit: '%', min: 0, max: 100 })
output(scoreKey, text('健康度评分', 'Health score', '健全性スコア'),
  when(and(fromThisEvaluation(shortageKey), fromThisEvaluation(excessKey)),
    { type: 'call', function: 'math.floor', arguments: [min(ref(shortageKey), ref(excessKey))] }, absent),
  { type: 'int', min: 0, max: 100, unit: '分' }, { dependencies: [shortageKey, excessKey] })
output('healthLevel', healthLevelName, healthLevelExpression(ref(scoreKey), fromThisEvaluation(scoreKey)),
  healthLevelType(label), { dependencies: [scoreKey] })
output('windowStart', text('统计开始时间', 'Lookback start', '集計開始時刻'),
  windowStart, { type: 'date' }, { dependencies: [] })
output('evaluatedAt', text('评估时间', 'Evaluation time', '評価時刻'), now, { type: 'date' }, { dependencies: [] })

const outputHints: Record<string, Text> = {
  reportingStatus: text('将实际样本数与最低达标次数和最高允许次数比较。', 'Compares the actual count with the configured minimum and maximum.', '実際のサンプル数を設定した下限・上限と比較します。'),
  expectedCount: text('所设统计周期内应上报的次数。', 'Expected reports in the configured statistics period.', '設定した集計期間の予定報告件数です。'),
  actualCount: text('本轮统计范围内读到的设备属性历史样本数。', 'Property samples read in this evaluation period.', '今回の集計期間に読み取った履歴サンプル数です。'),
  missingCount: text('实际样本数低于应报次数时的差额。', 'Shortfall from the expected count.', '実際の件数が予定件数を下回った差分です。'),
  excessCount: text('实际样本数高于应报次数时的差额。', 'Excess over the expected count.', '実際の件数が予定件数を上回った差分です。'),
  overLimitCount: text('实际样本数超出最高允许次数的差额。未设上限时留空。', 'Excess over the configured maximum. Blank when there is no maximum.', '許容上限を超えた件数です。上限未設定の場合は空欄です。'),
  missingRate: text('漏报次数占应报次数的比例。未评估时不显示比例。', 'Share of expected reports that are missing. No percentage is shown when unassessed.', '予定件数に対する不足件数の割合です。未評価の場合は表示しません。'),
  healthLevel: healthLevelHint,
  windowStart: text('评估时间往前推一个统计周期。', 'One statistics period before the evaluation time.', '評価時刻から集計期間をさかのぼった時刻です。'),
  evaluatedAt: text('本轮统计的截止时间。', 'The cutoff for this evaluation.', '今回の集計の終了時刻です。'),
}
const countReading = {
  noteWithValues: text('应报 {expected} 条，漏报 {missing} 条。', '{expected} expected, {missing} missing.', '予定 {expected} 件、不足 {missing} 件。'),
  noteOutputs: { expected: 'expectedCount', missing: 'missingCount' },
}
const cardReadings: Record<string, object> = {
  healthScore: { levelOutput: 'healthLevel', levelHint: healthLevelHint },
  actualCount: {
    noteWithValues: text('统计范围 {from}–{to}，共 {actual} 条历史样本。', '{actual} history samples between {from} and {to}.', '{from}〜{to}の履歴は {actual} 件です。'),
    noteOutputs: { from: 'windowStart', to: 'evaluatedAt', actual: 'actualCount' },
  },
  missingRate: countReading,
  missingCount: countReading,
  excessCount: {
    noteWithValues: text('应报 {expected} 条，实际 {actual} 条，超出应报 {excess} 条。', '{expected} expected, {actual} read, {excess} above expected.', '予定 {expected} 件、実際 {actual} 件、超過 {excess} 件。'),
    noteOutputs: { expected: 'expectedCount', actual: 'actualCount', excess: 'excessCount' },
  },
  overLimitCount: {
    noteWithValues: text('最高允许 {maximum} 条，实际 {actual} 条，超出上限 {over} 条。', '{maximum} allowed, {actual} read, {over} above the limit.', '上限 {maximum} 件、実際 {actual} 件、上限超過 {over} 件。'),
    noteOutputs: { actual: 'actualCount', over: 'overLimitCount' },
    noteParameters: { maximum: 'u' },
  },
}
for (const item of template.outputs) {
  if (outputHints[item.metricId]) item.displayHint = outputHints[item.metricId]
  if (cardReadings[item.metricId]) item.options = { ...item.options, cardReading: cardReadings[item.metricId] }
}

const device = 'example-periodic-reporting-device'
const property = 'temperature'
const start = 1_794_800_000_000
const samples = [30, 90, 150, 210, 270, 580, 585, 590, 595, 610, 615, 620, 625].map((second, index) => {
  const timestamp = start + second * 1000
  return { thingType: 'device', thingId: device, metricId: property, sampleId: `temperature-${index}`,
    value: 20, eventTime: timestamp, ingestTime: timestamp, processTime: timestamp, quality: { valid: true } }
})

export const periodicReportingQuality: MetricTemplateStarter = {
  id, name: name.zh, description: description.zh, groupId: 'connectivity', icon: 'ClockCircleOutlined',
  groupName: '连接与通信', groupNameI18n: text('连接与通信', 'Connectivity', '接続と通信'),
  providerName: '通用 IoT 模板', providerNameI18n: text('通用 IoT 模板', 'General IoT templates', '汎用 IoT テンプレート'),
  template,
  simulation: {
    configuration: { ownerType: 'device', ownerId: device, targetType: 'device', targetId: device, slot: 'example',
      templateId: template.id, templateVersion: template.version, state: 'disabled', revision: 0, enabledAt: start,
      parameters: { m: 4, u: 6 }, inputMappings: { [point]: { kind: 'property', id: property } } },
    samples,
    endAt: start + 960_000,
  },
}
