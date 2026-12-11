import assert from 'node:assert/strict'
import test from 'node:test'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { iotMetricStarters } = await loadMetricTestModule('../views/metric/Template/starters.ts')
const { communicationStateStarter } = await loadMetricTestModule('../views/metric/Template/communicationStateStarter.ts')
const { captureTemplateExample } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/templateAuthoring.ts')
const source = iotMetricStarters.find(item => item.id === 'communication-observation')
const before = structuredClone(source)
const starter = communicationStateStarter(source)
const { template } = starter
const rule = id => template.definitions.find(item => item.id === id)
const original = id => source.template.definitions.find(item => item.id === id)
const visit = (value, check) => {
  if (!value || typeof value !== 'object') return
  check(value)
  Object.values(value).forEach(item => visit(item, check))
}

test('device connectivity uses one source and four closed rules without changing the diagnostic starter', () => {
  assert.deepEqual(source, before)
  assert.equal(starter.id, 'communication-state')
  assert.equal(starter.name, '设备在线情况')
  assert.equal(template.id, 'iot-communication-state')
  assert.equal(template.version, '2')
  assert.deepEqual(template.inputDefinitions.map(item => item.id), ['connectionState'])
  assert.deepEqual(template.inputDefinitions[0].semantics, source.template.inputDefinitions[0].semantics)
  assert.deepEqual(template.inputDefinitions[0].valueType, source.template.inputDefinitions[0].valueType)
  assert.deepEqual(template.inputDefinitions[0].source, { ...source.template.inputDefinitions[0].source, lookback:'PT24H' })
  assert.equal(template.inputDefinitions[0].source.maxPoints,512)
  assert.equal(template.inputDefinitions[0].historyReconciliation,'PT5M')
  assert.deepEqual(template.parameterDefinitions,[])
  assert.deepEqual(template.parameters,{})
  assert.deepEqual(template.definitions.map(item => item.id),['currentConnection','connectionStatistics','observedOnlineRatio','windowDisconnectCount'])
  const available = new Set(['connectionState', ...template.definitions.map(item => item.id)])
  for (const definition of template.definitions) {
    for (const dependency of definition.dependsOn || []) assert.ok(available.has(dependency), dependency)
    for (const input of definition.inputs || []) assert.ok(available.has(input.metricId), input.metricId)
    const aliases = new Set((definition.inputs || []).map(item => item.id))
    visit(definition.expressionTree, node => {
      if (node.type === 'reference') assert.ok(aliases.has(node.id), node.id)
    })
  }
  assert.deepEqual(rule('currentConnection').stateTracking,original('currentConnection').stateTracking)
  assert.deepEqual(template.definitions.filter(item => item.window?.emitPolicy === 'onSchedule').map(item => item.id),['currentConnection','connectionStatistics'])
  for (const id of ['currentConnection','connectionStatistics']) assert.equal(rule(id).window.emitInterval,'PT1M')
  assert.ok(!rule('observedOnlineRatio').window && !rule('windowDisconnectCount').window)
  const another = communicationStateStarter(source)
  another.template.inputDefinitions[0].name = 'Changed copy'
  assert.deepEqual(source,before)
})

test('24-hour statistics reuse true disconnect counts and preserve the ratio null boundary', () => {
  const statistics = rule('connectionStatistics')
  assert.equal(statistics.calculator.provider,'state')
  assert.deepEqual(statistics.calculator.parameters,{ ...original('connectionStatistics').calculator.parameters,duration:'PT24H' })
  assert.equal(statistics.calculator.parameters.maxHold,'PT2M')
  assert.equal(statistics.calculator.parameters.duration,template.inputDefinitions[0].source.lookback)
  for (const id of ['currentConnection','observedOnlineRatio','windowDisconnectCount']) {
    assert.deepEqual(rule(id).expressionTree,original(id).expressionTree)
  }
  const count = rule('windowDisconnectCount').expressionTree.root
  assert.equal(count.whenTrue.value,null)
  assert.deepEqual(count.whenFalse.path,['inactiveCount'])
  const ratio = rule('observedOnlineRatio').expressionTree.root
  assert.equal(ratio.whenTrue.valueType,'null')
  assert.equal(ratio.whenTrue.value,null)
  assert.equal(ratio.condition.operands[1].operator,'le')
  assert.equal(ratio.condition.operands[1].right.value,'0')
  assert.equal(ratio.whenFalse.operator,'divide')
  assert.deepEqual(ratio.whenFalse.left.right.path,['activeDuration'])
  assert.deepEqual(ratio.whenFalse.right.left.path,['activeDuration'])
  assert.deepEqual(ratio.whenFalse.right.right.path,['inactiveDuration'])
})

test('state tracking and one facts companion provide display and portable source evidence', () => {
  assert.deepEqual(template.outputs.map(item => item.metricId),['observedOnlineRatio','windowDisconnectCount','currentConnection','connectionStatistics'])
  const current = template.outputs.find(item => item.metricId === 'currentConnection')
  assert.equal(current.persist,true)
  assert.deepEqual(current.history,{ mode:'onChange',deadband:0,intervalMillis:0,maxIntervalMillis:0 })
  for (const id of ['observedOnlineRatio','windowDisconnectCount']) {
    const output = template.outputs.find(item => item.metricId === id)
    assert.equal(output.persist,false)
    assert.equal(output.publish,true)
    assert.deepEqual(output.options.resultSummary,{ kind:'coverage',unknown:'unknownDuration' })
  }
  assert.ok(template.outputs.every(item => item.options.explain === false))
  assert.equal(template.options.presentation.settings.resultFactsOutput,'connectionStatistics')
  const facts = template.outputs.find(item => item.metricId === template.options.presentation.settings.resultFactsOutput)
  assert.equal(facts.valueType,'object')
  assert.equal(facts.persist,false)
  assert.equal(facts.publish,false)
  assert.equal(template.definitions.filter(item => item.calculator?.outputType?.type === 'object').length,1)
  assert.deepEqual(template.options.presentation.settings.summaryOutputs,['observedOnlineRatio','windowDisconnectCount'])
  assert.equal(template.options.presentation.settings.primaryOutput,'currentConnection')
  const messages = template.options.i18nMessages
  for (const language of ['zh','en','ja']) {
    for (const key of ['name','description','notes','input.connectionState.name',...template.definitions.map(item => `rule.${item.id}.name`),...template.outputs.map(item => `output.${item.metricId}.label`),...rule('connectionStatistics').calculator.outputType.properties.map(item => `rule.connectionStatistics.output.field.${item.id}.name`)]) {
      assert.ok(messages[key][language],`${key} ${language}`)
      if (key !== 'notes') assert.doesNotMatch(messages[key][language],/运行|停机|Running|Stopped/)
    }
    assert.match(messages.notes[language],/SLA/)
    assert.match(messages['rule.connectionStatistics.name'][language],/24/)
  }
  const simulation = starter.simulation
  assert.equal(simulation.configuration.templateId,template.id)
  assert.equal(simulation.configuration.templateVersion,'2')
  assert.deepEqual(Object.keys(simulation.configuration.inputMappings),['connectionState'])
  assert.ok(simulation.samples.length > 0)
  assert.ok(simulation.samples.every(sample => sample.metricId === '$online'))
  assert.deepEqual(simulation.samples,before.simulation.samples.filter(sample => sample.metricId === '$online'))
  assert.ok(simulation.samples.some(sample => sample.quality?.attributes?.stateSince != null))
  assert.ok(captureTemplateExample(template,simulation))
  assert.deepEqual(JSON.parse(JSON.stringify({ template,simulation })),{ template,simulation })
})
