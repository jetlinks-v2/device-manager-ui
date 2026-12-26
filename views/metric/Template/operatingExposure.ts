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
const observationLabel = text('监测值', 'Reading', '監視値')
const cardObservation = 'operatingCardObservation'
const minute = 60_000
const template: MetricTemplate = {
  id: `iot-${id}`, version: '7', thingType: 'device', name: name.zh, enabled: true,
  inputDefinitions: [{ id: point, name: local('input.point.name', text('工况观测值', 'Operating observation', '観測値')),
    valueType: { type: 'double' }, presence: 'optional' }],
  parameterDefinitions: [], parameters: {}, definitions: [], outputs: [],
  options: { category: 'environment', icon: 'DashboardOutlined', description: description.zh, notes: notes.zh, i18nMessages: messages,
    inputHints: { [point]: { sources: ['property'] } },
    // 全部设备卡片按摘要独立取值，主读数不一定能取得关联输出。
    presentation: { settings: { primaryOutput: 'condition', summaryOutputs: ['risk', 'deviation'], resultFactsOutput: cardObservation } } },
}

const normalBoundsDescription = text('用于判断监测值是否超出正常工作范围。',
  'Used to determine whether the reading is outside the normal operating range.', '監視値が正常動作範囲を外れているかどうかを判定します。')
const extremeBoundsDescription = text('用于判断监测值是否超出允许的极限范围。',
  'Used to determine whether the reading is outside the allowable limits.', '監視値が許容限界を外れているかどうかを判定します。')
for (const [key, names, explanation] of [
  ['l', text('正常下限', 'Normal lower bound', '正常下限'), normalBoundsDescription],
  ['u', text('正常上限', 'Normal upper bound', '正常上限'), normalBoundsDescription],
  ['x', text('极限下限', 'Allowable extreme lower bound', '許容下限'), extremeBoundsDescription],
  ['y', text('极限上限', 'Allowable extreme upper bound', '許容上限'), extremeBoundsDescription],
] as const) template.parameterDefinitions.push({ id: key, name: local(`parameter.${key}.name`, names),
  description: local(`parameter.${key}.description`, explanation),
  valueType: { type: 'double' }, expands: { editable: true, unitFromInput: point } })
template.parameterDefinitions.push({ id: 'h', name: local('parameter.h.name', text('观测有效时长', 'Observation validity', '観測値の有効時間')),
  description: local('parameter.h.description', text('单条监测数据从观测时间起可用于工况判断的最长时间。',
    'Maximum time a reading can be used to assess operating conditions, measured from its observation time.', '観測時刻から、監視値を工況判定に使用できる最長時間です。')),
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
  hint: Text; states?: [Text, HealthStatusTone][]; unit?: string; persist?: boolean; displayUnitFromInput?: { input: string; difference: boolean }; cardReading?: Record<string, unknown>; inputs?: ReturnType<typeof input>[]
}) {
  const kind = options.states ? 'enum' : 'double'
  const resultType = options.states ? { type: kind, valueType: { type: 'int' }, elements: options.states.map(([title, tone], value) => ({
    value, text: local(`rule.${key}.result.enum.${value}`, title), textI18n: title, icon: healthStatusIcon[tone],
  })) } : { type: kind, ...(options.unit ? { unit: options.unit } : {}) }
  template.definitions.push({ id: key, name: local(`rule.${key}.name`, names), type: 'composite', window: schedule,
    inputs: options.inputs ?? [evidence], expressionTree: tree(expression), resultType,
  })
  template.outputs.push({ metricId: key, label: local(`output.${key}.label`, names), valueType: kind,
    ...(options.unit ? { unit: options.unit } : {}), displayHint: options.hint, persist: options.persist ?? true, publish: false,
    ...((options.cardReading || options.displayUnitFromInput) ? { options: {
      ...(options.cardReading && { cardReading: options.cardReading }),
      ...(options.displayUnitFromInput && { displayUnitFromInput: options.displayUnitFromInput }),
    } } : {}) })
}

