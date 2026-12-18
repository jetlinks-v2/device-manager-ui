import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { createDetail } from './iotDeviceDetailP0.test.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const modules = runtimeModules()
const load = name => modules.load('views/device/list/components/device-detail/tags/' + name + '.ts')
const { createTagDraft, serializeTagDraft, hasTagValue, findStoredTag, mergeTagDefinitions, formatTagValue } = load('tagEditor')
const { useTagEditor } = load('useTagEditor')

test('tag definitions retain stored zero/false values and deletion record IDs', () => {
  const definitions = [{ id: 'count', name: 'Count', value: 5 }, { id: 'enabled', dataType: { type: 'boolean' }, value: true }]
  const values = [{ id: 'count-record', key: 'count', value: 0 }, { id: 'enabled-record', key: 'enabled', value: false }]
  const merged = mergeTagDefinitions(definitions, values)
  assert.equal(merged[0].value, 0)
  assert.equal(merged[0].id, 'count-record')
  assert.equal(merged[0].name, 'Count')
  assert.equal(merged[1].value, false)
  assert.equal(merged[1].dataType.type, 'boolean')
  assert.equal(findStoredTag(values, merged[1]).id, 'enabled-record')
  assert.equal(mergeTagDefinitions([], values), values)
  assert.equal(definitions[0].value, 5)
})

test('tag display resolves enum/boolean labels without treating missing data as a boolean choice', () => {
  assert.equal(formatTagValue({ value: '0', dataType: { type: 'enum', elements: [{ text: 'Zero', value: 0 }] } }), 'Zero')
  assert.equal(formatTagValue({ value: false, dataType: { type: 'boolean', trueValue: true, trueText: 'On', falseValue: false, falseText: 'Off' } }), 'Off')
  assert.equal(formatTagValue({ dataType: { type: 'boolean', trueText: 'On', falseText: 'Off' } }), undefined)
  assert.equal(formatTagValue({ value: 0 }), 0)
  assert.equal(formatTagValue({ value: false }), false)
  assert.equal(formatTagValue({ value: 'unknown', formatValue: 'Server display' }), 'Server display')
})

test('time-only and date-only tags round-trip without adding a date or time', () => {
  for (const [format, input, expected] of [
    ['HH:mm:ss', '08:09:10', '08:09:10'],
    ['HH:mm:ss', '2026-09-17T08:09:10', '08:09:10'],
    ['yyyy-MM-dd', '2026-09-17T08:09:10', '2026-09-17'],
    ['yyyy-MM-dd HH:mm:ss', '2026-09-17T08:09:10', '2026-09-17 08:09:10'],
  ]) {
    const tag = { key: 'schedule', dataType: { type: 'date', format }, value: input }
    assert.equal(serializeTagDraft(createTagDraft(tag)).value, expected)
  }
})

test('JSON drafts are isolated, geoPoint keeps coordinates, zero and false remain visible', () => {
  const tag = { key: 'config', dataType: { type: 'object' }, value: { enabled: true } }
  const draft = createTagDraft(tag)
  draft.value.enabled = false
  assert.equal(tag.value.enabled, true)
  assert.equal(serializeTagDraft(draft).value, '{"enabled":false}')
  assert.equal(serializeTagDraft(createTagDraft({ key: 'point', type: 'geoPoint', value: '121.5,31.2' })).value, '121.5,31.2')
  assert.equal(hasTagValue(0), true)
  assert.equal(hasTagValue(false), true)
  for (const value of ['', ' ', null, undefined]) assert.equal(hasTagValue(value), false)
})

test('saving a changed value excludes the stale formatted display and keeps the record ID', () => {
  const draft = createTagDraft({ id: 'record-id', key: 'mode', type: 'string', value: 'old', formatValue: 'Old text' })
  draft.value = 'new'
  const payload = serializeTagDraft(draft)
  assert.equal(payload.id, 'record-id')
  assert.equal(payload.key, 'mode')
  assert.equal(payload.value, 'new')
  assert.equal('formatValue' in payload, false)
  assert.equal('valueType' in payload, false)
})

test('deletion resolves the stored record, never a product definition ID', () => {
  const stored = [{ id: 'instance-tag-id', key: 'point', value: '121,31' }]
  assert.equal(findStoredTag(stored, { id: 'point' }).id, 'instance-tag-id')
  assert.equal(findStoredTag([], { id: 'point', value: 'default' }), undefined)
})

