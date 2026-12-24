import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const areaOptionsPath = new URL('../views/device/list/hooks/iotAreaTreeOptions.ts', import.meta.url)
const filterPath = new URL('../views/device/list/hooks/useIotDeviceAssetFilters.ts', import.meta.url)
const scopeCountsPath = new URL('../views/device/list/hooks/useIotDeviceScopeCounts.ts', import.meta.url)
const spaceAreaApiPath = new URL('../api/spaceArea.ts', import.meta.url)
const deviceScopePath = new URL('../deviceScope.ts', import.meta.url)

const areaOptionsSource = await readFile(areaOptionsPath, 'utf8')
const filterSource = await readFile(filterPath, 'utf8')
const scopeCountsSource = await readFile(scopeCountsPath, 'utf8')
const spaceAreaApiSource = await readFile(spaceAreaApiPath, 'utf8')
const deviceScopeSource = await readFile(deviceScopePath, 'utf8')

function loadModule(source = areaOptionsSource) {
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText
  const module = { exports: {} }
  new Function('exports', 'module', compiled)(module.exports, module)
  return module.exports
}

function createArea(id, parentId, canBindAsset) {
  return {
    id,
    projectId: 'project-1',
    parentId,
    name: id,
    type: 'site',
    canBindAsset,
    code: id,
    aliases: [],
    sortOrder: 0,
    description: '',
    planMode: 'own',
  }
}

test('known device bindings supplement a permission-filtered area tree without becoming bind targets', () => {
  const { mergeDeviceBoundAreas, isSelectableDeviceArea } = loadModule()
  const visibleAreas = [
    createArea('root', undefined),
    createArea('building', 'root'),
    createArea('floor', 'building'),
    createArea('visible-target', 'floor'),
  ]

  const areas = mergeDeviceBoundAreas(visibleAreas, [{ areaId: 'hidden-area', area: '不可见区域' }], 'project-1')
  const hiddenArea = areas.find((area) => area.id === 'hidden-area')

  assert.equal(hiddenArea?.name, '不可见区域')
  assert.equal(hiddenArea?.boundOnly, true)
  assert.equal(isSelectableDeviceArea(areas, 'visible-target'), true)
  assert.equal(isSelectableDeviceArea(areas, 'hidden-area'), false)
})

