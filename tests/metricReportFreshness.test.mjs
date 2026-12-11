import assert from 'node:assert/strict'
import test from 'node:test'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { iotMetricStarters } = await loadMetricTestModule('../views/metric/Template/starters.ts')
const { metricSourceMatchesInput } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/sourceSchema.ts')
const { captureTemplateExample, exampleFacts } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/templateAuthoring.ts')
const { template, simulation } = iotMetricStarters.find(item => item.id === 'report-freshness')

test('freshness uses current observation time without a numeric value constraint or a history window', () => {
  const [point] = template.inputDefinitions
  assert.equal(template.inputDefinitions.length, 1)
  assert.equal(point.presence, 'optional')
  assert.equal(point.source, undefined)
  assert.equal(point.maxAge, undefined, 'stale observations must remain available for overdue assessment')
  assert.equal(point.historyReconciliation, undefined)
  for (const type of ['double', 'boolean', 'string', 'enum']) {
    assert.ok(metricSourceMatchesInput(point, { valueType: { type } }), type)
  }
  assert.equal(template.definitions.length, 2)
  for (const rule of template.definitions) {
    assert.equal(rule.window.mode, 'none')
    assert.equal(rule.window.emitPolicy, 'onSchedule')
    assert.equal(rule.stateTracking, undefined)
    assert.equal(rule.calculator, undefined)
  }
  assert.match(JSON.stringify(template.definitions), /"metricValues","path":\["point","inputTimeEnd"\]/)
  assert.doesNotMatch(JSON.stringify(template.definitions), /enabledAt|sampleCount|history|stateSince/)
})

test('product timing requirements are explicit and state history does not record a growing age', () => {
  const parameters = Object.fromEntries(template.parameterDefinitions.map(parameter => [parameter.id, parameter]))
  assert.equal(parameters.overdueCheckEnabled.expands.defaultValue, false)
  assert.equal(parameters.expectedIntervalSeconds.valueType.min, 1)
  assert.equal(parameters.graceSeconds.valueType.min, 0)
  assert.ok(template.parameterDefinitions.every(parameter => parameter.expands.editable))
  const [state, age] = template.outputs
  assert.equal(state.metricId, 'reportingState')
  assert.equal(state.persist, true)
  assert.equal(state.history.mode, 'onChange')
  assert.equal(state.options.explain, false)
  assert.equal(age.persist, false)
  assert.equal(template.options.presentation.settings.primaryOutput, state.metricId)
  assert.deepEqual(template.options.presentation.settings.summaryOutputs, [age.metricId])
  const labels = template.definitions[0].resultType.elements.map(element => element.text)
  assert.ok(labels.includes('暂无可用上报记录'))
  assert.ok(labels.includes('已有上报记录'))
  assert.ok(labels.includes('上报已超期'))
  assert.ok(!labels.some(label => /首次|丢包|完整率/.test(label)))
})

test('freshness examples remain editable without storing a device identity in the template', () => {
  const saved = captureTemplateExample(template, simulation)
  assert.ok(saved)
  assert.doesNotMatch(JSON.stringify(saved), /example-reporting-device/)
  const restored = exampleFacts(template, saved)
  assert.equal(restored.configuration.parameters.expectedIntervalSeconds, 120)
  assert.equal(restored.configuration.parameters.graceSeconds, 60)
  assert.equal(restored.configuration.parameters.overdueCheckEnabled, true)
  assert.equal(restored.samples.length, 3)
  assert.equal(template.version, simulation.configuration.templateVersion)
})
