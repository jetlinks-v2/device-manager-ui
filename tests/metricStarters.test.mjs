import assert from 'node:assert/strict'
import test from 'node:test'
import { loadMetricTestModule } from './metricTestModule.mjs'

const { iotMetricStarters: starters } = await loadMetricTestModule('../views/metric/Template/starters.ts')
const { localizedTemplate, metricTemplateTextEntries } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/text.ts')
const { i18nText } = await loadMetricTestModule('../../../jetlinks-web-core/src/components/I18n/text.ts')
const { captureTemplateExample, exampleFacts } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/templateAuthoring.ts')
const { structureMetricTemplate } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/template/structureExpressions.ts')
const { propertyMethod, sourceItems, sourceGroups } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/source-picker/sources/catalog.ts')

test('periodic reporting exposes a graded status and the two supporting shortage readings', () => {
  const { name, template, simulation } = starters.find(item => item.id === 'periodic-reporting-quality')
  assert.equal(name, '属性周期上报质量')
  assert.equal(template.version, '4')
  assert.equal(simulation.configuration.templateVersion, template.version)
  assert.deepEqual(template.inputDefinitions.map(item => item.id), ['point'])
  assert.equal(template.inputDefinitions[0].presence, 'optional')
  assert.deepEqual(simulation.configuration.inputMappings, { point: { kind: 'property', id: 'temperature' } })
  assert.deepEqual(template.outputs.filter(item => item.publish).map(item => item.metricId), ['reportingStatus'])
  assert.ok(!template.definitions.some(item => ['sampleShortage', 'reportingState', 'delayExceeded', 'healthScore', 'healthLevel'].includes(item.id)))
  const period = template.parameterDefinitions.find(item => item.name === '统计周期')
  assert.equal(period.expands.defaultValue, 300_000)
  assert.equal(template.inputDefinitions[0].lookbackParameter, period.id)
  assert.deepEqual(template.options.presentation.settings, {
    primaryOutput: 'reportingStatus', summaryOutputs: ['missingCount', 'missingRate'],
  })
  const status = template.outputs.find(item => item.metricId === 'reportingStatus')
  assert.equal(status.label, '上报质量')
  assert.equal(status.publish, true)
  assert.match(status.displayHint.zh, /根据实际样本数.*评估上报质量/)
  assert.doesNotMatch(status.displayHint.zh, /请检查|请确保/)
  assert.deepEqual(status.options.cardReading.detailOutputs, { actual: 'actualCount' })
  assert.deepEqual(status.options.cardReading.detailDurations, { period: { start: 'windowStart', end: 'evaluatedAt' } })
  assert.deepEqual(template.outputs.map(item => [item.metricId, item.persist]), [
    ['reportingStatus', true], ['expectedCount', false], ['actualCount', true], ['missingCount', false],
    ['excessCount', false], ['overLimitCount', false], ['missingRate', false], ['windowStart', false], ['evaluatedAt', false],
  ])
  const definition = template.definitions.find(item => item.id === 'reportingStatus')
  assert.deepEqual(definition.inputs.map(item => item.metricId), ['assessedCount', 'shortageScore', 'excessScore'])
  assert.deepEqual(definition.resultType.elements.map(({value, text, icon}) => [value, text, icon]), [
    [0, '未评估', 'color:#8c8c8c'], [1, '正常', 'color:#52c41a'], [2, '漏报', 'color:#faad14'],
    [3, '超额上报', 'color:#faad14'], [4, '指标参数配置错误', 'color:#8c8c8c'],
    [5, '严重漏报', 'color:#fa8c16'], [6, '严重超额上报', 'color:#fa8c16'], [7, '异常', 'color:#ff4d4f'],
  ])
})

