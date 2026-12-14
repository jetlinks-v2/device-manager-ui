import assert from 'node:assert/strict'
import test from 'node:test'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { iotMetricStarters: starters } = await loadMetricTestModule('../views/metric/Template/starters.ts')
const { localizedTemplate, metricTemplateTextEntries } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/text.ts')
const { i18nText } = await loadMetricTestModule('../../../jetlinks-web-core/src/components/I18n/text.ts')
const { captureTemplateExample, exampleFacts } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/templateAuthoring.ts')
const { structureMetricTemplate } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/structureExpressions.ts')
const { propertyMethod, sourceItems, sourceGroups } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/source-picker/sources/catalog.ts')

test('periodic reporting shows health and two supporting counts with a configurable lookback', () => {
  const { template } = starters.find(item => item.id === 'periodic-reporting-quality')
  const period = template.parameterDefinitions.find(item => item.name === '统计周期')
  assert.equal(period.expands.defaultValue, 300_000)
  assert.equal(template.inputDefinitions[0].lookbackParameter, period.id)
  assert.deepEqual(template.options.presentation.settings, {
    primaryOutput: 'healthScore', summaryOutputs: ['actualCount', 'missingRate'],
  })
  const output = key => template.outputs.find(item => item.metricId === key)
  assert.equal(output('healthScore').label, '健康度评分')
  assert.equal(output('healthScore').valueType, 'int')
  assert.equal(output('healthScore').displayHint, undefined)
  assert.equal(output('reportingStatus').label, '上报质量')
  assert.equal(output('reportingStatus').publish, true)
  const edge = starters.find(item => item.id === 'edge-gateway-operational-health').template
  assert.deepEqual(output('healthScore').options.cardReading.levelHint,
    edge.outputs.find(item => item.metricId === 'healthScore').options.cardReading.levelHint)
})

test('default references cover IoT capabilities with the scoped health examples and without retired references',()=>{
  assert.deepEqual(starters.map(item=>item.id),['communication-observation','connection-duration','state-duration','sample-mean','counter-usage','persistent-limit','measurement-difference','scope-connectivity','edge-gateway-operational-health','collection-point-reporting-health','periodic-reporting-quality','power-energy','time-weighted-temperature','pressure-variation','response-latency','rapid-temperature-rise','level-spike-filter','temperature-hysteresis','specific-energy-deviation','actuator-response-degradation'])
  assert.deepEqual([...new Set(starters.map(item=>item.groupId))].sort(),['condition','connectivity','energy','scope','state','statistics'])
  assert.ok(!JSON.stringify(starters).includes('linkQualityScore'))
  assert.ok(!JSON.stringify(starters).includes('fireReview'))
  for (const {template,simulation} of starters) {
    assert.ok(template.definitions.length && template.outputs.length)
    const structured=structureMetricTemplate(template)
    assert.equal(structured.converted,0,'default references must already use the structured contract')
    // The latest-only gateway facts use a SpEL map; the structured AST has no object constructor.
    assert.deepEqual(structured.unsupported,template.id === 'iot-edge-gateway-operational-health' ? ['operationalResultFacts.expression'] : [])
    assert.ok(captureTemplateExample(template,simulation),'facts must remain editable and portable')
    assert.deepEqual(Object.keys(simulation.configuration.inputMappings).sort(),template.inputDefinitions.map(item=>item.id).sort())
  }
  assert.ok(starters.every(item=>item.providerId==='device-iot'))
})

