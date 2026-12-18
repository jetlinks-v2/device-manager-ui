import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

const source = await readFile(new URL('../views/device/Instance/Detail/Parsing/modbus/debug/presentation.ts', import.meta.url), 'utf8')
const { code } = await transform(source, { loader: 'ts', format: 'esm' })
const { getDecodePresentation } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
const base = () => ({ decodePayload: '01 03 02 00 00', decoding: false, decodeInputNormalized: {},
  decodeFrameAnalysis: { isException: false }, decodeResult: null, decodeVisualPayload: null })
const values = () => ({ decodeResult: { success: true }, decodeVisualPayload: { kind: 'grid', segments: [{ propertyId: 'zero', displayValue: '0' }, { propertyId: 'enabled', displayValue: 'false' }] } })

test('success without property values stays empty rather than showing a green decoded state', () => {
  for (const payload of [null, { kind: 'grid', segments: [] }, { kind: 'fallback', props: {} }]) {
    assert.deepEqual(getDecodePresentation({ ...base(), decodeResult: { success: true, outputs: [] }, decodeVisualPayload: payload }), { state: 'empty', count: 0 })
  }
})

test('zero and false values count as decoded properties, including unaligned outputs', () => {
  assert.deepEqual(getDecodePresentation({ ...base(), ...values() }), { state: 'values', count: 2 })
  assert.deepEqual(getDecodePresentation({ ...base(), decodeResult: { success: true }, decodeVisualPayload: { kind: 'fallback', props: { temperature: 0, enabled: false } } }), { state: 'values', count: 2 })
})

test('loading, invalid frames and failures cannot reuse a previous success presentation', () => {
  for (const [change, state] of [
    [{ decoding: true }, 'loading'],
    [{ decodePayload: '  ' }, 'idle'],
    [{ decodeInputNormalized: { parseError: 'invalid HEX' } }, 'invalid'],
    [{ decodeFrameAnalysis: null }, 'incomplete'],
    [{ decodeFrameAnalysis: { isException: true } }, 'error'],
    [{ decodeFrameAnalysis: { isException: false, crcOk: false } }, 'error'],
    [{ decodeResult: { success: false, reason: 'offline' } }, 'error'],
  ]) assert.deepEqual(getDecodePresentation({ ...base(), ...values(), ...change }), { state, count: 0 })
})

test('a recognized frame awaiting decoding remains neutral', () => {
  assert.deepEqual(getDecodePresentation(base()), { state: 'pending', count: 0 })
})