test('periodic reporting explains the grade with matching counts and omits redundant hints', async () => {
  const { template } = starters.find(item => item.id === 'periodic-reporting-quality')
  const { metricCardReading } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/resultSummary.ts')
  const declarations = Object.fromEntries(template.outputs.map(output => [output.metricId, output]))
  const time = 1_794_800_000_000
  const sample = value => ({ value, evaluationTime: time, status: 'success', quality: { valid: true } })
  const results = { expectedCount: sample(60), actualCount: sample(54), missingCount: sample(6) }
  const read = (state, outputs = results) => metricCardReading(declarations.reportingStatus, sample(state), undefined, template, outputs, 'zh-CN').hint
  assert.equal(read(2), '应报 60 条，实际 54 条，漏报 6 条。')
  assert.equal(read(1), '应报 60 条，实际 54 条，实际样本数在允许范围内。')
  assert.equal(read(6, { actualCount: sample(72), overLimitCount: sample(6) }), '实际 72 条，超出最高允许次数 6 条。')
  assert.equal(read(2, { ...results, missingCount: { ...results.missingCount, evaluationTime: time - 1 } }), declarations.reportingStatus.displayHint.zh)
  assert.match(read(4), /无法评估上报质量/)
  for (const key of ['missingCount', 'missingRate', 'excessCount', 'overLimitCount']) {
    assert.equal(metricCardReading(declarations[key], sample(6), undefined, template, results, 'zh-CN').hint, undefined)
  }
  assert.deepEqual(template.parameterDefinitions.filter(item => item.description).map(item => item.id), ['p', 'm', 'u'])
})

