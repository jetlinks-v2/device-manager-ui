import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { absent, and, binary, boolean, eq, ge, gt, input, le, lt, ne, now, number, or, param, ref, schedule, seconds, text, tree, when, type Text } from './healthRuleExpressions'
import { healthStatusIcon, type HealthStatusTone } from './healthLevel'

const id = 'operating-exposure'
const name = text('环境工况监测', 'Operating condition monitoring', '動作環境の監視')
const description = text('按正常范围和极限范围判断当前工况，并跟踪持续超限与恢复。',
  'Check a numeric property against its normal and allowable extreme ranges and track sustained excursions.',
  '機器プロパティを正常範囲と許容限界で判定し、連続超過と復帰を監視します。')
const notes = text('绑定一个数值属性，按来源单位填写四项边界；地区气温仅作为环境参考，不等同设备实际工况。每分钟评估；读数过期后不再用于判断当前工况或确认恢复。持续超限确认和恢复确认默认各 2 分钟，可在模板规则中分别修改。样例边界不是行业标准。',
  'Bind one numeric property and set all four bounds in its source unit; regional air temperature is an environmental reference, not the actual device operating condition. Evaluates once a minute. Expired readings cannot establish current conditions or confirm recovery. Excursion and recovery confirmation default to two minutes each and can be edited separately in the template rule. Example bounds are not industry standards.',
  '数値プロパティを一つ選び、同じ単位で四つの境界を入力します。地域の気温は環境の参考値であり、機器の実際の動作状態とは異なります。毎分評価し、期限切れの観測値は現在の状態や復帰の判定に使用しません。連続超過と復帰の確認時間は既定で各2分です。テンプレートのルールで個別に変更できます。例の境界は業界標準ではありません。')
const messages: Record<string, Text> = { name, description, notes }
const local = (key: string, label: Text) => { messages[key] = label; return label.zh }
const point = 'point'
const evidence = input(point, 'optional')
const temporalRisk = 'temporalRisk'
const observationFact = 'operatingObservationFact'
const minute = 60_000
const template: MetricTemplate = {
  id: `iot-${id}`, version: '6', thingType: 'device', name: name.zh, enabled: true,
  inputDefinitions: [{ id: point, name: local('input.point.name', text('工况观测值', 'Operating observation', '観測値')),
    valueType: { type: 'double' }, presence: 'optional' }],
  parameterDefinitions: [], parameters: {}, definitions: [], outputs: [],
  options: { category: 'environment', icon: 'DashboardOutlined', description: description.zh, notes: notes.zh, i18nMessages: messages,
    inputHints: { [point]: { sources: ['property'] } },
    presentation: { settings: { primaryOutput: 'condition', summaryOutputs: ['risk', 'deviation'], resultFactsOutput: observationFact } } },
}

for (const [key, names] of [
  ['l', text('正常下限', 'Normal lower bound', '正常下限')], ['u', text('正常上限', 'Normal upper bound', '正常上限')],
  ['x', text('极限下限', 'Allowable extreme lower bound', '許容下限')], ['y', text('极限上限', 'Allowable extreme upper bound', '許容上限')],
] as const) template.parameterDefinitions.push({ id: key, name: local(`parameter.${key}.name`, names),
  valueType: { type: 'double' }, expands: { editable: true, unitFromInput: point } })
template.parameterDefinitions.push({ id: 'h', name: local('parameter.h.name', text('观测有效时长', 'Observation validity', '観測値の有効時間')),
  valueType: { type: 'long', min: minute, max: 7 * 24 * 60 * minute },
  expands: { editable: true, editor: 'durationMillis', defaultValue: 90 * minute } })

const value = ref(point), lower = param('l'), upper = param('u'), extremeLower = param('x'), extremeUpper = param('y')
const sourceTime = ref('metricValues', point, 'inputTimeEnd')
const age = binary('subtract', now, sourceTime)
const hasObservation = and(ne(value, absent), ne(sourceTime, absent), gt(sourceTime, number(0)), ge(now, sourceTime))
// A scheduled read can return the same source record many times; only its original timestamp controls expiry.
const fresh = and(hasObservation, lt(age, param('h')))
const hasAllBounds = and(ne(extremeLower, absent), ne(lower, absent), ne(upper, absent), ne(extremeUpper, absent))
const orderedBounds = and(le(extremeLower, lower), le(lower, upper), le(upper, extremeUpper))
const usable = and(hasAllBounds, orderedBounds, fresh)
const low = lt(value, lower), high = gt(value, upper)
const exceed = or(low, high), extreme = or(lt(value, extremeLower), gt(value, extremeUpper))

