import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import test from 'node:test'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { operatingExposure } = await loadMetricTestModule('../views/metric/Template/operatingExposure.ts')
const { template, simulation } = operatingExposure
if (process.env.OPERATING_EXPOSURE_EXAMPLE) {
  await writeFile(process.env.OPERATING_EXPOSURE_EXAMPLE, JSON.stringify({ ...simulation, template }))
}

test('uses one numeric device property, with bounds in its unit and configurable observation validity', () => {
  assert.deepEqual(template.inputDefinitions.map(({ id, valueType }) => [id, valueType]), [['point', { type: 'double' }]])
  assert.deepEqual(template.options.inputHints.point.sources, ['property'])
  assert.deepEqual(template.parameterDefinitions.filter(({ expands }) => expands.unitFromInput === 'point').map(({ id }) => id), ['l', 'u', 'x', 'y'])
  for (const { id, expands } of template.parameterDefinitions.filter(item => item.expands.unitFromInput === 'point')) {
    assert.equal(expands.editable, true)
    assert.equal(expands.defaultValue, undefined)
    assert.equal(template.parameters[id], undefined)
    assert.equal(typeof simulation.configuration.parameters[id], 'number')
  }
  assert.deepEqual(template.parameterDefinitions.find(({ id }) => id === 'h').expands, { editable: true, editor: 'durationMillis', defaultValue: 90 * 60_000 })
  assert.equal(template.inputDefinitions[0].unit, undefined)
  assert.equal(simulation.configuration.inputMappings.point.kind, 'property')
})

test('uses existing formulas and temporal condition, without a custom calculator or a closed-window output', () => {
  assert.ok(template.definitions.every(({ calculator, window }) => !calculator && window.emitPolicy === 'onSchedule'))
  assert.equal(template.definitions.find(({ id }) => id === 'temporalRisk').temporalCondition.recovery, 'PT2M')
  assert.equal(template.version, '6')
  assert.equal(simulation.configuration.templateVersion, template.version)
  assert.ok(template.definitions.every(rule => !rule.options?.unitFromInput && !rule.options?.differenceUnit))
  const deviation = template.outputs.find(output => output.metricId === 'deviation')
  assert.deepEqual(deviation.options.displayUnitFromInput, { input:'point', difference:true })
  assert.equal(deviation.unit, undefined)
  assert.deepEqual(template.outputs.map(({ metricId, label }) => [metricId, label]), [
    ['condition', '当前工况'], ['deviation', '超限幅度'], ['observationAge', '距上次观测'], ['risk', '持续超限状态'], ['operatingObservationFact', '工况判定读数'],
  ])
  assert.deepEqual(template.options.presentation.settings, { primaryOutput: 'condition', summaryOutputs: ['risk', 'deviation'], resultFactsOutput: 'operatingObservationFact' })
})

test('records each evaluated operating condition, sustained excursion and magnitude without publishing events', async () => {
  const { metricRecordingOutputIds, metricStorageMode } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/outputStorage.ts')
  assert.deepEqual(metricRecordingOutputIds(template.outputs), ['condition', 'deviation', 'risk'])
  assert.deepEqual(template.outputs.map(metricStorageMode), ['all', 'all', 'latest', 'all', 'latest'])
  assert.ok(template.outputs.every(({ publish }) => publish === false))
  assert.ok(template.definitions.every(({ window }) => window.emitInterval === 'PT1M'))
})

test('uses the platform card contract for state colors and localized hover explanations', async () => {
  const { metricRuleStateLabels } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/valueSemantics.ts')
  const { stateAppearance, stateLabel } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/stateIntervals.ts')
  const { metricCardReading } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/resultSummary.ts')
  for (const [key, colors] of Object.entries({
    condition: ['#52c41a', '#fa8c16', '#ff4d4f', '#8c8c8c', '#8c8c8c', '#faad14', '#faad14'],
    risk: ['#1677ff', '#ff4d4f', '#8c8c8c'],
  })) {
    const labels = metricRuleStateLabels(template, key)
    assert.deepEqual(labels.map(({ value }) => value), colors.map((_, value) => value))
    assert.deepEqual(labels.map(({ value }) => stateAppearance(value, labels).explicitColor), colors)
  }
  const conditionLabels = metricRuleStateLabels(template, 'condition')
  assert.equal(stateLabel(1, conditionLabels, 'zh-CN'), '超出正常范围')
  assert.equal(stateLabel(3, conditionLabels, 'zh-CN'), '无可用观测')
  assert.equal(stateLabel(5, conditionLabels, 'zh-CN'), '工况上下限配置数值有误')
  assert.equal(stateLabel(6, conditionLabels, 'zh-CN'), '需配置工况上下限')
  const riskLabels = metricRuleStateLabels(template, 'risk')
  assert.deepEqual([0, 1, 2].map(value => stateLabel(value, riskLabels, 'zh-CN')), ['无持续超限', '持续超限', '无法判定'])
  const condition = template.outputs.find(({ metricId }) => metricId === 'condition')
  assert.match(condition.displayHint.zh, /每组上限不得小于下限，且正常范围须在极限范围内/)
  for (const output of template.outputs) {
    for (const [locale, key] of [['zh-CN', 'zh'], ['en-US', 'en'], ['ja-JP', 'ja']]) {
      const { hint } = metricCardReading(output, undefined, undefined, template, undefined, locale)
      assert.ok(hint)
      assert.equal(hint, output.displayHint[key])
    }
  }
  const risk = template.outputs.find(({ metricId }) => metricId === 'risk')
  assert.match(metricCardReading(risk, undefined, undefined, template, undefined, 'zh-CN').hint, /缺测或过期显示「无法判定」，不视为恢复/)
})
