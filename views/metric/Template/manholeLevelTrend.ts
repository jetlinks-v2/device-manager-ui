import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { absent, and, binary, boolean, eq, ge, gt, input, le, lt, ne, now, number, param, ref, schedule, text, tree, when, type Text } from './healthRuleExpressions'
import { healthStatusIcon, type HealthStatusTone } from './healthLevel'

const id = 'manhole-level-trend'
const name = text('窨井水位余量与短时趋势', 'Manhole level and overflow trend', 'マンホール水位の余裕と短期傾向')
const description = text('根据实测水深和短时上涨趋势，估计到达井口的时间并显示风险。',
  'Use observed depth and its short-term rise to estimate when water will reach the rim.',
  '実測水深と短期上昇傾向から、マンホール上端に達する時刻を推定します。')
const notes = text('绑定以井底为零点的水深属性（m），填写同一基准下的井口高度。每分钟评估，回看时长默认 15 分钟，可在指标计算参数中调整，无需等满窗口。拟合至少需要 3 个有效点，首尾跨度至少 3 分钟，相邻间隔不超过 3 分钟。窗口内仍有断档时不预测；新一段已有足够观测时，可以缩短回看范围避开旧断档。只按水位趋势外推，不使用流量或降水，不直接发送通知。',
  'Bind depth in metres measured from the bottom and set rim height from the same datum. Evaluates every minute with a configurable 15-minute default lookback; a full window is not required. The fit requires at least three valid observations, a span of at least three minutes and gaps no greater than three minutes. Gaps inside the window prevent a forecast; shorten the lookback to exclude an older gap if newer observations suffice. No flow, rainfall, or notifications are used.',
  '底を基準にした水深（m）を選び、同じ基準で上端の高さを設定します。毎分評価し、既定15分の参照期間は調整できます。全期間の経過を待つ必要はありません。有効値3点以上、観測幅3分以上、観測間隔3分以下が必要です。参照期間内に欠測区間があると予測しません。新しい観測値が十分なら、参照期間を短くして古い欠測区間を除外できます。流量・降雨は使わず、通知は送信しません。')
const messages: Record<string, Text> = { name, description, notes }
const local = (key: string, label: Text) => { messages[key] = label; return label.zh }
const minute = 60_000
const trendLookback = 'trendLookback'
const defaultLookback = 15 * minute
const level = 'level'
const observationExpiresAt = 'observationExpiresAt'
const numeric = { type: 'double' }
const template: MetricTemplate = {
  id: `iot-${id}`, version: '6', thingType: 'device', name: name.zh, enabled: true,
  inputDefinitions: [{ id: level, name: local('input.level.name', text('井内水深', 'Water depth', '井内の水深')),
    valueType: numeric, unit: 'm', presence: 'optional', lookbackParameter: trendLookback, source: { lookback: 'PT15M', maxPoints: 512 } }],
  parameterDefinitions: [], parameters: {}, definitions: [], outputs: [],
  options: { category: 'environment', icon: 'DashboardOutlined', description: description.zh, notes: notes.zh, i18nMessages: messages,
    inputHints: { [level]: { sources: ['property'] } },
    presentation: { settings: { primaryOutput: 'risk', summaryOutputs: ['margin', 'riseRate'], resultFactsOutput: observationExpiresAt } } },
}

function parameter(key: string, label: Text, description: Text, valueType: Record<string, unknown>, expands: Record<string, unknown> = {}) {
  template.parameterDefinitions.push({ id: key, name: local(`parameter.${key}.name`, label),
    description: local(`parameter.${key}.description`, description), valueType, expands: { editable: true, ...expands } })
}
parameter('rimHeight', text('井口距井底高度', 'Rim height above bottom', '底から上端までの高さ'),
  text('与水深采用同一零点，单位为米，必须大于 0。',
    'Use the same zero point as the depth reading. Enter a height greater than zero in metres.',
    '水深と同じ基準を使い、メートル単位で 0 より大きい値を指定します。'),
  { type: 'double', min: 0, unit: 'm', scale: 3 })
parameter(trendLookback, text('趋势回看时长', 'Trend lookback', '傾向の参照期間'),
  text('默认 15 分钟，可设 3–15 分钟，每轮最多读取 512 点。拟合至少需要 3 个有效点，首尾跨度至少 3 分钟，相邻间隔不超过 3 分钟。',
    'Default: 15 minutes. Range: 3–15 minutes, with up to 512 readings per evaluation. The fit needs at least three valid readings spanning at least three minutes, with no gap greater than three minutes.',
    '既定は 15 分、設定範囲は 3～15 分です。1 回の評価で最大 512 点を読み込み、有効値が 3 点以上、最初と最後の間隔が 3 分以上、隣り合う観測の間隔が 3 分以下の場合に傾向を求めます。'),
  { type: 'long', min: 3 * minute, max: defaultLookback }, { editor: 'durationMillis', defaultValue: defaultLookback })
