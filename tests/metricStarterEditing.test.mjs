import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadMetricTestModule } from './metricTestModule.mjs'
import { createMetricLoader, sourceRoot } from '../../rule-engine-manager-ui/tests/helpers/metricRuntime.mjs'

const { iotMetricStarters } = await loadMetricTestModule('../views/metric/Template/starters.ts')
const load = createMetricLoader({ '@jetlinks-web/core':{request:{}} })
const { findCalculator, interactiveCalculator, bindAlgorithmInput } = load('components/Metric/template/algorithm.ts')
const { ruleExpression } = load('components/Metric/template/designer.ts')
const descriptors = JSON.parse(readFileSync(resolve(sourceRoot,'tests/fixtures/metricCalculatorDocumentation.json'),'utf8'))
// The shared documentation fixture only contains calculators with documented examples.
descriptors.push({
  id: 'historySampleCount',
  configuration: {
    provider: 'historySampleCount', providerVersion: '1',
    inputTypes: { point: { type: 'array', elementType: { type: 'string' } } },
    outputType: { type: 'long' }, parameters: {},
  },
  parameterDefinitions: [],
})

test('所有内置算法配置均能通过统一描述交互编辑，无需自定义声明',()=>{
  for (const starter of iotMetricStarters) for (const rule of starter.template.definitions) {
    assert.doesNotThrow(() => ruleExpression(rule), `${starter.id}/${rule.id}: overview must render the formula`)
  }
  for (const starter of iotMetricStarters) for (const rule of starter.template.definitions) {
    if (!rule.calculator) continue
    const descriptor = findCalculator(rule.calculator,descriptors)
    assert.ok(descriptor,`${starter.id}/${rule.id}: missing algorithm description`)
    assert.ok(interactiveCalculator(rule.calculator,descriptor),`${starter.id}/${rule.id}: requires custom declaration`)
    for (const binding of rule.inputs || []) {
      if (!binding.metricId) continue
      const source = starter.template.inputDefinitions.find(input=>input.id === binding.metricId)
      if (!source) continue
      const before = structuredClone(rule)
      const patch = bindAlgorithmInput(rule,binding.id,binding.metricId,source.valueType,descriptor)
      assert.ok(interactiveCalculator(patch.calculator,descriptor))
      assert.deepEqual(rule,before,'editing helpers must not mutate builtin declarations')
      assert.equal(patch.inputs.find(input=>input.id === binding.id).metricId,binding.metricId)
    }
  }
})