function output(key: string, names: Text, expression: object, options: {
  hint: Text; states?: [Text, HealthStatusTone][]; unit?: string; persist?: boolean; displayUnitFromInput?: { input: string; difference: boolean }; observationLabel?: Text; extraInputs?: ReturnType<typeof input>[]
}) {
  const kind = options.states ? 'enum' : 'double'
  const resultType = options.states ? { type: kind, valueType: { type: 'int' }, elements: options.states.map(([title, tone], value) => ({
    value, text: local(`rule.${key}.result.enum.${value}`, title), textI18n: title, icon: healthStatusIcon[tone],
  })) } : { type: kind, ...(options.unit ? { unit: options.unit } : {}) }
  template.definitions.push({ id: key, name: local(`rule.${key}.name`, names), type: 'composite', window: schedule,
    inputs: [evidence, ...(options.extraInputs ?? [])], expressionTree: tree(expression), resultType,
  })
  template.outputs.push({ metricId: key, label: local(`output.${key}.label`, names), valueType: kind,
    ...(options.unit ? { unit: options.unit } : {}), displayHint: options.hint, persist: options.persist ?? true, publish: false,
    ...(options.observationLabel ? { options: { cardReading: { observationLabel: options.observationLabel } } } : {}),
    ...(options.displayUnitFromInput ? { options: { displayUnitFromInput: options.displayUnitFromInput } } : {}) })
}

output('condition', text('当前工况', 'Current operating condition', '現在の動作状態'),
  when(hasAllBounds,
    when(orderedBounds, when(hasObservation, when(fresh, when(extreme, number(2), when(exceed, number(1), number(0))), number(4)), number(3)), number(5)),
    number(6)),
  { observationLabel: text('当前值', 'Reading', '現在値'), hint: text('用最新有效读数与正常范围、极限范围比较。请在「计算参数」中填写正常上下限和极限上下限。每组上限不得小于下限，且正常范围须在极限范围内。缺少可用观测或观测已过期时，不判为正常。',
    'Compares the latest usable reading with the normal and allowable ranges. Set both pairs of bounds in Calculation Parameters. Each upper bound must be at least its lower bound, and the normal range must fit within the allowable range. Missing or expired readings do not count as normal.',
    '最新の有効値を正常範囲・許容範囲と比較します。計算パラメーターで両方の上下限を設定してください。上限は下限以上とし、正常範囲は許容範囲に含めてください。欠測や期限切れは正常と判定しません。'),
  states: [[text('正常', 'Normal', '正常'), 'normal'], [text('超出正常范围', 'Outside normal range', '正常範囲外'), 'abnormal'],
    [text('超出极限范围', 'Outside allowable limits', '許容限界外'), 'critical'], [text('无可用观测', 'No usable observation', '有効な観測値なし'), 'unknown'],
    [text('观测已过期', 'Observation expired', '観測値の期限切れ'), 'unknown'], [text('工况上下限配置数值有误', 'Invalid operating bounds', '工況の上下限設定値が不正'), 'attention'],
    [text('需配置工况上下限', 'Set operating bounds', '運転範囲の上下限を設定'), 'attention']] })
output('deviation', text('超限幅度', 'Excursion magnitude', '超過幅'),
  when(usable, when(low, binary('subtract', lower, value), when(high, binary('subtract', value, upper), number(0))), absent),
  { displayUnitFromInput: { input: point, difference: true }, hint: text('读数低于正常下限或高于正常上限的差值，沿用来源单位，百分数之差用百分点表示。正常时为 0，无法判断时显示「—」。',
    'Distance beyond the normal bound, in the source unit (percentage points for percentages). Zero within range; blank when unassessable.',
    '超えた側の正常境界からの差を属性と同じ単位で示します。百分率の差はパーセントポイントで示します。範囲内は 0、評価不能時は空欄です。') })