for (const [key, label, description, defaultValue] of [
  ['observationValidity', text('观测有效时长', 'Observation validity', '観測の有効時間'),
    text('默认 6 分钟。从最新水深观测的上报时刻起算，达到该时长即过期，不再预测。',
      'Default: six minutes from the latest depth reading. At that age, the reading expires and no prediction is made.',
      '既定は 6 分です。最新の水深の報告時刻から数え、この時間に達すると観測値が期限切れとなり、予測しません。'), 6 * minute],
  ['warningLead', text('预警提前量', 'Warning lead time', '警告の先行時間'),
    text('默认 10 分钟。预测时长未超过预警上限，且预计剩余时间大于 0、不大于此值时，判为即将到达井口。',
      'Default: 10 minutes. The warning applies when the forecast is within the warning cap and the positive time remaining is at or below this value.',
      '既定は 10 分です。予測時間が警告対象の上限以内で、予測残り時間が正かつ設定値以下の場合、まもなく上端に到達すると判定します。'), 10 * minute],
  ['forecastHorizon', text('预警预测时长上限', 'Maximum forecast duration for warnings', '警告対象の予測時間上限'),
    text('默认 60 分钟。从最新观测时刻起算，不得小于预警提前量。超过上限，或上限与提前量的配置关系不正确时，仍可展示有效估算，但不作预警判定。',
      'Default: 60 minutes from the latest reading. Must be at least the warning lead time. A valid estimate can still be shown if it exceeds the cap or if the cap is set below the lead time, but it does not trigger a warning.',
      '既定は最新の観測時刻から 60 分です。警告の先行時間以上に設定します。予測時間が上限を超えた場合や上限が先行時間より短い場合も、有効な推定は表示しますが、警告判定は行いません。'), 60 * minute],
] as const) {
  parameter(key, label, description, { type: 'long', min: minute }, { editor: 'durationMillis', defaultValue })
}

const depth = ref(level)
const observedAt = ref('metricValues', level, 'inputTimeEnd')
const rim = param('rimHeight')
const lead = param('warningLead')
const horizon = param('forecastHorizon')
const validity = param('observationValidity')
const hasDepth = and(ne(depth, absent), ge(depth, number(0)), ne(observedAt, absent), gt(observedAt, number(0)), ge(now, observedAt))
const validRim = and(ne(rim, absent), gt(rim, number(0)))
const validObservationSetting = and(ne(validity, absent), gt(validity, number(0)))
const fresh = and(hasDepth, validObservationSetting, lt(binary('subtract', now, observedAt), validity))
const validForecastSettings = and(ne(lead, absent), ne(horizon, absent), gt(lead, number(0)), ge(horizon, lead))
const margin = binary('subtract', rim, depth)
const reached = ge(depth, rim)

const trend = 'trend'
const trendFields = [
  ['slope', text('斜率', 'Slope', '傾き')],
  ['valueAtCutoff', text('评估时刻拟合值', 'Fitted value at evaluation time', '評価時刻の推定値')],
  ['rSquared', text('决定系数', 'Coefficient of determination', '決定係数')],
] as const
const trendSchema = (scope: 'result' | 'output') => ({ type: 'object', properties: trendFields.map(([key, label]) => ({ id: key,
  name: local(`rule.trend.${scope}.field.${key}.name`, label), valueType: numeric })) })
template.definitions.push({ id: trend, name: local('rule.trend.name', text('近期水位线性趋势', 'Recent linear level trend', '直近水位の線形傾向')),
  type: 'composite', window: schedule, inputs: [{ ...input(level), id: 'signal' }], resultType: trendSchema('result'),
  calculator: { provider: 'signal', providerVersion: '1', inputTypes: { signal: { type: 'array', elementType: numeric } },
    outputType: trendSchema('output'), parameters: { operation: 'linearTrend', maxGap: 'PT3M', maxPoints: 512 } } })

const slope = ref(trend, 'slope')
const trendStart = ref('metricValues', trend, 'inputTimeStart')
const trendEnd = ref('metricValues', trend, 'inputTimeEnd')
const validTrend = and(fresh, ne(slope, absent), ne(trendStart, absent), eq(trendEnd, observedAt),
  ge(binary('subtract', trendEnd, trendStart), number(3 * minute)))
