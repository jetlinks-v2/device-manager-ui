import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { transformSync } from 'esbuild'

const source = readFileSync(resolve(import.meta.dirname, '../utils/deviceMessageResult.ts'), 'utf8')
const module = { exports: {} }
new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(module, module.exports)
const { isDeviceMessageResponseSuccessful: success } = module.exports

test('HTTP 200 does not turn a failed device reply into success', () => {
  assert.equal(success({ status: 200, result: [{ messageType: 'INVOKE_FUNCTION_REPLY', success: false, code: 'FUNCTION_UNDEFINED' }] }), false)
  assert.equal(success({ status: 200, success: true, result: { success: false } }), false)
  assert.equal(success({ status: 200, result: [{ success: true }, { success: false }] }), false)
})

test('rejects envelope failures and absent responses', () => {
  for (const value of [null, undefined, {}, { status: 200, success: false }, { status: 403, result: { success: true } }]) {
    assert.equal(success(value), false)
  }
  assert.equal(success({ status: 200, data: { status: 200, result: [{ success: false }] } }), false)
})

test('preserves device success, false property values and command outputs', () => {
  assert.equal(success({ status: 200, result: [{ success: true, properties: { success: false } }] }), true)
  assert.equal(success({ status: 200, result: { success: true, output: { success: false } } }), true)
  assert.equal(success({ success: true, output: false }), true)
  assert.equal(success({ status: 200, result: [] }), true)
  assert.equal(success({ status: 200, data: { status: 200, result: [{ success: true }] } }), true)
})