test('every reference preserves bilingual declarations and enum encodings without translating raw values',()=>{
  for (const {template} of starters) {
    const english=localizedTemplate(template,'en')
    assert.notEqual(english.name,template.name)
    const entries=metricTemplateTextEntries(template)
    for(const key of Object.keys(entries)) {
      assert.ok(template.options.i18nMessages[key]?.zh,key)
      assert.ok(template.options.i18nMessages[key]?.en,key)
    }
    for(const input of template.inputDefinitions) {
      const translated=english.inputDefinitions.find(item=>item.id===input.id)
      assert.equal(translated.valueType?.type,input.valueType?.type)
      if(input.valueType?.elements)assert.deepEqual(translated.valueType.elements.map(item=>item.value),input.valueType.elements.map(item=>item.value))
    }
  }
  const communication=starters[0].template
  assert.equal(communication.inputDefinitions.find(item=>item.id==='lastCommunicationTime').valueType.type,'date')
  assert.equal(communication.parameterDefinitions.find(item=>item.id==='activityAssessmentEnabled').expands.defaultValue,false)
  const states=communication.definitions.find(item=>item.id==='communicationState').resultType
  assert.equal(states.type,'enum')
  assert.ok(states.elements.every(item=>typeof item.value==='number' && item.icon.startsWith('color:')))
  assert.deepEqual(starters.find(item=>item.id==='state-duration').template.inputDefinitions[0].valueType.elements.map(item=>item.value),[0,1])
})

