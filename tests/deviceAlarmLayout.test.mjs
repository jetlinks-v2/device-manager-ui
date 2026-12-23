import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { alarmFixture } from './helpers/alarmWorkspaceMount.mjs'

const workspace = await readFile(new URL('../views/device/list/components/device-detail/IotDeviceAlarmWorkspace.vue', import.meta.url), 'utf8')

test('device-detail alarm records keep the filter fixed and card table in the remaining scroll area', async t => {
  const f = alarmFixture(t)
  f.mount('list/components/device-detail/IotDeviceAlarmWorkspace.vue', { device: { id: 'd1', productKey: 'p1' } })
  await flush()
  const records = f.byClass('device-alarm-workspace__records')[0]
  const filter = f.byClass('device-alarm-workspace__record-filter')[0]
  assert.equal(filter.parent === records, true)
  assert.equal(filter.children[0].type, 'filter')
  assert.equal(f.byClass('device-alarm-workspace__record-table')[0].props.mode, 'CARD')
  assert.match(workspace, /\.device-alarm-workspace__records \{ overflow: hidden; \}/)
  assert.match(workspace, /\.device-alarm-workspace__record-filter \{ flex: none; min-width: 0; \}/)
  assert.match(workspace, /\.device-alarm-workspace__record-table \{ flex: 1 1 0; height: 0; min-height: 0; \}/)
  assert.match(workspace, /\.device-alarm-workspace__record-table :deep\(\.alarm-record-card\) \{ width: 100%; \}/)
})
