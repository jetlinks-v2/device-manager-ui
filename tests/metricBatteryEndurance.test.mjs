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

test('ambient temperature keeps optional runtime semantics without an optional suffix and accepts property sources', () => {
  const input = template.inputDefinitions.find(({ id }) => id === 'temperature')
  assert.equal(input.name, '环境温度')
  assert.equal(input.presence, 'optional')
  assert.deepEqual(template.options.i18nMessages['input.temperature.name'], { zh: '环境温度', en: 'Ambient temperature', ja: '周囲温度' })
  assert.deepEqual(template.options.inputHints.temperature.sources, ['property'])
  assert.match(template.options.notes, /地区气温可作为环境参考/)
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

test('keeps state, estimated days and activity count in history, with diagnostics latest-only', () => {
  assert.deepEqual(template.options.presentation.settings, { primaryOutput: 'enduranceState', summaryOutputs: ['activityCount'], resultFactsOutput: 'enduranceResultFacts' })
  assert.deepEqual(template.outputs.map(({ metricId, persist }) => [metricId, persist]), [
    ['enduranceState', true], ['remainingDays', true], ['activityCount', true], ['batteryObservationAge', false], ['temperatureAdjustment', false], ['enduranceResultFacts', false],
  ])
  assert.equal(template.version, '5')
  assert.ok(template.outputs.every(output => output.publish === false))
  const state = template.definitions.find(({ id }) => id === 'enduranceState').resultType.elements
  assert.deepEqual(state.map(({ value, text }) => [value, text]), [
    [0, '续航充足'], [1, '进入换电窗口'], [2, '需尽快换电'], [3, '已到安全余量'], [4, '无法估算'],
  ])
  const stateNotes = template.outputs.find(({ metricId }) => metricId === 'enduranceState').options.cardReading.stateNotes
  assert.equal(Array.isArray(stateNotes[4]), true)
  assert.match(template.outputs.find(({ metricId }) => metricId === 'enduranceState').options.cardReading.note.zh, /由本轮有效数据计算/)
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

test('reads the bound battery property history in both value-column and property-ID formats', async () => {
  const calls = []
  const bounds = [10_000, 20_000]
  const mapping = simulation.configuration.inputMappings.battery
  const property = mapping.id
  const { readCardPropertyHistory } = await loadMetricTestModule('../views/device/metrics/readCardPropertyHistory.ts', {
    '@jetlinks-web/core': `export const request = { post: (...args) => globalThis.__batteryCardHistory(...args) }`,
  })
  globalThis.__batteryCardHistory = async (...args) => {
    calls.push(args)
    return { status: 200, result: { data: [
      { timestamp: 19_000, [property]: '67.5' },
      { timestamp: 18_000, value: { value: 65 } },
      { timestamp: 17_000, numberValue: 0 },
      { timestamp: 16_000, value: '', numberValue: 60 },
      { timestamp: 15_000, [property]: null },
      { timestamp: 9_000, [property]: 89 },
    ] } }
  }
  try {
    const { values } = await readCardPropertyHistory(mapping, 'battery-device', bounds)
    assert.equal(calls[0][0], `/device/instance/battery-device/property/${property}/_query`)
    assert.deepEqual(calls[0][1].terms, [{ column:'timestamp', termType:'btw', value:bounds }])
    assert.equal(calls[0][1].paging, true)
    assert.deepEqual(values.map(({ eventTime, value }) => [eventTime, value]), [
      [19_000, 67.5], [18_000, 65], [17_000, 0], [16_000, 60], [15_000, null],
    ])
    globalThis.__batteryCardHistory = async () => ({ status: 403 })
    await assert.rejects(readCardPropertyHistory(mapping, 'battery-device', bounds), /history unavailable/)
  } finally { delete globalThis.__batteryCardHistory }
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
  assert.equal(byId.th.expands.defaultValue, 90 * 60_000)
  assert.deepEqual(['tl', 'tu'].map(id => byId[id].expands.unitFromInput), ['temperature', 'temperature'])
  assert.equal(byId.tf.valueType.min, 1)
  assert.equal(simulation.configuration.inputMappings.temperature.thingId, 'example-weather-station')
  assert.equal(simulation.configuration.parameters.t, true)
  const temperatureStates = template.definitions.find(({ id }) => id === 'temperatureAdjustment').resultType.elements
  assert.deepEqual(temperatureStates.map(({ value, text }) => [value, text]), [
    [0, '未启用'], [1, '处于参考范围'], [2, '超出参考范围'], [3, '温度依据不足'], [4, '温度修正配置无效'],
  ])
  const firstActivity = simulation.samples.find(({ metricId }) => metricId === 'telemetry').eventTime
  const lastTemperature = simulation.samples.filter(({ metricId }) => metricId === 'ambientTemperature').at(-1).eventTime
  const validity = simulation.configuration.parameters.th
  assert.ok(firstActivity >= lastTemperature && firstActivity - lastTemperature < validity)
  assert.ok(simulation.endAt - lastTemperature >= validity)
  assert.equal(template.parameterDefinitions.length, 12)
  for (const parameter of template.parameterDefinitions) {
    const description = template.options.i18nMessages[`parameter.${parameter.id}.description`]
    assert.equal(description.zh, parameter.description)
    assert.ok(description.en && description.ja)
  }
  assert.match(byId.p.description, /4096 条/)

})


test('a fresh charge at or below the reserve takes priority without inventing days', () => {
  const rule = key => template.definitions.find(({ id }) => id === key).expressionTree.root
  const evaluate = (node, context) => {
    const child = x => evaluate(x, context)
    if (node.type === 'literal') return node.valueType === 'int' ? Number(node.value) : node.value
    if (node.type === 'reference') return node.path.reduce((value, key) => value?.[key] ?? null, context[node.id] ?? null)
    if (node.type === 'conditional') return child(node.condition) ? child(node.whenTrue) : child(node.whenFalse)
    if (node.type === 'logical') return node.operator === 'and' ? node.operands.every(child) : node.operands.some(child)
    const a = child(node.left), b = child(node.right)
    return { eq: () => a === b, ne: () => a !== b, ge: () => a >= b, le: () => a <= b, lt: () => a < b, gt: () => a > b,
      subtract: () => a - b }[node.operator]()
  }
  const now = simulation.configuration.enabledAt
  const status = (battery, { days = null, age = 0, reserve = 10, sameRound = true } = {}) => evaluate(rule('enduranceState'), {
    battery, remainingDays: days, sample: { processTime: now }, params: { r: reserve, h: 60_000, u: 3, a: 14 },
    metricValues: { battery: { inputTimeEnd: now - age }, remainingDays: { evaluationTime: sameRound ? now : now - 1 } },
  })
  assert.equal(status(9), 3)
  assert.equal(status(10), 3)
  assert.equal(status(9, { age: 60_000 }), 4)
  assert.equal(status(-1), 4)
  assert.equal(status(9, { reserve: 100 }), 4)
  assert.equal(status(9, { reserve: null }), 4)
  assert.equal(status(11, { days: 2.4, sameRound: false }), 4)
  assert.equal(status(11, { days: 3 }), 2)
  assert.equal(status(11, { days: 14 }), 1)
  assert.equal(status(11, { days: 14.01 }), 0)
})

test('hints explain the current state, distinguish missing evidence from zero samples, and never reuse an old correction', async () => {
  const { metricCardReading, metricVisibleOutputs } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/resultSummary.ts')
  const { metricMessages } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/messages.ts')
  const current = { evaluationTime: 120_000, dataVersion: 'current', status: 'success', quality: { valid: true } }
  const output = id => template.outputs.find(({ metricId }) => metricId === id)
  const translate = (key, args = {}) => (metricMessages.zh[key] || key).replace(/\{(\w+)\}/g, (_, field) => args[field])
  const read = (id, value, evidence, days = null, version = 'current') =>
    metricCardReading(output(id), { ...current, value }, { ...current, value: evidence, dataVersion: version }, template,
      { remainingDays: { ...current, value: days } }, 'zh-CN', translate)
  assert.ok(!metricVisibleOutputs(template).includes(output('enduranceResultFacts')))
  assert.match(read('enduranceState', 3, { battery: 9, reserve: 10 }).hint, /9%.*安全余量 10%/)
  assert.equal(read('enduranceState', 3, { battery: 9, reserve: 10 }).detail, undefined)
  assert.equal(read('enduranceState', 3, {}, 0).detail, '预计剩余续航 0.0 天')
  assert.match(read('enduranceState', 2, { urgent: 3 }, 2.4).hint, /2\.4 天.*提前 3 天/)
  assert.match(read('enduranceState', 4, { issue: 4 }).hint, /电量读数已过期/)
  assert.match(read('enduranceState', 4, { issue: 5 }).hint, /未取得活动量历史样本数/)
  assert.match(read('enduranceState', 4, { issue: 6 }).hint, /样本数为 0/)
  assert.doesNotMatch(read('enduranceState', 4, { issue: 6 }, null, 'old').hint, /样本数为 0/)
  const temperature = { temperature: 35, temperatureUnit: '°C', lower: 5, upper: 30 }
  assert.match(read('temperatureAdjustment', 2, temperature).hint, /35 °C.*5 °C 至 30 °C/)
  assert.doesNotMatch(read('temperatureAdjustment', 2, temperature).hint, /已按/)
  assert.match(read('temperatureAdjustment', 2, { ...temperature, appliedFactor: 1.2 }).hint, /已按 1\.2 倍耗电修正/)
  assert.doesNotMatch(read('temperatureAdjustment', 2, { ...temperature, appliedFactor: 1.2 }, null, 'old').hint, /35|已按/)
  assert.match(read('temperatureAdjustment', 3, { temperatureAge: 3600 }).hint, /1小时.*已过期/)
  assert.equal(read('remainingDays', 2.4, {}).hint, '预计到达安全电量余量的时间。')
  assert.equal(read('activityCount', 1, {}).hint, '统计周期内指定属性的历史样本数。')
  assert.equal(read('batteryObservationAge', 10, {}).hint, '距最近一次电量上报的时间。')
})
