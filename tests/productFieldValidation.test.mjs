import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { effectScope } from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const require = createRequire(import.meta.url)
const { validateRules } = require('ant-design-vue/lib/form/utils/validateUtil')
const lengthError = 'Save.index.912481-20'
const formatError = 'Save.index.912481-17'
const duplicateError = 'Save.index.912481-18'

function setup(t) {
  const idQueries = []
  const modules = runtimeModules({
    '../../../../assets': { device: {} },
    '../../../../api/category': {},
    '../../../../api/template': {},
    '../../../../api/product': { queryProductId: async id => {
      idQueries.push(id)
      return { success: true, result: id === 'duplicate' }
    } },
    '../services/productEditSource': {},
    './productSaveModel': { createProductDraft: () => ({}) },
    './useProductTemplateCatalog': { useProductTemplateCatalog: () => ({ $t: key => key }) },
    '@jetlinks-web-core/utils/comm': { onlyMessage() {} },
  })
  const { useProductSaveDraft } = modules.load('views/device/Product/Save/useProductSaveDraft.ts')
  const { useProductTemplateCreation } = modules.load('views/device/Product/CreateFromTemplate/useProductTemplateCreation.ts')
  const scope = effectScope()
  t.after(() => scope.stop())
  return { normal: scope.run(() => useProductSaveDraft(() => 1)).rules.value,
    template: scope.run(() => useProductTemplateCreation(() => {})).rules.value, idQueries }
}

async function fieldErrors(rules, field, value, trigger) {
  // FormItem only runs rules for the current trigger and replaces its old errors with that result.
  const applicable = rules[field].filter(rule => !trigger || [rule.trigger || 'change'].flat().includes(trigger))
  return validateRules([field], value, applicable, {}, field === 'id', {}).catch(results =>
    results.flatMap(result => result.errors))
}

test('an invalid product ID keeps its error on blur without querying uniqueness', async t => {
  const { template, idQueries } = setup(t)
  for (const [value, error] of [['a'.repeat(65), lengthError], ['invalid id', formatError]]) {
    assert.deepEqual(await fieldErrors(template, 'id', value, 'change'), [error])
    assert.deepEqual(await fieldErrors(template, 'id', value, 'blur'), [error])
  }
  assert.deepEqual(idQueries, [])
  assert.deepEqual(await fieldErrors(template, 'id', 'duplicate', 'change'), [])
  assert.deepEqual(await fieldErrors(template, 'id', 'duplicate', 'blur'), [duplicateError])
  assert.deepEqual(await fieldErrors(template, 'id', 'product_1', 'blur'), [])
  assert.deepEqual(await fieldErrors(template, 'id', '', 'blur'), [])
  assert.deepEqual(idQueries, ['duplicate', 'product_1'])
})

test('product text fields keep the length error after focus moves away', async t => {
  const { normal, template } = setup(t)
  for (const [rules, field] of [[normal, 'name'], [normal, 'manufacturer'], [normal, 'model'], [template, 'name']]) {
    for (const trigger of ['change', 'blur']) {
      assert.deepEqual(await fieldErrors(rules, field, 'a'.repeat(65), trigger), [lengthError])
      assert.deepEqual(await fieldErrors(rules, field, 'a'.repeat(64), trigger), [])
    }
  }
})
