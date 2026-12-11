import assert from 'node:assert/strict'
import test from 'node:test'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { levelThresholdStarter } = await loadMetricTestModule('../views/metric/Template/levelThresholdStarter.ts')
const { supportsSnapshotSource } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/sourcePolicy.ts')
const { ruleDependencies } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/designer.ts')
const template = levelThresholdStarter.template

test('forecast current snapshots have scheduled direct consumers and a closed dependency graph', () => {
  const input = template.inputDefinitions.find(input => input.id === 'forecastRainfall')
  assert.ok(supportsSnapshotSource(template, input))
  const consumers = template.definitions.filter(rule => ruleDependencies(rule).includes(input.id))
  assert.deepEqual(consumers.map(rule => rule.id), ['forecastRainfallValue', 'forecastRisk'])
  for (const rule of consumers) {
    assert.equal(rule.type, 'composite', 'scheduled expressions must declare the composite rule contract')
    assert.deepEqual(rule.window, { mode: 'none', timeMode: 'processing', emitPolicy: 'onSchedule', emitInterval: 'PT1M' })
  }
  const available = new Set([...template.inputDefinitions, ...template.definitions].map(item => item.id))
  for (const rule of template.definitions) {
    for (const dependency of ruleDependencies(rule)) assert.ok(available.has(dependency), `${rule.id}: ${dependency}`)
  }
})

test('level threshold starter uses generic level trend and explicit presentation', () => {
  assert.equal(levelThresholdStarter.id, 'level-threshold-watch')
  assert.equal(template.version, '3')
  assert.deepEqual(template.inputDefinitions.map(input => [input.id, input.presence, input.unit, input.maxAge, input.source, input.maxGap]), [
    ['level', 'required', 'm', 'PT6M', { lookback: 'PT15M', maxPoints: 64 }, undefined],
    ['forecastRainfall', 'optional', 'mm', undefined, undefined, undefined],
  ])
  assert.deepEqual(template.options.presentation.settings, {
    primaryOutput: 'actualState', summaryOutputs: ['margin', 'forecastRisk'],
  })
  const trend = template.definitions.find(rule => rule.id === 'trend')
  assert.equal(trend.calculator.provider, 'signal')
  assert.equal(trend.calculator.parameters.operation, 'linearTrend')
  assert.equal(trend.calculator.parameters.maxGap, 'PT6M')
  assert.deepEqual(template.definitions.find(rule => rule.id === 'actualState').resultType.elements.map(item => item.value), [0, 1])
  assert.equal(template.definitions.find(rule => rule.id === 'forecastRisk').resultType.elements[0].text, '未满足雨前关注条件')
  assert.deepEqual(template.definitions.find(rule => rule.id === 'actualState').dependsOn, ['level'])
  assert.equal(template.definitions.find(rule => rule.id === 'referenceMinutes').dependsOn.includes('forecastRainfall'), false)
  assert.deepEqual(template.definitions.find(rule => rule.id === 'forecastRisk').dependsOn, ['margin', 'forecastRainfall'])
  assert.equal(template.definitions.find(rule => rule.id === 'forecastRisk').dependsOn.includes('riseRate'), false)
  assert.equal(template.definitions.some(rule => rule.id === 'rainAndRising'), false)
  assert.equal(template.outputs.find(output => output.metricId === 'approaching').persist, false)
  assert.equal(template.outputs.find(output => output.metricId === 'actualState').history.mode, 'onChange')
  assert.equal(template.outputs.filter(output => output.persist).length, 1)
})

test('forecast input declares an area data item without binding a region or relation',()=>{
  const source=template.inputDefinitions.find(input=>input.id==='forecastRainfall').defaultSource
  assert.equal(source.objectType,'area')
  assert.deepEqual(source.source,{provider:'objects',sourceType:'query',configuration:{
    providerId:'weather',commandId:'forecastAt',cutoffParameter:'cutoff',valuePath:'$',parameters:{afterHours:1},
  }})
  assert.deepEqual(source.valuePath,['precipitation1hMm'])
  assert.equal(source.source.subject,undefined)
  assert.equal(source.source.configuration.object,undefined)
  assert.equal(source.source.configuration.thingId,undefined)
})

test('level threshold starter carries calibrated, ordered six-point simulation and three locales', () => {
  const level = levelThresholdStarter.simulation.samples.filter(sample => sample.metricId === 'level')
  const rainfall = levelThresholdStarter.simulation.samples.filter(sample => sample.metricId === 'forecastRainfall')
  assert.deepEqual(level.map(sample => sample.value), [1.85, 1.85, 1.85, 1.85, 1.85, 1.85])
  assert.deepEqual(rainfall.map(sample => sample.value), [12, 12, 12, 12, 12, 12])
  const firstTime = levelThresholdStarter.simulation.samples[0].eventTime
  assert.deepEqual(levelThresholdStarter.simulation.samples.map(sample => (sample.eventTime - firstTime) / 1000), [0, 0, 60, 60, 120, 120, 180, 180, 240, 240, 300, 300])
  assert.deepEqual(template.parameters, {})
  assert.deepEqual(template.parameterDefinitions.map(item => item.expands.defaultValue), [2, 15, 60, 0.2, 10])
  assert.equal(template.options.i18nMessages.name.ja, '液位余裕と降雨への注意')
  assert.equal(template.options.i18nMessages.description.ja, '液位の超過、余裕、変化傾向を確認し、所属地域の時間別降水予報と組み合わせて余裕不足に早めに注意します。')
})