test('unbound-device queries do not depend on the caller visible area IDs', () => {
  const { buildDeviceScopeTerms, IOT_UNBOUND_AREA_SCOPE_ID } = runtimeModules().load('views/device/list/hooks/iotDeviceScopeTerms.ts')
  for (const visible of [[], ['visible'], ['one', 'two']]) {
    assert.deepEqual(buildDeviceScopeTerms('area', IOT_UNBOUND_AREA_SCOPE_ID, [], visible), [
      { column: 'id', termType: 'space-bind$any$not', value: '__any_space_binding__' },
    ])
  }
  assert.match(filterSource, /terms.push\(\.\.\.buildDeviceScopeTerms\(/)
  assert.match(scopeCountsSource, /buildDeviceScopeTerms\('area', IOT_UNBOUND_AREA_SCOPE_ID,/)
  assert.match(deviceScopeSource, /return buildDeviceScopeTerms\(scopeType.value, id,/)
  assert.doesNotMatch(deviceScopeSource, /space-bind\$not\$device/)
})

test('the scope tree reads binding IDs from the device-binding endpoint instead of display extensions', () => {
  assert.match(filterSource, /queryDeviceSpaceAreaBindings_api\(deviceIds\)/)
  assert.match(filterSource, /mergeVisibleDeviceAreaBindings\(bindings, fallbackBindings\)/)
  assert.match(filterSource, /fallbackVisibleDeviceAreaBindings\(rows\)/)
  assert.match(filterSource, /mergeDeviceBoundAreas\([\s\S]*visibleDeviceAreaBindings\.value/)
  assert.match(deviceScopeSource, /mergeDeviceBoundAreas\([\s\S]*visibleDeviceAreaBindings\.value/)
  assert.match(deviceScopeSource, /watch\(deviceRows,[\s\S]*visibleDeviceAreaBindings\.value/)
})

test('device area writes use the common relation endpoint', () => {
  assert.match(spaceAreaApiSource, /bindDevicesSpaceArea_api/)
  assert.match(spaceAreaApiSource, /relationObjectsApi\.change/)
  assert.doesNotMatch(spaceAreaApiSource, /space\/bind\/_bind/)
  assert.doesNotMatch(spaceAreaApiSource, /space\/bind\/_set/)
})

test('visible spaces at every depth default to selectable without capability metadata', () => {
  const { buildAreaTreeData, isSelectableDeviceArea } = loadModule()
  const areas = Array.from({ length: 6 }, (_, index) => createArea(
    `area-${index + 1}`,
    index ? `area-${index}` : undefined,
  ))
  areas.push(createArea('orphan', 'unreadable-parent'))

  for (const area of areas) assert.equal(isSelectableDeviceArea(areas, area.id), true, area.id)
  const visit = (nodes) => nodes.forEach(node => {
    assert.equal(node.disabled, false, node.value)
    assert.equal(node.selectable, true, node.value)
    visit(node.children || [])
  })
  visit(buildAreaTreeData(areas))
})

test('each space capability is independent and bound-only or unknown spaces remain unavailable', () => {
  const { buildAreaTreeData, isSelectableDeviceArea, mergeDeviceBoundAreas } = loadModule()
  const areas = mergeDeviceBoundAreas([
    createArea('allowed', undefined, true),
    createArea('denied', 'allowed', false),
    createArea('default-open', 'denied'),
  ], [{ areaId: 'hidden', area: '不可见空间' }])
  // 补齐节点的展示数据即使带有能力标记，也不能变成新的绑定目标。
  areas.find(area => area.id === 'hidden').canBindAsset = true

  for (const id of ['allowed', 'default-open']) assert.equal(isSelectableDeviceArea(areas, id), true)
  for (const id of ['denied', 'hidden', 'missing']) assert.equal(isSelectableDeviceArea(areas, id), false)
  const nodes = buildAreaTreeData(areas)
  assert.equal(nodes.find(node => node.value === 'hidden').disabled, true)
  const denied = nodes.find(node => node.value === 'allowed').children[0]
  assert.equal(denied.disabled, true)
  assert.equal(denied.children[0].selectable, true)
})

function loadSpaceAreaApi(request) {
  const compiled = ts.transpileModule(spaceAreaApiSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', compiled)(id => {
    if (id === '@jetlinks-web-core/api/relation-objects') return { relationObjectsApi: { change: request.change } }
    assert.equal(id, '@jetlinks-web/core')
    return { request }
  }, module, module.exports)
  return module.exports
}

test('device edits append, explicit moves compare positions and channel parents are never whole devices', async () => {
  const writes = []
  const api = loadSpaceAreaApi({
    get: async () => ({ result: true }),
    change: async body => { writes.push(body) },
    post: async url => {
      if (url === '/space/bind/_query') return {result: [
        {assetId:'D',spaceId:'A'}, {assetId:'D',spaceId:'B'}, {assetId:'E',spaceId:'Q'},
      ]}
      assert.equal(url, '/space/data-bind/_query/no-paging')
      return {result: [
        {spaceId:'A', deviceId:'D', objectType:'device'},
        {spaceId:'A', deviceId:'F', objectType:'managed-object'},
        {spaceId:'A', deviceId:'C', channelRecordId:'channel'},
        {spaceId:'A', deviceId:'M', objectType:'mediaChannel'},
      ]}
    },
  })
  assert.deepEqual(await api.querySpaceAreaDeviceIds_api(['A']), ['D'])
  await api.bindDevicesSpaceArea_api('C', ['D', 'D'])
  await api.bindDevicesSpaceArea_api('C', ['D', 'E'], true)
  assert.deepEqual(writes[0], {subjectType:'device',relationId:'contains',relatedType:'space',reverse:true,
    operation:'bind',items:[{subjectId:'D',relatedIds:['C']}]})
  assert.equal(writes[1].operation, 'transfer')
  assert.deepEqual(writes[1].items, [
    {subjectId:'D',relatedIds:['C'],expectedRelatedIds:['A','B']},
    {subjectId:'E',relatedIds:['C'],expectedRelatedIds:['Q']},
  ])
})

test('space queries default open, preserve explicit flags and do not request deprecated type settings', async () => {
  const calls = []
  const api = loadSpaceAreaApi({
    get: async () => ({ result: true }),
    post: async (url) => {
      calls.push(url)
      if (url === '/space/type/_query/no-paging') {
        return { result: [{ id: 'old-type', others: { canBindAsset: false } }] }
      }
      assert.equal(url, '/space/_query/tree')
      return { result: [{ id: 'root', children: [
        { id: 'historical', parentId: 'root', spaceTypeId: 'old-type' },
        { id: 'allowed', parentId: 'root', canBindAsset: true },
        { id: 'denied', parentId: 'root', canBindAsset: false },
        { id: 'string-allowed', parentId: 'root', canBindAsset: 'true' },
        { id: 'string-denied', parentId: 'root', canBindAsset: 'false' },
      ] }] }
    },
  })
  const settings = await api.queryProjectSpaceAreaSettings_api('project-1')
  assert.deepEqual(settings.areas.map(area => [area.id, area.canBindAsset]), [
    ['root', true], ['historical', true], ['allowed', true], ['denied', false],
    ['string-allowed', true], ['string-denied', false],
  ])
  assert.ok(settings.areas.every(area => area.projectId === 'project-1'))
  assert.equal(settings.areas.find(area => area.id === 'historical').parentId, 'root')
  assert.deepEqual(calls, ['/space/_query/tree'])
})
