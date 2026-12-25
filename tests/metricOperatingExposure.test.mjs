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
  assert.equal(template.version, '7')
  assert.equal(simulation.configuration.templateVersion, template.version)
  assert.ok(template.definitions.every(rule => !rule.options?.unitFromInput && !rule.options?.differenceUnit))
  const deviation = template.outputs.find(output => output.metricId === 'deviation')
  assert.deepEqual(deviation.options.displayUnitFromInput, { input:'point', difference:true })
  assert.equal(deviation.unit, undefined)
  assert.deepEqual(template.outputs.find(output => output.metricId === 'operatingObservationFact').options.displayUnitFromInput, { input:'point', difference:false })
  assert.deepEqual(template.outputs.map(({ metricId, label }) => [metricId, label]), [
    ['condition', '当前工况'], ['deviation', '超限幅度'], ['observationAge', '距上次观测'], ['risk', '持续超限状态'], ['operatingObservationFact', '监测值'],
    ['operatingCardObservation', '工况卡片读数'],
  ])
})

test('all-device cards expose sustained risk without needing related results on the primary reading', async () => {
  const { primaryMetricOutput, summaryMetricOutputs } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/extensions/presentationSettings.ts')
  const { metricRuleStateLabels } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/valueSemantics.ts')
  const { stateLabel } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/stateIntervals.ts')
  assert.equal(primaryMetricOutput(template).metricId, 'condition')
  const summary = summaryMetricOutputs(template)
  assert.deepEqual(summary.map(output => output.metricId), ['risk', 'deviation'])
  const labels = metricRuleStateLabels(template, summary[0].metricId)
  assert.equal(stateLabel(1, labels, 'zh-CN'), '持续超限')
  assert.equal(stateLabel(1, labels, 'en-US'), 'Sustained excursion')
  assert.equal(stateLabel(1, labels, 'ja-JP'), '連続超過')
})

test('requires the temporal verdict from the same evaluation before returning a sustained excursion status', () => {
  const risk = template.definitions.find(rule => rule.id === 'risk').expressionTree.root
  assert.deepEqual(risk.condition.operands[1], {
    type: 'logical', operator: 'and', operands: [
      { type: 'binary', operator: 'ne', left: { type: 'reference', id: 'temporalRisk', path: [] }, right: { type: 'literal', valueType: 'null', value: null } },
      { type: 'binary', operator: 'eq', left: { type: 'reference', id: 'metricValues', path: ['temporalRisk', 'evaluationTime'] }, right: { type: 'reference', id: 'sample', path: ['processTime'] } },
    ],
  })
  assert.equal(risk.whenFalse.value, '2')
})

test('records operating condition, sustained excursion, magnitude and the evaluated reading without publishing events', async () => {
  const { metricRecordingOutputIds, metricStorageMode } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/outputStorage.ts')
  assert.deepEqual(metricRecordingOutputIds(template.outputs), ['condition', 'deviation', 'risk', 'operatingObservationFact'])
  assert.deepEqual(template.outputs.map(metricStorageMode), ['all', 'all', 'latest', 'all', 'all', 'latest'])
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
  assert.equal(stateLabel(3, conditionLabels, 'zh-CN'), '无有效数据')
  assert.equal(stateLabel(4, conditionLabels, 'zh-CN'), '数据已过期')
  assert.equal(stateLabel(5, conditionLabels, 'zh-CN'), '指标参数配置错误')
  assert.equal(stateLabel(6, conditionLabels, 'zh-CN'), '请配置工况上下限')
  const riskLabels = metricRuleStateLabels(template, 'risk')
  assert.deepEqual([0, 1, 2].map(value => stateLabel(value, riskLabels, 'zh-CN')), ['无持续超限', '持续超限', '无法判定'])
  const condition = template.outputs.find(({ metricId }) => metricId === 'condition')
  assert.equal(condition.displayHint.zh, '根据最新有效监测值与正常范围、极限范围的关系判断当前工况。')
  for (const output of template.outputs) {
    for (const [locale, key] of [['zh-CN', 'zh'], ['en-US', 'en'], ['ja-JP', 'ja']]) {
      const { hint } = metricCardReading(output, undefined, undefined, template, undefined, locale)
      assert.ok(hint)
      assert.equal(hint, output.displayHint[key])
    }
  }
})

