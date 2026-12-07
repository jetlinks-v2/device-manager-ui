import assert from 'node:assert/strict'
import test from 'node:test'
import {loadMetricTestModule} from './metricTestModule.mjs'

const {signalQualityStarters}=await loadMetricTestModule('../views/metric/Template/signalQualityStarters.ts')
test('单测点参考保留滤波和可配置越限，不携带未经现场标定的曲线',()=>{
  assert.equal(signalQualityStarters.length,2)
  for(const {template,simulation} of signalQualityStarters) {
    assert.equal(template.thingType,undefined)
    assert.ok(template.inputDefinitions.every(input=>input.maxAge && !input.source?.lookback))
    assert.ok(template.inputDefinitions.every(input=>simulation.samples.some(sample=>sample.metricId===input.id)))
    for(const rule of template.definitions) {
      assert.ok(rule.calculator || rule.expressionTree || rule.temporalCondition)
      assert.equal(rule.formula,undefined)
      if(rule.calculator)assert.ok(['filter','calibration'].includes(rule.calculator.provider))
    }
  }
  const threshold=signalQualityStarters.find(item=>item.id==='temperature-hysteresis').template
  assert.deepEqual(threshold.parameterDefinitions.map(parameter=>parameter.expands.defaultValue),[80,75])
  assert.deepEqual(threshold.definitions[0].temporalCondition.enterTree.root.right,{type:'reference',id:'params',path:['enterTemperature']})
  assert.deepEqual(threshold.definitions[0].temporalCondition.exitTree.root.right,{type:'reference',id:'params',path:['exitTemperature']})
})
