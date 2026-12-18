import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'

test('runtime loader resolves directory index modules and runs the actual JSON precision decoder', () => {
  const modules = runtimeModules()
  const codec = modules.load('../../jetlinks-web-core/src/utils/json')
  assert.deepEqual(codec.parseJsonWithPrecision('{"zero":0,"flag":false,"large":9007199254740993}'), { zero: 0, flag: false, large: '9007199254740993' })
  assert.equal(codec.parseJsonResponseWithPrecision(''), '')
})
