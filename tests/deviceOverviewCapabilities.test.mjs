import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, effectScope, nextTick, ref } from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'
const flush = async () => { await nextTick(); await new Promise(setImmediate) }

test('capability reads bind current device and scope, reject late models and leave previews isolated', async t => {
  const pending = []
  const { useDeviceOverviewCapabilities } = runtimeModules({
    '@jetlinks-web-core/data-capability/request': { useDataCapabilityRequest: () => undefined },
    '@jetlinks-web-core/object-capability/api': { objectCapabilitiesApi: () => ({ models: (type, id, signal) => new Promise(resolve => pending.push({ type, id, signal, resolve })) }) },
  }).load('components/DeviceOverview/useDeviceOverviewCapabilities.ts')
  const device = ref('one'), scope = ref('first'), preview = ref(false), rows = ref([{ identifier: 'reading', dataType: 'double', rawValue: 0 }])
  const owner = effectScope(); t.after(() => owner.stop())
  const actual = owner.run(() => useDeviceOverviewCapabilities(device, scope, preview, computed(() => rows.value)))
  scope.value = 'next'; await flush()
  assert.equal(pending[0].signal.aborted, true)
  const access = { operations: [{ id: 'MIN' }] }
  pending[0].resolve([{ providerId: 'device-data', metadata: { properties: [{ id: 'reading', expands: { dataAccess: { operations: [{ id: 'LAST' }] } } }] } }])
  pending[1].resolve([{ providerId: 'other', metadata: { properties: [] } }, { providerId: 'device-data', metadata: { properties: [{ id: 'reading', expands: { dataAccess: access } }] } }]); await flush()
  assert.deepEqual(actual.value[0].expands.dataAccess, access)
  assert.equal(actual.value[0].rawValue, 0)
  rows.value = [{ ...rows.value[0], rawValue: 1 }]; await flush()
  assert.equal(pending.length, 2, 'live values do not reload capabilities')
  preview.value = true; await flush()
  assert.equal(actual.value[0].expands, undefined)
  device.value = 'two'; await flush(); assert.equal(pending.length, 2)
  preview.value = false; await flush()
  pending[2].resolve([]); await flush()
  assert.equal(actual.value[0].expands.dataAccess, null, 'missing source cannot retain old device capability')
})