output('condition', text('当前工况', 'Current operating condition', '現在の動作状態'),
  when(hasAllBounds,
    when(orderedBounds, when(hasObservation, when(fresh, when(extreme, number(2), when(exceed, number(1), number(0))), number(4)), number(3)), number(5)),
    number(6)),
  { hint: text('根据最新有效监测值与正常范围、极限范围的关系判断当前工况。',
    'Assesses current conditions by comparing the latest valid reading with the normal range and allowable limits.',
    '最新の有効な監視値を正常範囲・許容限界と比較して、現在の状態を判定します。'),
  cardReading: { observationLabel,
    noteOutputs: { reading: observationFact, deviation: 'deviation', age: 'observationAge' }, noteUnits: true,
    stateNotes: {
      0: text('监测值 {reading}，处于正常范围内。', 'The reading of {reading} is within the normal range.', '監視値 {reading} は正常範囲内です。'),
      1: text('监测值 {reading}，偏离正常范围 {deviation}，但未超出极限范围。',
        'The reading of {reading} is {deviation} outside the normal range but within the allowable limits.',
        '監視値 {reading} は正常範囲から {deviation} 外れていますが、許容限界内です。'),
      2: text('监测值 {reading} 已超出极限范围，偏离正常范围 {deviation}。',
        'The reading of {reading} exceeds the allowable limits and is {deviation} outside the normal range.',
        '監視値 {reading} は許容限界を超え、正常範囲から {deviation} 外れています。'),
      3: text('本次没有读到有效监测值，或无法确认其观测时间。',
        'No valid reading or reliable observation time was available for this evaluation.', '今回の評価では有効な監視値または確かな観測時刻を取得できませんでした。'),
      4: text('距上次观测已过 {age}，达到或超过观测有效时长。',
        'The last reading was observed {age} ago and has reached or exceeded its validity period.', '最終観測から {age} が経過し、有効時間に達したか超えています。'),
      5: text('正常范围与极限范围的上下限关系不成立，无法判断当前工况。',
        'The normal and allowable bounds are out of order, so current conditions cannot be assessed.', '正常範囲と許容限界の上下限の関係が不正なため、現在の状態を判定できません。'),
      6: text('缺少正常范围或极限范围的边界，无法判断当前工况。',
        'One or more normal or allowable bounds are missing, so current conditions cannot be assessed.', '正常範囲または許容限界の境界が不足しているため、現在の状態を判定できません。'),
    },
  },
  states: [[text('正常', 'Normal', '正常'), 'normal'], [text('超出正常范围', 'Outside normal range', '正常範囲外'), 'abnormal'],
    [text('超出极限范围', 'Outside allowable limits', '許容限界外'), 'critical'], [text('无有效数据', 'No valid data', '有効なデータなし'), 'unknown'],
    [text('数据已过期', 'Data expired', 'データの期限切れ'), 'unknown'], [text('指标参数配置错误', 'Invalid metric parameters', '指標パラメータ設定エラー'), 'attention'],
    [text('请配置工况上下限', 'Set operating bounds', '運転範囲の上下限を設定してください'), 'attention']] })
output('deviation', text('超限幅度', 'Excursion magnitude', '超過幅'),
  when(usable, when(low, binary('subtract', lower, value), when(high, binary('subtract', value, upper), number(0))), absent),
  { displayUnitFromInput: { input: point, difference: true }, hint: text('监测值超出正常范围的幅度。',
    'How far the reading is outside the normal range.', '監視値が正常範囲をどれだけ外れているかを示します。') })
