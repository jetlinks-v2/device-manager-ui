import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const workspace = await readFile(new URL('../views/device/list/components/device-detail/IotDeviceAlarmWorkspace.vue', import.meta.url), 'utf8')

test('device-detail alarm records keep the filter fixed and card table in the remaining scroll area', () => {
  assert.match(workspace, /<section class="device-alarm-workspace__records">\s*<div class="device-alarm-workspace__record-filter">\s*<ConditionFilter/)
  assert.match(workspace, /class="device-alarm-workspace__record-table" mode="CARD"/)
  assert.match(workspace, /\.device-alarm-workspace__records \{ overflow: hidden; \}/)
  assert.match(workspace, /\.device-alarm-workspace__record-filter \{ flex: none; min-width: 0; \}/)
  assert.match(workspace, /\.device-alarm-workspace__record-table \{ flex: 1 1 0; height: 0; min-height: 0; \}/)
  assert.match(workspace, /\.device-alarm-workspace__record-table :deep\(\.alarm-record-card\) \{ width: 100%; \}/)
})