output('observationAge', text('距上次观测', 'Age of last observation', '最終観測からの経過時間'),
  when(hasObservation, seconds(age), absent), { unit: 's', persist: false,
    hint: text('从最近一条观测的原始时间到本次评估经过的秒数。达到观测有效时长即过期。',
      'Seconds from the last observation’s original timestamp to this evaluation. It expires at the configured validity limit.',
      '最新の観測の元の時刻から今回の評価までの秒数です。有効時間に達すると期限切れになります。') })

// Enter/exit require the same fresh evidence. A stale value can cancel a candidate, but cannot confirm recovery.
template.definitions.push({ id: temporalRisk, name: local('rule.temporalRisk.name', text('持续超限与恢复判定', 'Sustained excursion and recovery', '連続超過と復帰の判定')),
  type: 'feature', inputs: [input(point)], window: schedule, temporalCondition: { dwell: 'PT2M', recovery: 'PT2M', maxNoData: 'P7D',
    enterTree: tree(and(usable, exceed)), exitTree: tree(and(usable, le(lower, value), le(value, upper))) } })
const temporalValue = ref(temporalRisk)
output('risk', text('持续超限状态', 'Sustained excursion status', '連続超過の状態'),
  when(and(usable, ne(temporalValue, absent)), when(eq(temporalValue, boolean(true)), number(1), number(0)), number(2)),
  { hint: text('刚超出正常范围、尚未达到超限时长时，仍为「无持续超限」。达到超限时长后显示「持续超限」；读数刚回到正常范围、尚未达到恢复时长时，仍为「持续超限」。缺测或过期显示「无法判定」，不视为恢复。',
    'A brief excursion still shows No sustained excursion. Once the required duration is reached, the state stays at Sustained excursion until readings have remained normal for the recovery period. Missing or expired readings are shown as Unable to assess, not as recovery.',
    '範囲外になっても所定の時間に達するまでは「連続超過なし」です。時間に達すると「連続超過」となり、正常範囲に戻ってから復帰時間を満たすまで続きます。欠測や期限切れは「評価不能」であり、復帰とはみなしません。'),
  states: [[text('无持续超限', 'No sustained excursion', '連続超過なし'), 'observing'],
    [text('持续超限', 'Sustained excursion', '連続超過'), 'critical'], [text('无法判定', 'Unable to assess', '評価不能'), 'unknown']],
  extraInputs: [input(temporalRisk, 'optional')] })

// 展示同轮实际判定用的读数；仅保留当前事实，不将其作为独立的历史指标。
const observationFactName = text('工况判定读数', 'Operating condition reading', '動作状態の判定値')
output(observationFact, observationFactName, when(usable, value, absent), {
  persist: false, hint: observationFactName,
})

const device = 'example-exposure-device'
const start = 1_794_800_000_000
const samples = [[0, 35], [1, 43], [2, 38], [4, 46], [5, 46], [6, 46], [7, 38], [8, 38], [9, 38], [14, 8]].map(([offset, value], index) => {
  const timestamp = start + offset * minute
  return { thingType: 'device', thingId: device, metricId: 'temperature', sampleId: `exposure-${index}`, unit: '°C',
    value, eventTime: timestamp, ingestTime: timestamp, processTime: timestamp, quality: { valid: true } }
})
export const operatingExposure: MetricTemplateStarter = {
  id, name: name.zh, description: description.zh, groupId: 'environment', icon: 'DashboardOutlined',
  groupName: '环境与工况', groupNameI18n: text('环境与工况', 'Environment and operating conditions', '環境と動作条件'),
  providerName: '通用 IoT 模板', providerNameI18n: text('通用 IoT 模板', 'General IoT templates', '汎用 IoT テンプレート'), template,
  simulation: { configuration: { ownerType: 'device', ownerId: device, targetType: 'device', targetId: device, slot: 'example',
    state: 'disabled', revision: 0, templateId: template.id, templateVersion: template.version, enabledAt: start,
    inputMappings: { point: { kind: 'property', id: 'temperature' } }, parameters: { x: 5, l: 10, u: 40, y: 45, h: 3 * minute } },
  samples, endAt: start + 16 * minute },
}
