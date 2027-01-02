import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const folder = 'views/device/Instance/Import/'
const product = 'pump-pressure'
const template = ['设备ID', '设备名称']
const sheet = {
  header: ['产品标识', '名称', '设备编号', '资产编码'], sheetName: 'test', sheetCount: 1,
  rows: [
    [product, 'A', '00101', '00001'], [product, 'B', '00102', '00002'],
    [product, 'C', '00102', '00003'], [product, 'D', '00104', '00002'],
    ['other', 'E', '00105', '00005'], [], [product, '', '00106', '00006'],
  ],
}
function loadPreview(queryDeviceDirectory) {
  const { load } = runtimeModules({
    '../../../../api/instance': { queryDeviceDirectory },
  })
  const api = load(folder + 'deviceImportPreview.ts')
  const { matchTableColumns } = load('../../jetlinks-web-core/src/components/TablePreviewMapping/mapping.ts')
  const mapping = matchTableColumns(sheet.header, api.deviceImportColumns(template, false))
  const selection = { table: sheet, mapping, fileName: 'private.xlsx' }
  return { ...api, selection }
}

test('映射变化重算整表和来源行，目录只按当前所选列中的 ID 查，未命中不视为可导入', async () => {
  const queries = []
  const { selection, previewDeviceImport, devicePreviewFacts } = loadPreview(async query => {
    queries.push(query.terms)
    const data = [{ id: '00104' }, { id: '00001' }].filter(item => query.terms[0].value.includes(item.id))
    return { success: true, result: { total: data.length, data } }
  })
  const first = await previewDeviceImport(selection, product, 'id')
  const facts = devicePreviewFacts(selection, first)
  assert.deepEqual(queries[0], [{ column: 'id', termType: 'in', value: ['00101', '00102', '00104'] }])
  assert.equal(first.rows[0].identity, '00101')
  assert.equal(facts.headerRow, 1)
  assert.equal(facts.lastSourceRow, 8)
  assert.equal(facts.rowCount, 6)
  assert.equal(facts.rowCountBasis, 'nonblankDataRows')
  assert.equal(facts.issueRowCount, 5)
  assert.equal(facts.issueRows, '#3,#4,#5,#6,#8')
  assert.equal(facts.existingRowCount, 1)
  assert.equal(facts.uncheckedRowCount, 2)
  assert.equal(facts.productCheck, 'compareWithSelectedProductIdOnly')
  assert.equal(facts.notSeenInVisibleDirectoryRows, '#2,#3,#4')
  assert.equal(facts.uncheckedRows, '#6,#8')
  assert.equal(facts.examplesTruncated, false)
  assert.equal(facts.duplicateRows, '#3,#4')
  assert.equal(facts.existingRows, '#5')
  assert.equal(facts.wrongProductRows, '#6')
  assert.equal(facts.missingRows, '#8')
  assert.equal(facts.businessValidated, false)
  assert.equal(facts.importOutcome, 'undetermined')
  assert.equal(facts.duplicateKey, 'identityColumn')
  assert.equal(facts.importStarted, false)
  assert.doesNotMatch(JSON.stringify(facts), /00101|private.xlsx|pump-pressure/)
  const next = { ...selection, mapping: { ...selection.mapping, identity: [3] } }
  const revised = devicePreviewFacts(next, await previewDeviceImport(next, product, 'id'))
  assert.equal(revised.identityColumn, '资产编码')
  assert.equal(revised.issueRows, '#2,#3,#5,#6,#8')
  assert.equal(revised.duplicateRows, '#3,#5')
  assert.equal(revised.existingRows, '#2')
  assert.equal(revised.notSeenInVisibleDirectoryRows, '#3,#4,#5')
  assert.equal(revised.uncheckedRows, '#6,#8')
  assert.equal(revised.wrongProductRows, '#6')
  assert.equal(revised.missingRows, '#8')
})

