import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue'
import { transform } from 'esbuild'
import { loadMetricTestModule } from './metricTestModule.mjs'

// 执行宿主实际的局部状态段，覆盖 Vue watcher 的调度与返回引用消费，而非复制状态算法。
async function localState(path, start, end, names, args, result) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const from = source.indexOf(start)
  const until = source.indexOf(end, from)
  assert.ok(from >= 0 && until > from)
  const { code } = await transform(source.slice(from, until), { loader: 'ts' })
  return new Function(...names, `${code}; return ${result}`)(...args)
}
const runtime = { ref, computed, shallowRef, watch }

test('group metrics stay available while business links only select devices in an authorized group', async () => {
  const menus = new Set(), permissions = new Set()
  globalThis.__groupMetricBoundary = {
    menu: { hasMenu: code => menus.has(code), getMenu: code => menus.has(code) ? { routeName: `project/${code}` } : undefined },
    auth: { hasPermission: codes => (Array.isArray(codes) ? codes : [codes]).some(code => permissions.has(code)) },
  }
  const { default: dimensions } = await loadMetricTestModule('../metricDimensions.ts', {
    '@jetlinks-web-core/locales': 'export default {global:{t:key=>key}}',
    '@jetlinks-web-core/store': 'export const useMenuStore=()=>globalThis.__groupMetricBoundary.menu;export const useAuthStore=()=>globalThis.__groupMetricBoundary.auth',
    '@rule-engine-manager-ui/metric': 'export const useMetricSourceAdapter=()=>({pickSource:async()=>undefined})',
    './api/metricNavigation': 'export const queryMetricGroupTree=async()=>({data:[],total:0});export const queryMetricOwnerPage=async()=>({data:[],total:0});export const resolveMetricObjects=async()=>[]',
  })
  for (const code of ['device/Instance', 'iot-user/device/list', 'iot-user-device-list']) {
    menus.add(code); permissions.add(`${code}:view`)
    assert.equal(dimensions.deviceGroup.available(), true, 'group metrics remain available in their workspace')
    assert.deepEqual(dimensions.deviceGroup.toBusiness({ ownerId: 'group-1', label: '一层' }), {
      name: `project/${code}`, query: { scopeType: 'group', scopeId: 'group-1' },
    })
    permissions.clear()
    assert.equal(dimensions.deviceGroup.toBusiness({ ownerId: 'group-1', label: '一层' }), undefined)
    menus.clear()
  }
  delete globalThis.__groupMetricBoundary
})

test('space region switch keeps metric tab and late explicit return restores once', async () => {
  const props = reactive({ region: { areaId: 'space-1' } })
  const route = reactive({ query: {} })
  const events = []
  const host = await localState('../../jetlinks-space-ui/views/space/Situation/components/SituationRegionDetail.vue', 'const activeTab =', '</script>',
    [...Object.keys(runtime), 'props', 'useRoute', 'emit'],
    [...Object.values(runtime), props, () => route, (...event) => events.push(event)], '{ activeTab }')
  assert.equal(host.activeTab.value, 'info')
  host.activeTab.value = 'metrics'; await nextTick()
  props.region = { areaId: 'space-2' }; await nextTick()
  assert.equal(host.activeTab.value, 'metrics')
  assert.deepEqual(events.at(-1), ['metrics-view-change', { areaId: 'space-2', active: true }])
  route.query = { metricOwnerType: 'space', metricOwnerId: 'space-3', metricView: 'metrics', metricConfigId: 'second', metricOutputId: 'peak' }
  host.activeTab.value = 'info'; await nextTick()
  props.region = { areaId: 'space-3' }; await nextTick()
  assert.equal(host.activeTab.value, 'metrics')
  host.activeTab.value = 'info'; await nextTick()
  props.region = { areaId: 'space-2' }; await nextTick()
  props.region = { areaId: 'space-3' }; await nextTick()
  assert.equal(host.activeTab.value, 'info')
})

test('space expanded workspace follows current region, visibility and detail kind', async () => {
  const props = reactive({ open: true, selectedRegion: { areaId: 'space-1' }, selectedAsset: null, selectedEvent: null })
  const events = []
  const host = await localState('../../jetlinks-space-ui/views/space/Situation/components/SituationDetailDrawer.vue', 'const regionMetricView =', 'const { t } =',
    [...Object.keys(runtime), 'props', 'emit'], [...Object.values(runtime), props, (...event) => events.push(event)], '{ regionMetricView }')
  const active = () => events.at(-1)?.[1]
  assert.equal(active(), false)
  host.regionMetricView.value = { areaId: 'space-1', active: true }; await nextTick()
  assert.equal(active(), true)
  props.selectedRegion = { areaId: 'space-2' }; await nextTick()
  assert.equal(active(), false)
  host.regionMetricView.value = { areaId: 'space-1', active: true }; await nextTick()
  assert.equal(active(), false)
  host.regionMetricView.value = { areaId: 'space-2', active: true }; await nextTick()
  assert.equal(active(), true)
  props.selectedAsset = { id: 'asset-1' }; await nextTick(); assert.equal(active(), false)
  props.selectedAsset = null; props.selectedEvent = { id: 'event-1' }; await nextTick(); assert.equal(active(), false)
  props.selectedEvent = null; await nextTick(); assert.equal(active(), true)
  props.open = false; await nextTick(); assert.equal(active(), false)
  props.open = true; host.regionMetricView.value = { areaId: 'space-2', active: false }; await nextTick(); assert.equal(active(), false)
})