test('references explain observation boundaries, parameter examples and a verifiable mean definition',()=>{
  const mean=starters.find(item=>item.id==='sample-mean').template
  assert.match(mean.options.authoring.references[0].url,/^https:\/\/www\.itl\.nist\.gov\//)
  assert.match(mean.options.i18nMessages.notes.en,/not a time-weighted mean/)
  const difference=starters.find(item=>item.id==='measurement-difference').template
  assert.equal(difference.definitions[0].maxInputSkew,'PT5S')
  assert.equal(difference.inputDefinitions[0].unit,difference.inputDefinitions[1].unit)
  const usage=starters.find(item=>item.id==='counter-usage').template
  assert.equal(usage.definitions[0].calculator.parameters.negativeDelta,'reject')
  assert.match(localizedTemplate(starters.find(item=>item.id==='persistent-limit').template,'en').options.notes,/not general safety/)
})

test('connection references explicitly version event-maintained history without upgrading saved bindings',()=>{
  for (const id of ['communication-observation','connection-duration']) {
    const {template,simulation}=starters.find(item=>item.id===id)
    assert.equal(template.version,id === 'communication-observation' ? '6' : '5')
    assert.equal(simulation.configuration.templateVersion,template.version)
    assert.equal(template.inputDefinitions.find(item=>item.id==='connectionState').historyReconciliation,'PT5M')
  }
  assert.ok(!starters.find(item=>item.id==='sample-mean').template.inputDefinitions[0].historyReconciliation)
})

test('专用通信参考声明原来源语义，通用状态和数值参考不锁定设备领域',()=>{
  const input=(id,key)=>starters.find(item=>item.id===id).template.inputDefinitions.find(item=>item.id===key)
  for(const id of ['communication-observation','connection-duration']) assert.equal(input(id,'connectionState').semantics.semanticId,'urn:jetlinks:device:platform:online')
  assert.equal(input('communication-observation','lastCommunicationTime').semantics.semanticId,'urn:jetlinks:device:platform:lastCommunicationTime')
  for(const id of ['state-duration','sample-mean','counter-usage','persistent-limit','measurement-difference']) {
    assert.ok(starters.find(item=>item.id===id).template.inputDefinitions.every(item=>!item.semantics?.semanticId))
  }
})

test('communication state declares server intervals instead of drawing calculation ticks as durations',()=>{
  const {template}=starters.find(item=>item.id==='communication-observation')
  const connection=template.definitions.find(item=>item.id==='currentConnection')
  const communication=template.definitions.find(item=>item.id==='communicationState')
  assert.equal(communication.stateTracking.maxNoData,connection.stateTracking.maxNoData)
  assert.equal(communication.stateTracking.maxNoData,'PT2M')
  assert.equal(template.outputs.find(item=>item.metricId==='communicationState').persist,true)
  assert.equal(template.outputs.find(item=>item.metricId==='windowOfflineSeconds').persist,false)
})

test('communication observation explains every business output and colors only enum states',()=>{
  const {template}=starters.find(item=>item.id==='communication-observation')
  assert.deepEqual(template.options.inputHints,{
    connectionState:{recommendedPropertyId:'$online'},
    lastCommunicationTime:{recommendedPropertyId:'$lastCommunicationTime'},
  })
  assert.equal(template.inputDefinitions.find(item=>item.id==='lastCommunicationTime').presence,'optional')
  assert.deepEqual(template.outputs.map(item=>item.metricId),[
    'communicationState','observedOnlineRatio','windowOfflineSeconds','windowDisconnectCount',
    'currentConnection','windowUnknownSeconds','communicationAgeSeconds',
  ])
  const colors={
    communicationState:[[0,'#52c41a'],[1,'#ff4d4f'],[3,'#fa8c16'],[4,'#1677ff'],[5,'#8c8c8c']],
    currentConnection:[[0,'#ff4d4f'],[1,'#52c41a']],
  }
  for (const output of template.outputs) {
    const schema=template.definitions.find(item=>item.id===output.metricId).resultType
    for (const locale of ['zh','en','ja']) assert.ok(output.displayHint[locale].trim(),`${output.metricId}: ${locale}`)
    if (Object.hasOwn(colors,output.metricId)) {
      assert.equal(output.valueType,'enum')
      assert.deepEqual(schema.elements.map(({value,icon})=>[value,icon]),colors[output.metricId].map(([value,color])=>[value,`color:${color}`]))
    } else {
      assert.ok(['double','int'].includes(output.valueType))
      assert.equal(schema?.elements,undefined)
    }
  }
})

test('connection examples use platform state facts and scope summaries do not require a device target',()=>{
  const connection=starters.find(item=>item.id==='connection-duration')
  assert.equal(connection.simulation.configuration.inputMappings.connectionState.id,'$online')
  assert.ok(connection.simulation.samples.every(item=>item.metricId==='$online' && item.quality.attributes.stateSince===item.eventTime))
  const scope=starters.find(item=>item.id==='scope-connectivity')
  assert.equal(scope.template.thingType,undefined)
  assert.equal(scope.template.version,'3')
  assert.deepEqual(scope.template.inputDefinitions.map(input=>input.id),['summary'])
  assert.deepEqual(scope.template.inputDefinitions[0].valueType.properties.map(field=>field.id),['total','online','offline','notActive','unknown'])
  assert.deepEqual(scope.template.outputs.filter(output=>output.persist).map(output=>output.metricId),['onlineRatio'])
  assert.ok(!connection.template.options.notes.includes('显示至少持续'))
  const communication=starters.find(item=>item.id==='communication-observation').template
  assert.ok(communication.outputs.every(output=>!!output.valueType),'declared read aggregation must include its scalar type')
})

test('默认参考不再依赖额外业务事实、标定曲线或原始波形；现场阈值可以按实例调整',()=>{
  for(const {template,simulation} of starters) {
    assert.ok(template.inputDefinitions.every(input=>!['expectedChange','cycle','mode','acceleration','load'].includes(input.id)))
    assert.ok(Object.values(simulation.configuration.inputMappings).every(mapping=>mapping.kind==='property'))
    assert.ok(template.definitions.every(rule=>rule.calculator?.provider!=='calibration'))
    assert.equal(simulation.configuration.templateVersion,template.version)
  }
  for(const id of ['rapid-temperature-rise','temperature-hysteresis','specific-energy-deviation']) {
    const {template}=starters.find(item=>item.id===id)
    assert.equal(template.version,'2')
    const ids=template.parameterDefinitions.map(parameter=>parameter.id)
    const conditions=JSON.stringify(template.definitions.filter(rule=>rule.temporalCondition).map(rule=>rule.temporalCondition))
    for(const parameter of ids.slice(-2))assert.ok(conditions.includes(`"${parameter}"`))
    assert.ok(template.parameterDefinitions.every(parameter=>parameter.expands.editable))
  }
})

test('the legacy official gateway example is no longer offered for new templates', () => {
  assert.ok(!starters.some(item => item.id === 'official-edge-gateway-health'))
  assert.ok(starters.some(item => item.id === 'edge-gateway-operational-health'))
  assert.ok(starters.some(item => item.id === 'collection-point-reporting-health'))
})

test('edge node health names describe the combined score', () => {
  const starter = starters.find(item => item.id === 'edge-gateway-operational-health')
  const { template } = starter
  const messages = template.options.i18nMessages
  assert.equal(starter.name, '边缘节点运行健康')
  assert.equal(starter.description, '按资源运行、资源上报和平台连接稳定性评估边缘节点健康度。')
  assert.doesNotThrow(() => localizedTemplate(template, 'ja-JP'))
  for (const [locale, title, score, details] of [
    ['zh-CN', '边缘节点运行健康', '健康度评分', '运行详情'],
    ['en-US', 'Edge node operational health', 'Health score', 'Operating status details'],
    ['ja-JP', 'エッジノードの稼働健全性', '健全性スコア', '稼働状況の詳細'],
  ]) {
    assert.equal(i18nText(template.name, messages.name, locale), title)
    for (const [id, label] of [['healthScore', score], ['operationalResultFacts', details]]) {
      const output = template.outputs.find(item => item.metricId === id)
      const definition = template.definitions.find(item => item.id === id)
      assert.equal(i18nText(output.label, messages[`output.${id}.label`], locale), label)
      assert.equal(i18nText(definition.name, messages[`rule.${id}.name`], locale), label)
    }
  }
})

test('gateway operational health only binds gateway resources and platform connectivity', () => {
  const starter = starters.find(item => item.id === 'edge-gateway-operational-health')
  const { template, simulation } = starter
  assert.equal(starter.setup, undefined)
  assert.equal(template.version, '10')
  assert.equal(template.thingType, 'device')
  assert.deepEqual(template.inputDefinitions.map(item => item.id), ['cpu','memory','capacity','busy','queue','drops','connectionState','ioWait','heap','receive','send'])
  assert.ok(template.definitions.every(rule => rule.window.emitPolicy === 'onSchedule' && rule.window.emitInterval === 'PT1M'))
  assert.deepEqual(template.options.presentation.settings, {primaryOutput:'healthScore',summaryOutputs:['connectionHealth','connectionDuration','monitoringState'],resultFactsOutput:'operationalResultFacts'})
  assert.ok(template.parameterDefinitions.every(item => item.id.length <= 3 && item.expands.editable && item.name.length > 3))
  assert.equal(simulation.configuration.enabledAt, simulation.samples[0].processTime)
  const score = template.definitions.find(item => item.id === 'rawHealthScore')
  assert.deepEqual(score.inputs.map(item => item.metricId), ['cpuAbnormalDeduction','memoryAbnormalDeduction','diskCapacityAbnormalDeduction','diskIoAbnormalDeduction','networkAbnormalDeduction','connectionDeduction'])
  assert.deepEqual(template.outputs.filter(item => item.publish).map(item => item.metricId), ['connectionHealth'])
  assert.equal(simulation.configuration.inputMappings.connectionState.id, '$online')
  assert.equal(template.definitions.filter(item => item.id.endsWith('Reporting')).length, 6, 'keep detailed monitoring as internal rules')
  assert.deepEqual(template.outputs.map(item => item.metricId), [
    'healthScore','cpuState','memoryState','diskState','networkState','monitoringState','connectionHealth','connectionDuration','healthLevel','operationalResultFacts',
  ])
  for (const key of ['cpuState','memoryState','diskState','networkState','monitoringState','connectionHealth','healthLevel']) {
    assert.equal(template.outputs.find(item => item.metricId === key).valueType, 'enum')
  }
  const facts = template.outputs.find(item => item.metricId === 'operationalResultFacts')
  assert.equal(facts.persist, false)
  assert.equal(facts.publish, false)
  assert.equal(facts.valueType, 'object')
  assert.deepEqual(template.options.inputHints, Object.fromEntries(Object.entries({
    cpu:'cpuSystemUsage', memory:'memorySystemUsage', capacity:'diskUsageRate', busy:'diskIoBusyRate',
    queue:'diskCurrentQueueLength', drops:'networkReceiveDropRate', ioWait:'cpuIoWaitUsage',
    heap:'memoryJvmHeapUsageRate', receive:'networkReceiveSpeed', send:'networkSendSpeed', connectionState:'$online',
  }).map(([key, recommendedPropertyId]) => [key, { sources:[key === 'connectionState' ? 'builtin' : 'property'], recommendedPropertyId }])))
  const items = sourceItems([propertyMethod({id:'$online',name:'平台连接状态',platform:true,history:true}), propertyMethod({id:'cpuSystemUsage',name:'系统 CPU 使用率'})])
  const recommended = key => sourceGroups(items, '', template.options.inputHints[key].sources, false, '').flatMap(group => group.items.map(item => item.key))
  assert.deepEqual(recommended('connectionState'), ['builtin:$online'])
  assert.deepEqual(recommended('cpu'), ['property:cpuSystemUsage'])
  for (const [key, property] of Object.entries({ioWait:'cpuIoWaitUsage',heap:'memoryJvmHeapUsageRate',receive:'networkReceiveSpeed',send:'networkSendSpeed'})) {
    assert.equal(template.inputDefinitions.find(item => item.id === key).presence, 'optional')
    assert.deepEqual(simulation.configuration.inputMappings[key], {kind:'property',id:property})
    assert.ok(template.definitions.filter(rule => rule.inputs?.some(item => item.metricId === key)).every(rule => rule.id === facts.metricId))
  }
  const diskDisplay = template.outputs.find(item => item.metricId === 'diskState').options.resultSummary
  assert.deepEqual(diskDisplay.readings.map(({key,states}) => [key,states]), [['capacity',[1,3]],['busy',[2,3]],['queue',[2,3]]])
  assert.equal(diskDisplay.readings[0].showThreshold, true)
  const disk = template.definitions.find(item => item.id === 'diskState')
  assert.deepEqual(disk.inputs.map(({metricId,presence,maxAge}) => [metricId,presence,maxAge]), [
    ['diskCapacityAbnormal','optional','PT3M'],['diskIoAbnormal','optional','PT3M'],
  ])
  assert.deepEqual(disk.resultType.elements.map(({value,text}) => [value,text]), [
    [0,'正常'],[1,'空间不足'],[2,'I/O 持续压力'],[3,'空间不足且 I/O 持续压力'],[4,'数据不足，无法判断'],
  ])
  assert.ok(simulation.samples.every(item => item.thingId === simulation.configuration.ownerId))
  assert.doesNotMatch(JSON.stringify(template.definitions), /"id":"inputState"/)
})

test('gateway score keeps per-dimension deduction sources, weights and timing parameters separate', () => {
  const { template, simulation } = starters.find(item => item.id === 'edge-gateway-operational-health')
  const declarations = Object.fromEntries(template.parameterDefinitions.map(item => [item.id, item]))
  const defaults = keys => keys.map(key => declarations[key].expands.defaultValue)
  assert.deepEqual(defaults(['wc','wm','wv','wi','wn','wl']), [20,20,16,16,8,20])
  assert.equal(defaults(['wc','wm','wv','wi','wn','wl']).reduce((sum, weight) => sum + weight, 0), 100)
  assert.deepEqual(defaults(['st','mt','pd']), [300,600,50])
  assert.equal(declarations.ft, undefined, 'first report and silence use the same configured periods')
  const rule = id => template.definitions.find(item => item.id === id)
  assert.deepEqual(rule('diskIoAbnormalDeduction').inputs.map(item => item.metricId), ['diskIoAbnormal','busyReporting','queueReporting'])
  assert.deepEqual(rule('connectionDeduction').inputs.map(({metricId, presence}) => [metricId, presence]), [
    ['connection','optional'], ['connectionHealth','optional'],
  ])
  const onlineRecovery = rule('connectionDeduction').expressionTree.root.whenTrue.whenFalse.condition.operands[1]
  assert.equal(onlineRecovery.operator, 'ge')
  assert.equal(Number(onlineRecovery.right.value), 180)
  assert.equal(rule('connectionStatistics').calculator.parameters.duration, 'PT1H')
  assert.deepEqual(rule('connectionHealth').resultType.elements.map(({value,text}) => [value,text]), [
    [0,'离线'], [1,'稳定在线'], [2,'在线但有波动'], [3,'无法判定'], [4,'在线 · 观察中'], [5,'在线 · 恢复观察中'],
  ])
  const hourlyPenalty = rule('connectionDeduction').expressionTree.root.whenTrue.whenFalse.whenTrue
  assert.equal(hourlyPenalty.whenTrue.path[0], 'pd')
  assert.equal(hourlyPenalty.whenFalse.value, '0')
  assert.match(JSON.stringify(hourlyPenalty.condition), /"connectionHealth","evaluationTime"/)
  assert.match(JSON.stringify(rule('connectionHealth').expressionTree), /"connectionStatistics","evaluationTime"/)
  assert.deepEqual(rule('cpuReporting').inputs.map(item => item.metricId), ['cpu','offlineReportingAge'])
  assert.ok(rule('rawHealthScore').inputs.every(item => item.presence === 'required' && !item.maxAge))
  assert.ok(JSON.stringify(rule('rawHealthScore').expressionTree).includes('"connectionDeduction","evaluationTime"'))
  assert.equal(rule('rawHealthScore').resultType.type, 'double')
  assert.equal(rule('healthScore').resultType.type, 'int')
  assert.ok(!template.outputs.some(item => item.metricId === 'rawHealthScore'))
  for (const key of ['healthScore', 'healthLevel']) {
    assert.deepEqual(rule(key).inputs.map(item => [item.metricId, item.presence]), [['rawHealthScore', 'optional']])
    assert.ok(JSON.stringify(rule(key).expressionTree).includes('"rawHealthScore","evaluationTime"'))
  }
  assert.ok(JSON.stringify(rule('offlineReportingAge').expressionTree).includes('"connection","state","duration"'))
  assert.equal(simulation.samples.some(sample => sample.metricId === 'cpuSystemUsage' && sample.processTime === simulation.configuration.enabledAt + 20 * 60000), false)
  assert.ok(simulation.endAt > simulation.configuration.enabledAt + 20 * 60000)

  // The existing structured expression compiler enforces a 128-node limit per tree.
  const nodes = value => value && typeof value === 'object'
    ? Number(typeof value.type === 'string') + Object.values(value).reduce((sum, child) => sum + nodes(child), 0)
    : 0
  for (const definition of template.definitions) {
    for (const tree of [definition.expressionTree, definition.applicabilityTree, definition.temporalCondition?.enterTree, definition.temporalCondition?.exitTree]) {
      assert.ok(nodes(tree) <= 128, `${definition.id} exceeds the structured expression budget`)
    }
  }
})

test('gateway health level uses stable codes and separate localized labels', () => {
  const { template } = starters.find(item => item.id === 'edge-gateway-operational-health')
  const output = template.outputs.find(item => item.metricId === 'healthLevel')
  const schema = template.definitions.find(item => item.id === 'healthLevel').resultType
  assert.equal(output.label, '健康等级')
  assert.equal(output.persist, true)
  assert.equal(output.publish, false)
  assert.equal(schema.valueType.type, 'string')
  assert.deepEqual(schema.elements.map(({value, text}) => [value, text]), [
    ['healthy', '健康'], ['attention', '需关注'], ['abnormal', '异常'], ['critical', '严重异常'], ['unknown', '未评估'],
  ])
  for (const locale of ['en', 'ja']) {
    const localized = localizedTemplate(template, locale).definitions.find(item => item.id === 'healthLevel').resultType
    assert.deepEqual(localized.elements.map(({value, text}) => [value, text]), schema.elements.map(item => [item.value, item.textI18n[locale]]))
  }
})

test('collection reporting health reuses one template for one local numeric property per configuration', () => {
  const starter = starters.find(item => item.id === 'collection-point-reporting-health')
  const { template, simulation } = starter
  assert.equal(starter.setup, undefined)
  assert.equal(template.thingType, 'device')
  assert.deepEqual(template.inputDefinitions.map(({id,presence,valueType}) => [id,presence,valueType.type]), [['point','optional','double']])
  assert.deepEqual(template.options.inputHints, {point:{sources:['property']}})
  const { ownerId, targetId, inputMappings } = simulation.configuration
  assert.equal(ownerId, targetId)
  assert.deepEqual(inputMappings, {point:{kind:'property',id:'pressure'}})
  assert.ok(simulation.samples.every(item => item.thingId === ownerId && item.metricId === inputMappings.point.id))
  assert.ok(template.parameterDefinitions.every(item => item.expands.editable))
  assert.deepEqual(template.parameterDefinitions.map(item => [item.id,item.expands.defaultValue]), [
    ['silenceSeconds',3600],['minimumSamples',8],['delaySeconds',30],
  ])
  assert.equal(template.parameterDefinitions.find(item => item.id === 'minimumSamples').valueType.min, 0)
  assert.deepEqual(template.outputs.map(item => item.metricId), ['reportingState','ageSeconds','sampleCount','sampleShortage','deliveryDelay','delayExceeded'])
  assert.deepEqual(template.outputs.filter(item => item.publish).map(item => item.metricId), ['reportingState','sampleShortage','delayExceeded'])
  assert.equal(template.options.presentation.settings.primaryOutput, 'reportingState')
  const countRule = template.definitions.find(rule => rule.id === 'countAtReport')
  assert.equal(countRule.aggregation, 'count')
  assert.equal(countRule.window.size, 'PT10M')
  assert.equal(countRule.window.emitPolicy, 'onEvent')
  const delay = JSON.stringify(template.definitions.find(rule => rule.id === 'delayAtReport').expressionTree)
  assert.ok(delay.includes('"point","tags","sourceTime"') && delay.includes('"point","ingestTime"'))
  const saved = captureTemplateExample(template, simulation)
  assert.ok(saved)
  assert.doesNotMatch(JSON.stringify(saved), /example-collection-device/)
  const restored = exampleFacts(template, saved)
  assert.equal(restored.configuration.enabledAt, simulation.configuration.enabledAt)
  const [clockStart,...reports] = restored.samples
  assert.equal(clockStart.eventTime, restored.configuration.enabledAt)
  assert.equal(clockStart.quality.valid, false, 'clock start must not count as a report')
  assert.equal(clockStart.value, null)
  assert.ok(restored.configuration.enabledAt < reports[0].eventTime, 'preserve the empty period before the first report')
  assert.ok(reports.every(sample => sample.tags?.sourceTime === sample.eventTime))
  assert.ok(restored.samples.some(sample => sample.ingestTime - sample.eventTime === 30_500))
})


test('gateway states use explicit colors without inferring them from numeric values', () => {
  const { template, simulation } = starters.find(item => item.id === 'edge-gateway-operational-health')
  assert.equal(simulation.configuration.templateVersion, template.version)
  const [green, amber, orange, red, blue, gray] = ['#52c41a', '#faad14', '#fa8c16', '#ff4d4f', '#1677ff', '#8c8c8c'].map(color => `color:${color}`)
  const declared = Object.fromEntries(template.definitions.filter(rule => rule.resultType?.type === 'enum')
    .map(rule => [rule.id, rule.resultType.elements.map(item => item.icon)]))
  assert.deepEqual(declared, {
    cpuState: [green, orange, gray], memoryState: [green, orange, gray],
    diskState: [green, orange, orange, red, gray], networkState: [green, orange, gray],
    ...Object.fromEntries(['cpu', 'memory', 'capacity', 'busy', 'queue', 'drops']
      .map(id => [`${id}Reporting`, [gray, green, amber, red, gray, orange, red]])),
    reportingAvailability: [gray, green, amber, red, gray], monitoringState: [gray, green, amber, red, gray],
    connection: [red, green], connectionHealth: [red, green, amber, gray, blue, blue],
    healthLevel: [green, amber, orange, red, gray],
  })
  const localized = localizedTemplate(template, 'en')
  assert.equal(localized.definitions.find(rule => rule.id === 'healthLevel').resultType.elements[1].icon, amber)
  assert.equal(template.outputs.find(output => output.metricId === 'healthScore').options.cardReading.levelOutput, 'healthLevel')
  assert.equal(template.outputs.find(output => output.metricId === 'connectionDuration').options.resultSummary.stateOutput, 'connection')
})
