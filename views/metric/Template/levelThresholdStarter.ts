import type { MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { scenario } from './starterScenario'
import { schedule } from './healthRuleExpressions'

const ref = (id: string, path: string[] = []) => ({ type: 'reference', id, path })
const param = (id: string) => ref('params', [id])
const literal = (value: number) => ({ type: 'literal', valueType: 'double', value: String(value) })
const nullLiteral = () => ({ type: 'literal', valueType: 'null', value: null })
const enumLiteral = (value: number) => ({ type: 'literal', valueType: 'int', value: String(value) })
const binary = (operator: string, left: object, right: object) => ({ type: 'binary', operator, left, right })
const logical = (operator: string, operands: object[]) => ({ type: 'logical', operator, operands })
const tree = (root: object) => ({ version: 1, root })
const states = [
  { value: 0, text: '未达关注液位', textI18n: { zh: '未达关注液位', en: 'Below warning level', ja: '注意液位未満' } },
  { value: 1, text: '已达关注液位', textI18n: { zh: '已达关注液位', en: 'At or above warning level', ja: '注意液位以上' } },
]

const starter = scenario({
  id: 'level-threshold-watch', version: '3',
  name: ['液位余量与降雨关注', 'Level margin and rainfall watch'],
  description: ['查看液位是否越线、剩余余量和变化趋势；结合所属地区的小时降水预报，提前关注低余量风险。', 'View threshold state, remaining margin and level trend; use the associated area’s hourly precipitation forecast to watch for low-margin risk.'],
  notes: [
    '当前液位与关注液位必须使用同一现场基准；2m、提前15分钟、最大60分钟、低余量0.2m和小时降水10mm仅为可编辑示例，不是通用标准。可选输入使用地区逐小时预报中所选时段的降水量（mm），不是实况，也不是未来连续数小时的累计量。预报按来源有效期读取，不参与液位涨速或触线时间的系数换算；雨前联合关注也不能预计降雨引起的涨幅或冒溢。趋势至少需要3点，点间隔超过6分钟时不推算。缺数或过期不补零、不猜测；触线时间只是当前趋势外推，不是水力冒溢预测。通过当前对象的所属地区关系选择逐小时预报、预报时刻与小时降水量；天气缺失不阻断实测状态。最多回看15分钟的64个液位点，正值表示上涨、负值表示下降，上报频率与缺口时限应按现场调整。',
    'Current level and warning level must use the same site datum. The 2 m level, 15-minute advance notice, 60-minute maximum horizon, 0.2 m low-margin threshold and 10 mm hourly-rain threshold are editable examples, not universal standards. The optional input is precipitation for the selected hourly forecast bucket (mm), not current conditions or a rolling multi-hour total. Read it within the source validity period; do not convert rainfall into a level-change coefficient. The pre-rain joint watch cannot predict rainfall-driven rise or overflow. The trend needs at least three points and is withheld when a gap exceeds six minutes. Missing or stale data is never filled with zero or guessed; threshold time is a current-trend extrapolation, not a hydraulic overflow forecast. Choose the associated area through the current object’s relationship, then select the forecast time and hourly precipitation field. Missing weather does not block the measured state. Use at most 64 level observations from 15 minutes; positive rates rise and negative rates fall. Adjust sampling and gap limits to the site.',
  ],
  icon: 'LineChartOutlined', group: 'condition',
  inputs: [
    { id: 'level', name: ['当前液位', 'Current level'], presence: 'required', maxAge: 'PT6M', unit: 'm', source: { lookback: 'PT15M', maxPoints: 64 }, valueType: { type: 'double' } },
    { id: 'forecastRainfall', name: ['预报小时降水量', 'Forecast hourly precipitation'], presence: 'optional', unit: 'mm', valueType: { type: 'double' },
      defaultSource: { objectType: 'area', source: { provider: 'objects', sourceType: 'query', configuration: {
        providerId: 'weather', commandId: 'forecastAt', cutoffParameter: 'cutoff', valuePath: '$', parameters: { afterHours: 1 },
      } }, valuePath: ['precipitation1hMm'] } },
  ],
  parameters: [
    { id: 'warningLevel', name: ['关注液位', 'Warning level'], valueType: { type: 'double', unit: 'm', scale: 8 }, expands: { defaultValue: 2, editable: true } },
    { id: 'advanceMinutes', name: ['提前关注时间', 'Advance notice'], valueType: { type: 'double', unit: 'min', min: 0 }, expands: { defaultValue: 15, editable: true } },
    { id: 'maxMinutes', name: ['最大参考时域', 'Maximum reference horizon'], valueType: { type: 'double', unit: 'min', min: 0 }, expands: { defaultValue: 60, editable: true } },
    { id: 'lowMargin', name: ['低余量阈值', 'Low margin threshold'], valueType: { type: 'double', unit: 'm', min: 0, scale: 8 }, expands: { defaultValue: 0.2, editable: true } },
    { id: 'forecastRainfallThreshold', name: ['预报降水阈值', 'Forecast rainfall threshold'], valueType: { type: 'double', unit: 'mm', min: 0, scale: 8 }, expands: { defaultValue: 10, editable: true } },
  ],
  rules: [
    { id: 'margin', name: ['距关注液位余量', 'Margin to warning level'], inputs: [{ id: 'level', metricId: 'level' }], dependsOn: ['level'], expressionTree: tree(binary('subtract', param('warningLevel'), ref('level'))), resultType: { type: 'double' } },
    { id: 'actualState', name: ['实际液位状态', 'Actual level state'], dependsOn: ['level'], expressionTree: tree({ type: 'conditional', condition: binary('ge', ref('level'), param('warningLevel')), whenTrue: enumLiteral(1), whenFalse: enumLiteral(0) }), resultType: { type: 'enum', valueType: { type: 'int' }, elements: states } },
    { id: 'trend', name: ['液位时间趋势', 'Level time trend'], inputs: [{ id: 'signal', metricId: 'level' }], calculator: { provider: 'signal', providerVersion: '1', inputTypes: { signal: { type: 'array', elementType: { type: 'double' } } }, outputType: { type: 'object', properties: [{ id: 'slope', valueType: { type: 'double' } }, { id: 'valueAtCutoff', valueType: { type: 'double' } }, { id: 'rSquared', valueType: { type: 'double' } }] }, parameters: { operation: 'linearTrend', maxGap: 'PT6M', maxPoints: 64 } } },
    { id: 'riseRate', name: ['液位变化速度', 'Level change rate'], dependsOn: ['trend'], expressionTree: tree(binary('multiply', ref('trend', ['slope']), literal(60))), resultType: { type: 'double' } },
    { id: 'referenceMinutes', name: ['预计触线时间', 'Estimated threshold time'], dependsOn: ['margin', 'riseRate'], applicabilityTree: tree(logical('and', [binary('gt', ref('margin'), literal(0)), binary('gt', ref('riseRate'), literal(0)), binary('le', binary('divide', ref('margin'), ref('riseRate')), param('maxMinutes'))])), expressionTree: tree(binary('divide', ref('margin'), ref('riseRate'))), resultType: { type: 'double' } },
    { id: 'approaching', name: ['未越限时提前提示', 'Advance notice before crossing'], dependsOn: ['margin', 'riseRate'], expressionTree: tree(logical('and', [binary('gt', ref('margin'), literal(0)), binary('gt', ref('riseRate'), literal(0)), binary('le', ref('margin'), binary('multiply', ref('riseRate'), param('advanceMinutes'))), binary('le', ref('margin'), binary('multiply', ref('riseRate'), param('maxMinutes')))])), resultType: { type: 'boolean' } },
    { id: 'forecastRainfallValue', name: ['预报小时降水量', 'Forecast hourly precipitation'], type: 'composite', window: schedule, dependsOn: ['forecastRainfall'], expressionTree: tree(ref('forecastRainfall')), resultType: { type: 'double' } },
    { id: 'forecastRisk', name: ['预报降雨且余量偏低', 'Forecast rainfall with low margin'], type: 'composite', window: schedule, dependsOn: ['margin', 'forecastRainfall'], expressionTree: tree({ type: 'conditional', condition: binary('ne', ref('forecastRainfall'), nullLiteral()), whenTrue: { type: 'conditional', condition: logical('and', [binary('gt', ref('margin'), literal(0)), binary('le', ref('margin'), param('lowMargin')), binary('ge', ref('forecastRainfall'), param('forecastRainfallThreshold'))]), whenTrue: enumLiteral(1), whenFalse: enumLiteral(0) }, whenFalse: nullLiteral() }), resultType: { type: 'enum', valueType: { type: 'int' }, elements: [{ value: 0, text: '未满足雨前关注条件', textI18n: { zh: '未满足雨前关注条件', en: 'Pre-rain watch conditions not met', ja: '降雨前の注意条件未成立' } }, { value: 1, text: '预报降雨且余量偏低', textI18n: { zh: '预报降雨且余量偏低', en: 'Forecast rainfall with low margin', ja: '降雨予報かつ余裕小' } }] } },
  ],
  outputs: [
    { metricId: 'actualState', name: ['实际液位状态', 'Actual level state'], valueType: 'enum', persist: true },
    { metricId: 'margin', name: ['距关注液位余量', 'Margin to warning level'], valueType: 'double', unit: 'm' },
    { metricId: 'riseRate', name: ['液位变化速度', 'Level change rate'], valueType: 'double', unit: 'm/min' },
    { metricId: 'referenceMinutes', name: ['预计触线时间', 'Estimated threshold time'], valueType: 'double', unit: 'min' },
    { metricId: 'forecastRainfallValue', name: ['预报小时降水量', 'Forecast hourly precipitation'], valueType: 'double', unit: 'mm' },
    { metricId: 'approaching', name: ['未越限时提前提示', 'Advance notice before crossing'], valueType: 'boolean' },
    { metricId: 'forecastRisk', name: ['预报降雨且余量偏低', 'Forecast rainfall with low margin'], valueType: 'enum' },
  ],
  samples: [
    ...Array(6).fill(1.85).map((value, index) => ({ metricId: 'level', value, offsetSeconds: index * 60 })),
    ...[12, 12, 12, 12, 12, 12].map((value, index) => ({ metricId: 'forecastRainfall', value, offsetSeconds: index * 60 })),
  ].sort((a, b) => a.offsetSeconds - b.offsetSeconds),
  reference: { name: 'EPA SWMM', url: 'https://www.epa.gov/water-research/storm-water-management-model-swmm' },
})

const messages = starter.template.options!.i18nMessages as Record<string, Record<string, string>>
for (const state of states) {
  messages[`rule.actualState.result.enum.${state.value}`] = state.textI18n
}
messages['rule.forecastRisk.result.enum.0'] = { zh: '未满足雨前关注条件', en: 'Pre-rain watch conditions not met', ja: '降雨前の注意条件未成立' }
messages['rule.forecastRisk.result.enum.1'] = { zh: '预报降雨且余量偏低', en: 'Forecast rainfall with low margin', ja: '降雨予報かつ余裕小' }
starter.template.outputs = starter.template.outputs.map(output => ({
  ...output,
  persist: output.metricId === 'actualState',
  ...(output.metricId === 'actualState' ? { history: { mode: 'onChange', deadband: 0, intervalMillis: 0, maxIntervalMillis: 0 } } : {}),
  options: { ...(output.options || {}), explain: false },
}))

const japanese: Record<string, string> = {
  name: '液位余裕と降雨への注意',
  description: '液位の超過、余裕、変化傾向を確認し、所属地域の時間別降水予報と組み合わせて余裕不足に早めに注意します。',
  notes: '注意液位2m、低余量0.2m、時間降水10mm、15分と60分は現場基準の編集可能な例で標準値ではありません。現在オブジェクトの所属地域への関係を選び、予報時刻と時間別予報の1時間降水量（mm）を指定します。実況や将来の複数時間累計ではありません。雨前の注意条件は降雨による液位上昇幅や冒溢を予測しません。予報は元データの有効期限を守り、液位変化係数に換算しません。傾向は3点以上が必要で、6分を超える欠測間隔では推算しません。天候欠測でも実測状態は停止しません。',
  'input.level.name': '現在の液位', 'input.forecastRainfall.name': '予報の1時間降水量',
  'parameter.warningLevel.name': '注意液位', 'parameter.advanceMinutes.name': '事前注意時間', 'parameter.maxMinutes.name': '最大予測時間',
  'parameter.lowMargin.name': '低余量の閾値', 'parameter.forecastRainfallThreshold.name': '予報降水量の閾値',
  'rule.margin.name': '注意液位までの余裕', 'rule.actualState.name': '実液位状態', 'rule.trend.name': '液位の時間傾向',
  'rule.riseRate.name': '液位変化速度', 'rule.referenceMinutes.name': '到達予測時間', 'rule.approaching.name': '超過前の事前通知',
  'rule.forecastRainfallValue.name': '予報の1時間降水量', 'output.actualState.label': '実液位状態',
  'rule.forecastRisk.name': '降雨予報かつ余裕小', 'output.forecastRisk.label': '降雨予報かつ余裕小',
  'output.approaching.label': '超過前の事前通知',
  'output.margin.label': '注意液位までの余裕', 'output.riseRate.label': '液位変化速度',
  'output.referenceMinutes.label': '到達予測時間', 'output.forecastRainfallValue.label': '予報の1時間降水量',
}
starter.template.options = {
  ...starter.template.options,
  presentation: { settings: { primaryOutput: 'actualState', summaryOutputs: ['margin', 'forecastRisk'] } },
  i18nMessages: Object.fromEntries(Object.entries(messages).map(([key, value]) => [key, { ...value, ...(japanese[key] ? { ja: japanese[key] } : {}) }])),
}

export const levelThresholdStarter: MetricTemplateStarter = starter