test('default references cover IoT capabilities with the scoped health examples and without retired references',()=>{
  assert.deepEqual(starters.map(item=>item.id),['communication-observation','connection-duration','state-duration','sample-mean','counter-usage','persistent-limit','measurement-difference','scope-connectivity','edge-gateway-operational-health','periodic-reporting-quality','operating-exposure','manhole-level-trend','battery-endurance','power-energy','time-weighted-temperature','pressure-variation','response-latency','rapid-temperature-rise','level-spike-filter','temperature-hysteresis','specific-energy-deviation','actuator-response-degradation'])
  assert.deepEqual([...new Set(starters.map(item=>item.groupId))].sort(),['condition','connectivity','energy','environment','maintenance','scope','state','statistics'])
  assert.ok(!JSON.stringify(starters).includes('linkQualityScore'))
  assert.ok(!JSON.stringify(starters).includes('fireReview'))
  for (const {template,simulation} of starters) {
    assert.ok(template.definitions.length && template.outputs.length)
    const structured=structureMetricTemplate(template)
    assert.equal(structured.converted,0,'default references must already use the structured contract')
    // The frontend expression editor does not support constructing read-only facts objects.
    assert.deepEqual(structured.unsupported, ({
      'iot-edge-gateway-operational-health': ['operationalResultFacts.expression'],
      'iot-battery-endurance': ['enduranceResultFacts.expression'],
    })[template.id] || [])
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
  assert.ok(!starters.some(item => item.id === 'collection-point-reporting-health'))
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
  assert.equal(template.version, '12')
  assert.equal(simulation.configuration.templateVersion, template.version)
  assert.equal(template.thingType, 'device')
  assert.deepEqual(template.inputDefinitions.map(item => item.id), ['cpu','memory','capacity','busy','queue','drops','connectionState','ioWait','heap','receive','send'])
  assert.ok(template.definitions.every(rule => rule.window.emitPolicy === 'onSchedule' && rule.window.emitInterval === 'PT1M'))
  assert.deepEqual(template.options.presentation.settings, {primaryOutput:'healthScore',summaryOutputs:['connectionHealth','monitoringState'],resultFactsOutput:'operationalResultFacts'})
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
  const scoreReading = template.outputs.find(output => output.metricId === 'healthScore').options.cardReading
  assert.equal(scoreReading.levelOutput, 'healthLevel')
  assert.equal(scoreReading.levelFirst, true)
  assert.equal(template.outputs.find(output => output.metricId === 'connectionDuration').options.resultSummary.stateOutput, 'connection')
})

test('gateway observing and recovery decisions respect missing starts and inclusive boundaries', () => {
  const { template } = starters.find(item => item.id === 'edge-gateway-operational-health')
  const evaluate = (node, context) => {
    const get = child => evaluate(child, context)
    switch (node.type) {
      case 'literal': return node.valueType === 'int' ? Number(node.value) : node.value
      case 'reference': return node.path.reduce((value, key) => value?.[key] ?? null, context[node.id] ?? null)
      case 'conditional': return get(node.condition) ? get(node.whenTrue) : get(node.whenFalse)
      case 'logical': return node.operator === 'and' ? node.operands.every(get) : node.operands.some(get)
      case 'binary': {
        const a = get(node.left), b = get(node.right)
        switch (node.operator) {
          case 'eq': return a === b
          case 'ne': return a !== b
          case 'ge': return a >= b
          case 'lt': return a < b
          default: throw new Error(`Unexpected operator ${node.operator}`)
        }
      }
      default: throw new Error(`Unexpected node ${node.type}`)
    }
  }
  const tree = template.definitions.find(rule => rule.id === 'connectionHealth').expressionTree.root
  const time = 1_794_800_000_000
  const status = (duration, inactiveCount, coverage = .95, evaluationTime = time, connection = 1) => evaluate(tree, {
    connection, connectionStatistics: { inactiveCount, coverage }, params: { cd: 3 }, sample: { processTime: time },
    metricValues: { connection: { state: { duration } }, connectionStatistics: { evaluationTime } },
  })
  assert.equal(status(null, 4), 4, 'even confirmed disconnects do not establish a continuous online interval')
  assert.equal(status(null, 0), 4, 'full history does not substitute for the online start')
  assert.equal(status(179.999, 4), 5)
  assert.equal(status(180, 3, .1), 2)
  assert.equal(status(180, 2), 1)
  assert.equal(status(180, 4, .95, time - 1), 4, 'ignore previous evaluations of the hourly statistics')
  assert.equal(status(3600, 0, .1), 1)
  assert.equal(status(null, 0, 0, time, 0), 0)
  assert.equal(status(null, 0, 0, time, null), 3)
  const resourceRules = template.definitions.filter(rule => rule.temporalCondition)
  assert.deepEqual(resourceRules.map(rule => rule.id), ['cpuAbnormal', 'memoryAbnormal', 'diskIoAbnormal', 'networkAbnormal'])
  for (const rule of resourceRules) {
    assert.equal(rule.temporalCondition.maxNoData, 'PT3M0.001S')
    assert.equal(rule.temporalCondition.dwell, 'PT5M')
    assert.equal(rule.temporalCondition.recovery, 'PT2M')
    assert.ok(rule.inputs.every(input => input.maxAge === 'PT3M'))
  }
})

test('gateway parameters and result hints explain the current evaluation in all template languages', async () => {
  const { template } = starters.find(item => item.id === 'edge-gateway-operational-health')
  const { metricCardReading, metricResultSummary } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/resultSummary.ts')
  const { metricMessages } = await loadMetricTestModule('../../rule-engine-manager-ui/components/Metric/messages.ts')
  const time = 1_794_800_000_000
  const output = id => template.outputs.find(item => item.metricId === id)
  const sample = (value, evaluationTime = time) => ({ value, evaluationTime, status: 'success', quality: { valid: true } })
  const t = (key, args = {}) => (metricMessages.zh[key] || key).replace(/\{(\w+)\}/g, (_, field) => args[field])
  const read = (id, value, evidence = {}, siblings = {}, locale = 'zh-CN', factsTime = time) =>
    metricCardReading(output(id), sample(value), sample(evidence, factsTime), template, siblings, locale, t)
  const current = { cpu: 91, cr: 92, memory: 96, mr: 94, drops: 3, nr: 2 }
  assert.match(read('cpuState', 1, current).hint, /91%.*阈值 92%.*尚未解除.*5 分钟.*2 分钟/)
  assert.doesNotMatch(read('cpuState', 1, current, {}, 'zh-CN', time - 1).hint, /91%|92%/)
  assert.match(read('memoryState', 1, current).hint, /96%.*94%/)
  assert.equal(template.definitions.find(rule => rule.id === 'networkState').resultType.elements[1].text, '网络持续丢包')
  assert.match(read('networkState', 1, current).hint, /3%.*2%/)
  const disk = { capacity: 97, vr: 95, busy: 98, br: 94, queue: 6, qr: 4 }
  assert.match(read('diskState', 3, disk).hint, /97%.*95%.*98%.*94%.*6.*阈值 4/)
  assert.doesNotMatch(read('diskState', 1, disk).hint, /I\/O 繁忙率/)
  const short = { connectionSeconds: 121, recoverySeconds: 180, disconnects: 3, cd: 3 }
  assert.match(read('connectionHealth', 5, short).hint, /在线 2分 1秒.*未满.*3分/)
  assert.match(read('connectionHealth', 2, short).hint, /掉线 3 次.*阈值（3 次）/)
  assert.doesNotMatch(read('connectionHealth', 5, short, {}, 'zh-CN', time - 1).hint, /1秒/)
  assert.match(read('connectionHealth', 4).hint, /上线起点未知/)
  assert.match(read('connectionDuration', 15).hint, /不是累计时长/)
  const reporting = { cpuReporting: 2, enabledAt: time - 360_000, memoryReporting: 3, last_memory: time - 420_000 }
  assert.match(read('monitoringState', 3, reporting).hint, /CPU 使用率首次上报超时.*6分.*内存使用率停报.*7分/)
  assert.doesNotMatch(metricResultSummary(output('monitoringState'), sample(3), sample(reporting), 'zh-CN', t).detail, /6分|7分/)
  assert.match(read('monitoringState', 3, { memoryReporting: 3, offlineAge: 360 }).hint, /内存使用率停报.*6分/)
  assert.doesNotMatch(read('monitoringState', 3, { memoryReporting: 3 }).hint, /\d分|1970/)
  const deductions = { cpuAbnormalDeduction: 10, memoryAbnormalDeduction: 0, diskCapacityAbnormalDeduction: 0,
    diskIoAbnormalDeduction: 0, networkAbnormalDeduction: 0, connectionDeduction: 7.142857 }
  const score = read('healthScore', 83, deductions, { healthLevel: sample('attention') })
  assert.equal(score.hint, 'CPU 扣 10 分 · 平台连接 扣 7.143 分')
  assert.equal(score.primaryState.text, '需关注')
  assert.match(score.detailHint, /按取整前评分.*80 至不足 90 分/)
  assert.doesNotMatch(read('healthScore', 83, { ...deductions, connectionDeduction: null }).hint, /扣 10 分/)
  assert.doesNotMatch(read('healthScore', 83, deductions, {}, 'zh-CN', time - 1).hint, /扣 10 分/)
  assert.match(read('healthLevel', 'unknown').hint, /未得到有效/)
  assert.equal(output('operationalResultFacts').options?.cardReading, undefined)
  assert.equal(template.parameterDefinitions.length, 16)
  for (const parameter of template.parameterDefinitions) {
    const description = template.options.i18nMessages[`parameter.${parameter.id}.description`]
    assert.equal(parameter.description, description.zh)
    assert.ok(description.en.length > 10 && description.ja.length > 10)
  }
  for (const locale of ['en', 'ja']) assert.ok(read('connectionDuration', 15, {}, {}, locale).hint !== read('connectionDuration', 15).hint)
  const snapshot = template.definitions.find(rule => rule.id === 'operationalResultFacts')
  assert.ok(snapshot.expression.length <= 10_000, 'Spring SpEL default expression length limit')
  for (const key of [...Object.keys(deductions), 'rawHealthScore', 'connectionDuration', 'connectionStatistics']) {
    assert.ok(snapshot.inputs.some(input => input.metricId === key && input.presence === 'optional'))
    assert.ok(snapshot.expression.includes(`metricValues['${key}'].getEvaluationTime()`))
  }
})