test('问题行按原始行号去重，行号示例截断不影响计数，目录身份与产品独立核对', async () => {
  const { selection, previewDeviceImport, devicePreviewFacts } = loadPreview(async () =>
    ({ success: true, result: { total: 1, data: [{ id: 'same' }] } }))
  const rows = [
    [product, 'A', 'unseen'], [], ['other', '', 'same'], ['', 'C', 'same'],
    ...Array.from({ length: 21 }, () => [product, 'D', 'same']),
  ]
  const current = { ...selection, table: { ...sheet, rows } }
  const preview = await previewDeviceImport(current, product, 'id')
  const facts = devicePreviewFacts(current, preview)
  assert.equal(facts.rowCount, 24)
  assert.equal(facts.issueRowCount, 23)
  assert.equal(facts.duplicateRowCount, 23)
  assert.equal(facts.existingRowCount, 21)
  assert.equal(facts.examplesTruncated, true)
  assert.equal(facts.issueRows.split(',').length, facts.maxExamplesPerIssue)
  assert.deepEqual(preview.issueLines, Array.from({ length: 23 }, (_, i) => i + 4))
  assert.equal(facts.notSeenInVisibleDirectoryRows, '#2')
  assert.equal(facts.missingRows, '#4,#5')
  assert.equal(facts.wrongProductRows, '#4')
  assert.equal(facts.missingProductRows, '#5')
  assert.equal(facts.uncheckedRows, '#4,#5')
  assert.equal(facts.importOutcome, 'undetermined')
})

test('目录回执缺总数、未取全、越界或重复时只保留确切命中，完整空页仅表示可见范围内未见', async () => {
  const hit = { id: '00104' }
  for (const result of [
    { data: [hit] }, { total: 2, data: [hit] },
    { total: 2, data: [hit, { id: 'other' }] }, { total: 2, data: [hit, hit] },
  ]) {
    const { selection, previewDeviceImport, devicePreviewFacts } = loadPreview(async () => ({ success: true, result }))
    const facts = devicePreviewFacts(selection, await previewDeviceImport(selection, product, 'id'))
    assert.equal(facts.existingRows, '#5')
    assert.equal(facts.notSeenInVisibleDirectoryRows, '')
    assert.equal(facts.uncheckedRows, '#2,#3,#4,#6,#8')
  }
  const { selection, previewDeviceImport, devicePreviewFacts } = loadPreview(async () =>
    ({ success: true, result: { total: 0, data: [] } }))
  const facts = devicePreviewFacts(selection, await previewDeviceImport(selection, product, 'id'))
  assert.equal(facts.notSeenInVisibleDirectoryRows, '#2,#3,#4,#5')
  assert.equal(facts.uncheckedRows, '#6,#8')
  assert.equal(facts.businessValidated, false)
  assert.equal(facts.importOutcome, 'undetermined')
  assert.equal(facts.duplicateKey, 'identityColumn')
})

test('插件、接入身份不能套用设备 ID 查询，模板不明确时不猜身份', async () => {
  let calls = 0
  const { selection, previewDeviceImport, deviceIdentityKind } = loadPreview(() => { calls++ })
  assert.equal(deviceIdentityKind(template, true), undefined)
  assert.equal(deviceIdentityKind(['设备ID', '身份标识', '设备名称'], false), undefined)
  assert.equal(deviceIdentityKind(['设备ID', '设备ID', '设备名称'], false), undefined)
  assert.equal(deviceIdentityKind(['名称'], false), undefined)
  for (const [label, plugin, kind] of [['第三方设备ID', true, 'externalId'], ['身份标识', false, 'identifier']]) {
    assert.equal(deviceIdentityKind([label, '设备名称'], plugin), kind)
    const preview = await previewDeviceImport(selection, product, kind)
    assert.ok(preview.rows.every(row => row.existing === null))
    assert.ok(preview.rows[1].duplicate)
  }
  assert.equal(calls, 0)
})

