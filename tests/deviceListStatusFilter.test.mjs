import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const helpersSource = await readFile(new URL('../deviceListStatusFilter.ts', import.meta.url), 'utf8')
const helpersCode = require('typescript').transpileModule(helpersSource, { compilerOptions: {
  module: require('typescript').ModuleKind.ESNext, target: require('typescript').ScriptTarget.ES2022,
} }).outputText
const { splitDeviceListStatus, hasDeviceListStateTerm } = await import('data:text/javascript;base64,' + Buffer.from(helpersCode).toString('base64'))

test('a mandatory nested state projects into the shortcut without changing other filters or mutating the draft', () => {
  const terms = [{ terms: [
    { column:'parentId', termType:'eq', value:'gateway-1' },
    { terms:[{ column:'state', termType:'eq', value:'notActive' }] },
    { column:'id', termType:'dim-assets', value:{assetType:'device',targets:[{type:'org',id:'org-1'}]} },
  ] }]
  const before = structuredClone(terms)
  const split = splitDeviceListStatus(terms)
  assert.equal(split.status, 'disabled')
  assert.deepEqual(split.terms, [{terms:[terms[0].terms[0],terms[0].terms[2]]}])
  assert.deepEqual(terms, before)
  assert.equal(hasDeviceListStateTerm(terms), true)
  assert.equal(hasDeviceListStateTerm(split.terms), false)
})

test('OR, multiple states, negation and membership keep their full query semantics', () => {
  const state = value => ({column:'state',termType:'eq',value})
  for (const terms of [
    [state('online'),{...state('offline'),type:'or'}],
    [{terms:[state('online'),{column:'name',termType:'like',value:'test',type:'or'}]}],
    [state('online'),state('offline')],
    [{column:'state',termType:'not',value:'online'}],
    [{column:'state',termType:'in',value:['online','offline']}],
  ]) {
    assert.deepEqual(splitDeviceListStatus(terms), {terms})
  }
})
