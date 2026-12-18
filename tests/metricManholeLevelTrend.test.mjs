import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import test from 'node:test'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { metricVisibleOutputs } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/resultSummary.ts')
const { manholeLevelTrend: { template, simulation } } = await loadMetricTestModule('../views/metric/Template/manholeLevelTrend.ts')
if (process.env.MANHOLE_LEVEL_EXAMPLE) {
  await writeFile(process.env.MANHOLE_LEVEL_EXAMPLE, JSON.stringify({ ...simulation, template, includeIntermediate: true }))
}

test('uses a bound depth in metres and requires site-specific rim height', () => {
  assert.deepEqual(template.options.inputHints.level.sources, ['property'])
  assert.deepEqual(template.inputDefinitions.map(({ id, unit, source }) => [id, unit, source]), [
    ['level', 'm', { lookback: 'PT15M', maxPoints: 512 }],
  ])
  const rim = template.parameterDefinitions.find(({ id }) => id === 'rimHeight')
  assert.equal(rim.valueType.unit, 'm')
  assert.equal(rim.expands.defaultValue, undefined)
  assert.equal(template.parameters.rimHeight, undefined)
  assert.equal(simulation.configuration.parameters.rimHeight, 2.4)
  assert.ok(simulation.samples.every(({ unit }) => unit === 'm'))
})

test('uses the existing time-based trend calculator and exposes risk without publishing a notification event', () => {
  const { calculator } = template.definitions.find(({ id }) => id === 'trend')
  assert.equal(calculator.provider, 'signal')
  assert.deepEqual(calculator.parameters, { operation: 'linearTrend', maxGap: 'PT3M', maxPoints: 512 })
  assert.ok(template.definitions.every(({ window }) => window.emitPolicy === 'onSchedule' && window.emitInterval === 'PT1M'))
  assert.deepEqual(template.options.presentation.settings, { primaryOutput: 'risk', summaryOutputs: ['margin', 'riseRate'], resultFactsOutput: 'observationExpiresAt' })
  const risk = template.outputs.find(({ metricId }) => metricId === 'risk')
  assert.equal(risk.options.cardTrendOutput, 'margin')
  assert.equal(risk.options.cardReading.countdown.output, 'estimatedCrossingAt')
  assert.equal(risk.options.cardReading.showEstimated, true)
  assert.deepEqual(template.outputs.filter(output => output.persist).map(output => output.metricId), ['margin'])
  assert.deepEqual(metricVisibleOutputs(template).map(({ metricId, valueType }) => [metricId, valueType]), [
    ['risk', 'enum'], ['margin', 'double'], ['remainingMinutes', 'double'], ['riseRate', 'double'], ['estimatedCrossingAt', 'date'],
  ])
  assert.ok(metricVisibleOutputs(template).every(({ publish, displayHint }) => !publish && displayHint.zh && displayHint.en && displayHint.ja))
  assert.ok(template.definitions.find(({ id }) => id === 'risk').resultType.elements.every(({ icon }) => icon.startsWith('color:')))
})

test('the instance can shorten its history lookup without changing the continuity thresholds', () => {
  const key = template.inputDefinitions[0].lookbackParameter
  assert.equal(key, 'trendLookback')
  const parameter = template.parameterDefinitions.find(({ id }) => id === key)
  assert.deepEqual(parameter.valueType, { type: 'long', min: 180_000, max: 900_000 })
  assert.deepEqual(parameter.expands, { editable: true, editor: 'durationMillis', defaultValue: 900_000 })
  assert.equal(simulation.configuration.templateVersion, template.version)
})

test('uses a hidden, latest-only observation deadline and localizes every business parameter explanation', () => {
  const id = template.options.presentation.settings.resultFactsOutput
  const expiry = template.outputs.find(({ metricId }) => metricId === id)
  assert.equal(expiry.valueType, 'date')
  assert.equal(expiry.persist, false)
  assert.equal(expiry.publish, false)
  assert.deepEqual(template.definitions.find(rule => rule.id === id).inputs.map(input => input.id), ['level'])
  const { countdown } = template.outputs.find(({ metricId }) => metricId === 'risk').options.cardReading
  assert.equal(countdown.validUntilFromFacts, true)
  assert.equal(countdown.defaultValidity, undefined)
  assert.equal(template.parameterDefinitions.length, 5)
  for (const { id, description } of template.parameterDefinitions) {
    const messages = template.options.i18nMessages[`parameter.${id}.description`]
    assert.ok(messages.zh && messages.en && messages.ja)
    assert.equal(description, messages.zh)
  }
})