const trueValue = boolean(true)
function rule(key: string, label: Text, inputs: string[], expr: object, resultType: Record<string, unknown>) {
  template.definitions.push({ id: key, name: local(`rule.${key}.name`, label), type: 'composite', window: schedule,
    inputs: inputs.map(key => input(key, 'optional')), expressionTree: tree(expr), resultType })
}
rule('validTrend', text('趋势可用', 'Trend available', '傾向を使用可能'), [level, trend], validTrend, { type: 'boolean' })
const trendAvailable = eq(ref('validTrend'), trueValue)
const round = (value: object, decimals: number) => ({ type: 'call', function: 'math.round', arguments: [value, number(decimals)] })
// The signal calculator returns m/s. Derive lead time from observed depth (not the fit's intercept).
// Round to timestamp resolution before comparing the inclusive lead and horizon boundaries.
const forecastMillis = round(binary('multiply', binary('divide', margin, slope), number(1000)), 0)
const forecast = 'forecastMillis'
rule(forecast, text('自观测起预计到达时长', 'Forecast duration from observation', '観測から到達までの予測時間'), [level, trend, 'validTrend'],
  when(and(validRim, trendAvailable, lt(depth, rim), gt(slope, number(0))), forecastMillis, absent), { type: 'long' })
const crossing = 'crossingMillis'
rule(crossing, text('预计到达时间戳', 'Estimated crossing timestamp', '到達予測のタイムスタンプ'), [level, forecast],
  when(ne(ref(forecast), absent), binary('add', observedAt, ref(forecast)), absent), { type: 'long' })
const crossingTime = ref(crossing)
const remaining = binary('subtract', crossingTime, now)

function output(key: string, label: Text, inputs: string[], expr: object, hint: Text, options: {
  kind?: string; unit?: string; persist?: boolean; states?: [Text, HealthStatusTone][]; presentation?: Record<string, unknown>
} = {}) {
  const { kind = 'double', unit, persist = true, states, presentation } = options
  const resultType = states ? { type: 'enum', valueType: { type: 'int' }, elements: states.map(([state, tone], value) => ({
    value, text: local(`rule.${key}.result.enum.${value}`, state), textI18n: state, icon: healthStatusIcon[tone],
  })) }
    : { type: kind, ...(unit && { unit }) }
  rule(key, label, inputs, expr, resultType)
  template.outputs.push({ metricId: key, label: local(`output.${key}.label`, label), valueType: kind, displayHint: hint,
    ...(unit && { unit }), ...(presentation && { options: presentation }), persist, publish: false })
}

// Show the projection regardless of the warning cap. The cap uses the original
// projection duration, so the same observation cannot age into eligibility.
const risingRisk = when(and(ne(crossingTime, absent), ne(ref(forecast), absent), le(ref(forecast), horizon)),
  when(le(remaining, number(0)), number(4), when(le(remaining, lead), number(2), number(1))), number(1))
const forecastRisk = when(validForecastSettings, when(trendAvailable, when(gt(slope, number(0)), risingRisk, number(0)), number(9)), number(8))
output('risk', text('井口越界风险', 'Rim crossing risk', '上端到達リスク'), [level, trend, 'validTrend', forecast, crossing],
  when(validRim, when(validObservationSetting,
    when(fresh, when(reached, number(3), forecastRisk), when(hasDepth, number(6), number(5))), number(8)), number(7)),
  text('实测到达或超过井口时优先显示实测状态。预测时长从最新观测起算，超过预警预测时长上限时只展示估算、不预警。未超上限且进入提前量才预警；预计时刻已过不等于实测到达。',
    'An observed rim crossing takes precedence. Forecasts longer than the warning cap, measured from the last reading, are displayed without a warning. Shorter forecasts warn within the lead time; an elapsed forecast is not an observed crossing.',
    '上端への実測到達を優先します。最新観測からの予測時間が警告対象の上限を超える場合は、推定のみ表示します。上限以内で先行時間に入った場合に警告します。予測時刻の経過は実測到達ではありません。'),
  { kind: 'enum', persist: false, presentation: { cardTrendOutput: 'margin', cardReading: {
    showEstimated: true, countdown: {
      output: 'estimatedCrossingAt', validUntilFromFacts: true,
      label: text('预计 {duration}后到达井口', 'Expected to reach the rim in {duration}', '上端到達まであと {duration} の見込み'),
      elapsedLabel: text('预计时刻已到，待实测确认', 'Expected time reached; awaiting observation', '予測時刻に到達・観測待ち'),
    },
  } }, states: [
    [text('未见上涨趋势', 'No rising trend', '上昇傾向なし'), 'normal'],
    [text('上涨，未进入预警', 'Rising, outside warning lead', '上昇・警告時間外'), 'observing'],
    [text('预计即将到达井口', 'Expected to reach rim soon', 'まもなく上端に到達する見込み'), 'abnormal'],
    [text('实测已达或超过井口', 'Observed at or above rim', '実測で上端以上'), 'critical'],
    [text('预计时刻已过，待观测确认', 'Forecast elapsed; awaiting observation', '予測時刻経過・観測待ち'), 'abnormal'],
    [text('无可用水深观测', 'No usable depth observation', '有効な水深観測なし'), 'unknown'],
    [text('水深观测已过期', 'Depth observation expired', '水深観測の期限切れ'), 'unknown'],
    [text('需配置有效井口高度', 'Set a valid rim height', '有効な上端高さを設定'), 'attention'],
    [text('时间参数无效', 'Invalid timing settings', '時間の設定が不正'), 'attention'],
    [text('趋势数据不足或断档', 'Insufficient or gapped trend data', '傾向データ不足・欠測'), 'unknown'],
  ] })
