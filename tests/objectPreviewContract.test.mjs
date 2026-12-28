import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const read = file => readFileSync(resolve(root, file), 'utf8')

test('device presentation registers a lazy, read-only preview', () => {
  const registration = read('objectPresentations.ts')
  const preview = read('components/preview/DevicePreview.vue')
  assert.match(registration, /device:\s*\{[\s\S]*preview:\s*\{\s*component:\s*defineAsyncComponent\(\(\) => import\('\.\/components\/preview\/DevicePreview\.vue'\)\)/)
  assert.match(preview, /getDeviceDetail_api\(props\.object\.id, props\.signal\)/)
  assert.match(preview, /\/properties\/latest/)
  assert.match(preview, /\/alarm\/record\/device\/_query/)
  assert.match(preview, /pageSize:\s*3/)
  assert.doesNotMatch(preview, /\b(enterEdit|applyEdit|removeSelection|unbindSelection|dragPlace)\b/)
})
