import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { transformSync } from 'esbuild'

const source = readFileSync(new URL('../views/device/Product/Detail/index.vue', import.meta.url), 'utf8')
  .split('<script setup lang="ts">')[1]
  .split('</script>')[0]
const ast = ts.createSourceFile('detail.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
const fn = ast.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === 'saveField')
const code = transformSync(fn.getText(ast), { loader: 'ts' }).code
function fixture({
  permission = true,
  modify = async () => ({ status: 200 }),
  detail = async () => ({ status: 200, result: {} }),
} = {}) {
  const current = {
    id: 'p',
    name: 'Old',
    state: 0,
    deviceType: { value: 'device' },
    i18nMessages: { name: { en: 'Old', ja: '旧' }, model: { en: 'M1' } },
  }
  const store = {
      current,
      setCurrent(p) {
        this.current = p
      },
    },
    route = { params: { id: 'p' } },
    saving = { value: false },
    writes = [],
    messages = []
  const save = new Function(
    'permissionStore',
    'productStore',
    'headerSaving',
    'headerField',
    'route',
    'modify',
    'detail',
    'onlyMessage',
    '$t',
    code + ';return saveField'
  )(
    { hasPermission: () => permission },
    store,
    saving,
    { value: undefined },
    route,
    async (id, patch) => {
      writes.push({ id, patch })
      return modify(id, patch)
    },
    detail,
    (...args) => messages.push(args),
    (key) => key
  )
  return { save, store, route, saving, writes, messages }
}
test('inline name updates preserve translations owned by other fields', async () => {
  const f = fixture()
  assert.equal(await f.save('name', { value: 'New', i18nMessages: { name: { en: 'New', ja: '新' } } }), true)
  assert.deepEqual(f.writes[0].patch, {
    name: 'New',
    i18nMessages: { name: { en: 'New', ja: '新' }, model: { en: 'M1' } },
  })
  assert.equal(f.store.current.name, 'New')
  assert.equal(f.store.current.i18nName, 'New')
})
test('validation and permissions block writes before sending a request', async () => {
  const f = fixture()
  assert.equal(await f.save('name', { value: '   ' }), false)
  assert.equal(
    await f.save('manufacturer', { value: 'A', i18nMessages: { manufacturer: { en: 'x'.repeat(65) } } }),
    false
  )
  assert.equal(await f.save('unrelatedField', { value: 'x' }), false)
  assert.equal(f.writes.length, 0)
  const denied = fixture({ permission: false })
  assert.equal(await denied.save('name', { value: 'New' }), false)
  assert.equal(denied.writes.length, 0)
})
test('category clearing is an explicit empty binding and not a partial stale label', async () => {
  const f = fixture()
  await f.save('classifiedId', { value: '', classifiedName: '' })
  assert.deepEqual(f.writes[0].patch, { classifiedId: '', classifiedName: '' })
  assert.equal(f.store.current.i18nClassifiedName, '')
})
test('bound products keep their existing device type', async () => {
  const f = fixture()
  f.store.current.accessId = 'gateway'
  assert.equal(await f.save('deviceType', { value: 'gateway' }), false)
  assert.equal(f.writes.length, 0)
  delete f.store.current.accessId
  f.store.current.masterProductId = 'template'
  assert.equal(await f.save('deviceType', { value: 'device' }), false)
  assert.equal(f.writes.length, 0)
})
test('failed refresh keeps the accepted value and failed writes release the editor', async () => {
  const f = fixture({
    detail: async () => {
      throw Error('offline')
    },
  })
  assert.equal(await f.save('name', { value: 'Accepted' }), true)
  assert.equal(f.store.current.name, 'Accepted')
  assert.equal(f.saving.value, false)
  const failed = fixture({
    modify: async () => {
      throw Error('write failed')
    },
  })
  assert.equal(await failed.save('name', { value: 'Rejected' }), false)
  assert.equal(failed.store.current.name, 'Old')
  assert.equal(failed.saving.value, false)
})
test('serializes header writes and ignores detail data for a different route', async () => {
  let resolve
  const pending = new Promise((done) => (resolve = done))
  const f = fixture({ detail: () => pending })
  const saving = f.save('name', { value: 'New' })
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(await f.save('model', { value: 'M2' }), false)
  f.route.params.id = 'other'
  f.store.current = { id: 'other', name: 'Other' }
  resolve({ status: 200, result: { id: 'p', name: 'Late' } })
  await saving
  assert.equal(f.store.current.id, 'other')
  assert.equal(f.store.current.name, 'Other')
})