output('margin', text('距井口水位余量', 'Distance below rim', '上端までの水位余裕'), [level],
  when(and(validRim, fresh), round(margin, 3), absent),
  text('井口高度减去最新有效水深，负值表示实测高于井口。', 'Rim height minus the latest valid depth. Negative means above the rim.', '上端高さから最新の有効水深を引きます。負値は上端超過です。'),
  { unit: 'm' })
output('remainingMinutes', text('预计剩余时间', 'Estimated minutes remaining', '予測残り時間'), [crossing],
  when(and(ne(crossingTime, absent), gt(remaining, number(0))),
    round(binary('divide', remaining, { type: 'literal', valueType: 'decimal', value: '60000.000000' }), 2), absent),
  text('预计到达时刻减去本次评估时刻。无可靠外推或时刻已过时留空。', 'Forecast crossing time minus evaluation time. Blank when unavailable or elapsed.', '到達予測時刻から評価時刻を引きます。予測不能・時刻経過時は空欄です。'),
  { unit: 'min', persist: false })
output('riseRate', text('水位变化速度', 'Rate of level change', '水位の変化速度'), [trend, 'validTrend'],
  when(trendAvailable, round(binary('multiply', slope, number(60)), 4), absent),
  text('按配置的回看时长，以实际观测时间拟合水位变化率；负值表示回落。', 'Rate fitted to observation times over the configured lookback. Negative means falling.', '設定した参照期間の観測時刻から求めた変化率です。負値は低下です。'),
  { unit: 'm/min', persist: false })
output('estimatedCrossingAt', text('预计到达井口时刻', 'Estimated time of reaching rim', '上端到達の予測時刻'), [crossing], crossingTime,
  text('以最近一次有效观测为起点外推，不随定时评估顺延。超过预警预测时长上限仍展示估算；观测过期、趋势不足、非上涨或实测已达井口时留空。',
    'Projected from the latest valid observation, not from each evaluation. Forecasts beyond the warning cap are still displayed. Blank when data is stale, insufficient, not rising, or the rim has been reached.',
    '最新の有効観測時刻から予測し、評価のたびに先送りしません。警告対象の上限を超えても推定は表示します。期限切れ、観測不足、上昇なし、実測到達時は空欄です。'),
  { kind: 'date', persist: false })

// Carry the observation's absolute deadline without exposing execution parameters or changing the forecast.
const expiryLabel = text('本轮观测到期时刻', 'Observation expiration for this evaluation', '今回の観測の有効期限')
rule(observationExpiresAt, expiryLabel, [level],
  when(and(hasDepth, validObservationSetting), binary('add', observedAt, validity), absent), { type: 'date' })
template.outputs.push({ metricId: observationExpiresAt, label: local(`output.${observationExpiresAt}.label`, expiryLabel),
  valueType: 'date', persist: false, publish: false })

const device = 'example-manhole'
const start = 1_794_800_000_000
const samples = [[0, 1.9], [1, 2.0], [2, 2.1], [3, 2.2], [9, 2.4]].map(([offset, value], index) => {
  const timestamp = start + offset * minute
  return { thingType: 'device', thingId: device, metricId: 'depth', sampleId: `depth-${index}`, unit: 'm',
    value, eventTime: timestamp, ingestTime: timestamp, processTime: timestamp, quality: { valid: true } }
})
export const manholeLevelTrend: MetricTemplateStarter = {
  id, name: name.zh, description: description.zh, groupId: 'environment', icon: 'DashboardOutlined',
  groupName: '环境与工况', groupNameI18n: text('环境与工况', 'Environment and operating conditions', '環境と動作条件'),
  providerName: '通用 IoT 模板', providerNameI18n: text('通用 IoT 模板', 'General IoT templates', '汎用 IoT テンプレート'), template,
  simulation: { configuration: { ownerType: 'device', ownerId: device, targetType: 'device', targetId: device, slot: 'example',
    state: 'disabled', revision: 0, templateId: template.id, templateVersion: template.version, enabledAt: start,
    inputMappings: { level: { kind: 'property', id: 'depth' } }, parameters: { rimHeight: 2.4 } },
  samples, endAt: start + 16 * minute },
}