test('按目录分页上限拆分，撤权不继续取数、旧结果不再成为证据', async () => {
  const sizes = []
  const { selection, previewDeviceImport, deviceImportPreviewProvider } = loadPreview(async query => {
    sizes.push(query.pageSize)
    if (sizes.length > 1) throw new Error('denied')
    return { success: true, result: { data: [{ id: '0000' }] } }
  })
  const records = Array.from({ length: 240 }, (_, i) => [product, 'A', String(i).padStart(4, '0')])
  const preview = await previewDeviceImport({ ...selection, table: { ...sheet, rows: records } }, product, 'id')
  assert.deepEqual(sizes, [100, 100])
  assert.ok(preview.rows.every(row => row.existing === null))
  const provider = deviceImportPreviewProvider('device/Instance', () => ({ previewOnly: true }))
  assert.equal(await provider.getPageFacts({ findCurrentMenu: () => undefined }), undefined)
  assert.equal(await provider.getPageFacts({ findCurrentMenu: () => ({ code: 'other' }) }), undefined)
  assert.deepEqual(await provider.getPageFacts({ findCurrentMenu: code => ({ code }) }), { previewOnly: true })
})

test('模板读取只触发已选产品，切换映射和组织后废弃在途结果，页面回读不重放', async t => {
  const calls = [], templates = []
  const org = vue.reactive({ revision: 0 })
  const productRow = { id: product, accessProvider: 'test' }
  let page
  const { load } = runtimeModules({
    vue,
    'vue-router': { useRoute: () => ({ fullPath: '/devices', name: 'device/Instance' }) },
    '@jetlinks-web-core/store': {
      useAuthStore: () => ({ hasPermission: () => true }),
      useMenuStore: () => ({ hasMenu: () => true }),
      useUserStore: () => ({ userInfo: { id: 'u' }, isCurrentSession: () => true }),
      useOrganizationScopeStore: () => org,
    },
    '@jetlinks-web-core/utils/project-runtime': { getProjectCodeFromLocation: () => 'p' },
    '@jetlinks-web-core/layout/components/AiChat/homeAgentRegistry': {
      homeAgentCapabilityRegistry: { register(provider) { page = provider; return () => { page = undefined } } },
    },
    '@device-manager-ui/api/device': { queryDeviceProductPage_api: async () => ({ data: [productRow] }) },
    '../../../../../api/instance': {
      templateDownload: async (id, ext) => { templates.push([id, ext]); return new Blob([template.join(',')]) },
    },
    '../../../../api/instance': {
      queryDeviceDirectory(_, signal) {
        const task = Promise.withResolvers()
        calls.push({ ...task, signal })
        return task.promise
      },
    },
  })
  const { useDeviceImportPreview } = load(folder + 'hooks/useDeviceImportPreview.ts')
  const { selection } = loadPreview()
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => useDeviceImportPreview(productRow))
  const flush = () => new Promise(resolve => setImmediate(resolve))
  await flush()
  assert.deepEqual(templates, [[product, 'csv']])
  assert.equal(state.columns.value[0].label, '设备ID')
  state.change(selection)
  state.change({ ...selection, mapping: { ...selection.mapping, identity: [3] } })
  assert.equal(calls[0].signal.aborted, true)
  calls[0].resolve({ success: true, result: { data: [{ id: '00104' }] } })
  await flush()
  assert.equal(state.preview.value, undefined)
  calls[1].resolve({ success: true, result: { data: [{ id: '00001' }] } })
  await flush()
  const ctx = { findCurrentMenu: code => ({ code }) }
  const mounted = page
  assert.equal((await mounted.getPageFacts(ctx)).existingRows, '#2')
  assert.equal(calls.length, 2)
  state.change(selection)
  org.revision++
  assert.equal(page, undefined)
  assert.equal(calls[2].signal.aborted, true)
  calls[2].resolve({ success: true, result: { data: [{ id: '00104' }] } })
  await flush()
  assert.equal(state.preview.value, undefined)
  assert.equal(await mounted.getPageFacts(ctx), undefined)
})