test('inline save retains draft after failure, retries only that tag, and cancel discards edits', async () => {
  const calls = []
  let fail = true
  const state = { savingTags: false, canDeviceAction: () => true,
    saveTags: async tags => { calls.push(tags); if (fail) throw Error('failed'); return true }, removeTag: async () => true }
  const editor = useTagEditor(() => state)
  const original = { key: 'position', value: 'old' }
  editor.edit(original)
  editor.draft.value.value = 'draft'
  await editor.save()
  assert.equal(editor.failed.value, true)
  assert.equal(editor.draft.value.value, 'draft')
  assert.equal(original.value, 'old')
  fail = false
  await editor.save()
  assert.equal(editor.activeKey.value, '')
  assert.equal(calls.length, 2)
  assert.equal(calls[1].length, 1)
  assert.equal(calls[1][0].key, 'position')
  editor.edit(original)
  editor.draft.value.value = 'discard'
  editor.close()
  editor.edit(original)
  assert.equal(editor.draft.value.value, 'old')
})

test('read-only or busy tags cannot edit, save or remove', async () => {
  let allowed = false, calls = 0
  const state = { savingTags: false, canDeviceAction: () => allowed,
    saveTags: async () => { calls++; return true }, removeTag: async () => { calls++; return true } }
  const editor = useTagEditor(() => state)
  editor.edit({ key: 'x', value: 'old' })
  assert.equal(editor.activeKey.value, '')
  allowed = true
  editor.edit({ key: 'x', value: 'old' })
  state.savingTags = true
  editor.close()
  await editor.save()
  await editor.remove({ key: 'x' })
  assert.equal(editor.activeKey.value, 'x')
  assert.equal(calls, 0)
})

// 挂载真实宿主，首次加载完成后只记录本次标签动作引起的写入和刷新。
async function fixture(t) {
  const calls = [], permission = { allowed: true }
  const f = createDetail(t, {
    device: { thingModelTags: [{ key: 'point', id: 'stored', value: 'old' }] },
    allowed: () => permission.allowed,
    api: {
      saveTags: async (...args) => calls.push(['save', ...args]),
      deleteTag: async (...args) => calls.push(['delete', ...args]),
    },
  })
  await f.state.ready
  const getDevice = f.service.getDevice
  f.service.getDevice = (...args) => { calls.push(['refresh']); return getDevice(...args) }
  f.state.tagEditorOpen.value = true
  return { ...f, calls, permission }
}

test('remove uses the actual device record and never deletes an unfilled definition', async t => {
  const f = await fixture(t)
  assert.equal(await f.state.removeTag({ id: 'missing-definition' }), false)
  assert.equal(f.calls.length, 0)
  assert.equal(await f.state.removeTag({ id: 'point' }), true)
  assert.deepEqual(f.calls, [['delete', 'A', 'stored'], ['refresh']])
  assert.equal(f.state.savingTags.value, false)
})

test('failed delete preserves values and releases busy state', async t => {
  const f = await fixture(t)
  f.api.deleteTag = async () => { throw Error('failed') }
  await assert.rejects(f.state.removeTag({ id: 'point' }), /failed/)
  assert.equal(f.state.device.value.thingModelTags[0].value, 'old')
  assert.equal(f.state.savingTags.value, false)
  assert.equal(f.calls.length, 0)
})

test('permissions and route changes prevent stale mutation completion from refreshing another device', async t => {
  const f = await fixture(t)
  f.permission.allowed = false
  assert.equal(await f.state.removeTag({ id: 'point' }), false)
  assert.equal(f.calls.length, 0)
  f.permission.allowed = true
  const request = Promise.withResolvers()
  f.api.saveTags = () => request.promise
  const pending = f.state.saveTags([{ key: 'point', value: 'new' }])
  f.route.params.id = 'B'
  await nextTick()
  // 路由切换会主动关闭旧编辑器，迟到的保存不得关闭随后打开的编辑器。
  assert.equal(f.state.tagEditorOpen.value, false)
  f.state.tagEditorOpen.value = true
  request.resolve()
  assert.equal(await pending, false)
  assert.equal(f.calls.length, 0)
  assert.equal(f.state.tagEditorOpen.value, true)
  assert.equal(f.state.savingTags.value, false)
})