output('observationAge', text('距上次观测', 'Age of last observation', '最終観測からの経過時間'),
  when(hasObservation, seconds(age), absent), { unit: 's', persist: false,
    hint: text('最近一条监测数据的观测时间距本次评估的时长。达到观测有效时长后，数据视为过期，不再用于判断工况。',
      'Time from the last observation to this evaluation. Once its validity period is reached, the reading expires and is no longer used to assess operating conditions.',
      '最終観測から今回の評価までの時間です。有効時間に達すると期限切れとなり、工況判定には使用されません。') })

// Enter/exit require the same fresh evidence. A stale value can cancel a candidate, but cannot confirm recovery.
template.definitions.push({ id: temporalRisk, name: local('rule.temporalRisk.name', text('持续超限与恢复判定', 'Sustained excursion and recovery', '連続超過と復帰の判定')),
  type: 'feature', inputs: [input(point)], window: schedule, temporalCondition: { dwell: 'PT2M', recovery: 'PT2M', maxNoData: 'P7D',
    enterTree: tree(and(usable, exceed)), exitTree: tree(and(usable, le(lower, value), le(value, upper))) } })
const temporalValue = ref(temporalRisk)
// A missing result in the current round must not be filled by an earlier temporal verdict.
const fromThisEvaluation = (key: string) => and(ne(ref(key), absent), eq(ref('metricValues', key, 'evaluationTime'), now))
output('risk', text('持续超限状态', 'Sustained excursion status', '連続超過の状態'),
  when(and(usable, fromThisEvaluation(temporalRisk)), when(eq(temporalValue, boolean(true)), number(1), number(0)), number(2)),
  { hint: text('连续超出正常范围达到超限确认时长后判定为持续超限；连续回到正常范围达到恢复确认时长后解除。',
    'Sustained excursion is confirmed after readings stay outside the normal range for the confirmation period. It clears once readings stay normal for the recovery period.',
    '正常範囲外の状態が確認時間に達すると連続超過となり、正常範囲内の状態が復帰確認時間に達すると解除されます。'),
  cardReading: { noteRuleDurations: { dwell: { rule: temporalRisk, field: 'dwell' } }, stateNotes: {
    0: text('尚未确认持续超限，或已确认恢复。', 'A sustained excursion has not been confirmed or recovery is complete.', '連続超過は未確認、または復帰済みです。'),
    1: text('超出正常范围已达到设定的 {dwell}。连续回到正常范围达到恢复确认时长后解除。',
      'The excursion reached the configured {dwell} confirmation period. It clears once readings stay normal for the recovery period.',
      '正常範囲外の状態が設定された {dwell} に達しました。正常範囲内の状態が復帰確認時間に達すると解除されます。'),
    2: text('本次缺少有效判定结果，不视为已恢复。', 'No valid assessment was available this time. This does not count as recovery.', '今回は有効な判定結果がなく、復帰とはみなしません。'),
  } },
  states: [[text('无持续超限', 'No sustained excursion', '連続超過なし'), 'observing'],
    [text('持续超限', 'Sustained excursion', '連続超過'), 'critical'], [text('无法判定', 'Unable to assess', '評価不能'), 'unknown']],
  inputs: [evidence, input(temporalRisk, 'optional')] })

// 记录同轮实际判定用的有效读数，用于追溯历史工况；缺测、过期或边界有误时不补值。
output(observationFact, observationLabel, when(usable, value, absent), {
  persist: true, displayUnitFromInput: { input: point, difference: false },
  hint: text('本次用于判断工况的实际设备上报属性值。',
    'The actual device property value used in this evaluation.', '今回の工況判定に使用した機器の属性報告値です。'),
})

// 展示快照不出现在输出选择器中，单独引用同轮监测值，保留原输出的历史入口。
const cardObservationLabel = text('工况卡片读数', 'Operating condition card reading', '動作状態カードの観測値')
output(cardObservation, cardObservationLabel, when(fromThisEvaluation(observationFact), ref(observationFact), absent), {
  inputs: [input(observationFact, 'optional')], persist: false, hint: cardObservationLabel,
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