test('both card views show the original reading only for the same device, evaluation and observation', async () => {
  const { metricCardReading, metricResultFacts, metricVisibleOutputs } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/resultSummary.ts')
  const snapshot = template.definitions.find(rule => rule.id === 'operatingCardObservation')
  assert.deepEqual(snapshot.inputs.map(input => input.metricId), ['operatingObservationFact'])
  const sameRound = snapshot.expressionTree.root.condition.operands[1]
  assert.deepEqual(sameRound.left.path, ['operatingObservationFact', 'evaluationTime'])
  assert.equal(sameRound.operator, 'eq')
  assert.deepEqual(sameRound.right.path, ['processTime'])
  assert.equal(snapshot.expressionTree.root.whenTrue.id, 'operatingObservationFact')
  assert.equal(snapshot.expressionTree.root.whenFalse.value, null)
  assert.deepEqual(metricVisibleOutputs(template).map(item => item.metricId), ['condition', 'deviation', 'observationAge', 'risk', 'operatingObservationFact'])
  const condition = template.outputs.find(item => item.metricId === 'condition')
  const current = { thingId: 'A', evaluationTime: 120000, inputTimeEnd: 119000, dataVersion: 'v1', value: 2, quality: { valid: true } }
  const read = (change, related) => {
    const facts = metricResultFacts(template, { operatingCardObservation: { ...current, value: 0.0012, unit: 'bar', ...change } })
    return metricCardReading(condition, current, facts, template, related, 'zh-CN')
  }
  for (const related of [undefined, { risk: { ...current, value: 1 } }]) {
    const reading = read({}, related)
    assert.deepEqual(reading.observation, { label: '监测值', value: 0.0012, unit: 'bar' })
    assert.equal(reading.detail, undefined, 'the independent risk summary must not be duplicated')
    assert.equal(read({ value: 0 }, related).observation.value, 0)
    for (const change of [{ thingId: 'B' }, { evaluationTime: 119999 }, { inputTimeEnd: 118999 }, { dataVersion: 'v2' }, { quality: { stale: true } }, { value: null }]) {
      assert.equal(read(change, related).observation, undefined)
    }
  }
})

test('explains the condition and sustained risk independently', async () => {
  const { metricCardReading } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/resultSummary.ts')
  const definitions = template.definitions.map(rule => rule.id === 'temporalRisk'
    ? { ...rule, temporalCondition: { ...rule.temporalCondition, dwell: 'PT10M' } } : rule)
  const configured = { ...template, definitions }
  const { condition, risk } = Object.fromEntries(template.outputs.map(output => [output.metricId, output]))
  const time = 1_794_800_000_000
  const sample = (value, unit) => ({ value, unit, evaluationTime: time, status: 'success', quality: { valid: true } })
  const outputs = { condition: sample(2), risk: sample(1), operatingObservationFact: sample(46, '°C'), deviation: sample(6, '°C') }
  const t = (key, { count } = {}) => ({ minutes: '分钟', intervalMinutes: `${count} 分钟` })[key] || key
  const read = (values = outputs) => metricCardReading(condition, values.condition, undefined, configured, values, 'zh-CN', t)
  const reading = read()
  assert.equal(reading.hint, '监测值 46 °C 已超出极限范围，偏离正常范围 6 °C。')
  const riskHint = value => metricCardReading(risk, sample(value), undefined, configured, outputs, 'zh-CN', t).hint
  assert.match(riskHint(1), /已达到设定的 10 分钟/)
  assert.match(riskHint(1), /达到恢复确认时长后解除/)
  assert.equal(read({ ...outputs, risk: { ...outputs.risk, evaluationTime: time - 1 } }).detail, undefined)
  assert.equal(read({ ...outputs, operatingObservationFact: { ...outputs.operatingObservationFact, evaluationTime: time - 1 } }).hint, condition.displayHint.zh)
  assert.equal(read({ ...outputs, deviation: { ...outputs.deviation, quality: { stale: true } } }).hint, condition.displayHint.zh)
  assert.match(riskHint(2), /不视为已恢复/)
  assert.match(read({ ...outputs, condition: sample(4), observationAge: sample(900) }).hint, /已过 15 分钟/)
  assert.ok(template.parameterDefinitions.every(item => item.description))
})
