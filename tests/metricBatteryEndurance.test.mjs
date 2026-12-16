import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { batteryEndurance } = await loadMetricTestModule('../views/metric/Template/batteryEndurance.ts')
const { template, simulation } = batteryEndurance

test('uses the same supported icon in the example catalog and in the created template', () => {
  const icons = createRequire(import.meta.url)('@ant-design/icons-vue')
  assert.equal(batteryEndurance.icon, template.options.icon)
  assert.equal(typeof icons[batteryEndurance.icon], 'function')
})

test('uses a battery reading and platform-observed activity samples, without claiming device-side send or retry counts', () => {
  assert.equal(template.id, 'iot-battery-endurance')
  assert.deepEqual(template.inputDefinitions.map(({ id, lookbackParameter }) => [id, lookbackParameter]), [
    ['battery', undefined], ['activity', 'p'], ['temperature', undefined],
  ])
  assert.equal(template.definitions.find(({ id }) => id === 'historyCount').calculator.provider, 'historySampleCount')
  assert.deepEqual(template.definitions.find(({ id }) => id === 'remainingDays').inputs.map(({ metricId }) => metricId), ['estimateAvailable', 'usableBatteryFraction', 'historyCount', 'temperatureFactor'])
  assert.deepEqual(template.definitions.find(({ id }) => id === 'estimateAvailable').inputs.map(({ metricId }) => metricId), ['modelParametersValid', 'batteryEvidenceReady', 'activityEvidenceReady', 'temperatureEvidenceReady'])
  assert.match(template.options.notes, /不等于设备真实发送次数、失败重传次数或实际耗电量/)
  assert.equal(template.inputDefinitions.find(({ id }) => id === 'activity').source.maxPoints, 4096)
})

test('uses the endurance state as the primary output and retains only the estimate and state as history', () => {
  assert.deepEqual(template.options.presentation.settings, { primaryOutput: 'enduranceState', summaryOutputs: ['activityCount'] })
  assert.deepEqual(template.outputs.map(({ metricId, persist }) => [metricId, persist]), [
    ['enduranceState', true], ['remainingDays', true], ['activityCount', false], ['batteryObservationAge', false], ['temperatureAdjustment', false],
  ])
  const state = template.definitions.find(({ id }) => id === 'enduranceState').resultType.elements
  assert.deepEqual(state.map(({ value, text }) => [value, text]), [
    [0, '续航充足'], [1, '进入换电窗口'], [2, '需尽快换电'], [3, '已到安全余量'], [4, '无法估算'],
  ])
})

test('shows the estimate alongside its matching status without borrowing older results', async () => {
  const { metricCardReading } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/resultSummary.ts')
  const output = template.outputs.find(({ metricId }) => metricId === 'enduranceState')
  assert.equal(output.options.cardTrendInput, 'battery')
  const current = { evaluationTime: 120_000, inputTimeEnd: 0, dataVersion: 'current', status: 'success', quality: { valid: true } }
  const detail = (days, change = {}) => metricCardReading(output, { ...current, value: 0 }, undefined, template,
    { remainingDays: { ...current, value: days, ...change } }, 'zh-CN').detail
  assert.equal(detail(12.25), '预计剩余续航 12.3 天')
  assert.equal(detail(0), '预计剩余续航 0.0 天')
  assert.equal(detail(null), undefined)
  assert.equal(detail(12.25, { evaluationTime: 60_000 }), undefined)
  assert.equal(detail(12.25, { dataVersion: 'old' }), undefined)
  assert.equal(detail(12.25, { quality: { valid: true, stale: true } }), undefined)
  assert.equal(detail(12.25, { quality: { valid: true, estimated: true } }), undefined)
})

test('keeps the activity adjustment fractional even with an integer period and sample count', () => {
  const { expressionTree } = template.definitions.find(({ id }) => id === 'remainingDays')
  const adjustment = expressionTree.root.whenTrue.left.right
  assert.equal(adjustment.operator, 'divide')
  assert.deepEqual(adjustment.right.right, { type: 'literal', valueType: 'double', value: '86400000' })
  assert.equal(simulation.configuration.templateVersion, template.version)
})

test('splits internal estimate evidence and keeps every structured expression within the backend budget', () => {
  const internal = ['modelParametersValid', 'batteryEvidenceReady', 'activityEvidenceReady', 'temperatureEvidenceReady', 'estimateAvailable', 'usableBatteryFraction', 'temperatureFactor']
  assert.deepEqual(internal.map(id => template.definitions.find(definition => definition.id === id)?.resultType.type), [
    'boolean', 'boolean', 'boolean', 'boolean', 'boolean', 'double', 'double',
  ])
  assert.equal(template.outputs.some(output => internal.includes(output.metricId)), false)

  const measureTree = (value, depth = 0) => {
    if (!value || typeof value !== 'object') return { nodes: 0, depth: -1 }
    const isNode = typeof value.type === 'string'
    let nodes = isNode ? 1 : 0
    let maximumDepth = isNode ? depth : -1
    for (const child of Object.values(value)) {
      for (const item of Array.isArray(child) ? child : [child]) {
        const measured = measureTree(item, depth + Number(isNode))
        nodes += measured.nodes
        maximumDepth = Math.max(maximumDepth, measured.depth)
      }
    }
    return { nodes, depth: maximumDepth }
  }

  for (const definition of template.definitions) {
    for (const tree of [definition.expressionTree, definition.applicabilityTree, definition.temporalCondition?.enterTree, definition.temporalCondition?.exitTree]) {
      if (!tree) continue
      const { nodes, depth } = measureTree(tree)
      assert.ok(nodes <= 128, `${definition.id} exceeds the structured-expression node budget`)
      assert.ok(depth <= 24, `${definition.id} exceeds the structured-expression depth budget`)
    }
  }
})

test('requires explicit, fresh temperature evidence only when temperature correction is enabled', () => {
  const byId = Object.fromEntries(template.parameterDefinitions.map(item => [item.id, item]))
  assert.equal(byId.t.expands.defaultValue, false)
  assert.deepEqual(['tl', 'tu'].map(id => byId[id].expands.unitFromInput), ['temperature', 'temperature'])
  assert.equal(byId.tf.valueType.min, 1)
  assert.equal(simulation.configuration.inputMappings.temperature.thingId, 'example-weather-station')
  assert.equal(simulation.configuration.parameters.t, true)
  assert.match(template.outputs.find(({ metricId }) => metricId === 'temperatureAdjustment').displayHint.zh, /其他有权限设备/)
})
