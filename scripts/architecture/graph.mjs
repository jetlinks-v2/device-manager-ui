import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { analyzeSource, apiPath, listSources, normalize } from './source.mjs'
// 固件任务只纳入本次设备选择联动文件，不扩展整个固件业务域。
export const linkedManagementPaths = [
  'views/device/Firmware/Task/Save/index.vue',
  'views/device/Firmware/Task/Save/SelectDevices.vue',
  ...['All.vue', 'DeviceTable.vue', 'Modal.vue', 'Org.vue', 'Self.vue', 'Table.vue', 'index.vue',
    'useFirmwareCandidateDevices.ts', 'useFirmwareDeviceSelectionTable.ts', 'useFirmwareOrganizationDevices.ts', 'useFirmwareSelectionField.ts',
  ].map(file => 'views/device/Firmware/Task/Save/SelectDevices/' + file),
  ...['firmwareDeviceSelection.ts', 'useFirmwareDevicePicker.ts', 'useFirmwareTaskEditor.ts'].map(file => 'views/device/Firmware/Task/Save/' + file),
]
export const defaultPaths = ['views/device/Product/', 'views/device/Instance/', 'views/device/list/', 'views/device/overview/', 'views/device/components/', 'views/device/shared/', 'components/Metadata/', 'components/ThingModelEditor/', 'components/device-detail/', ...linkedManagementPaths]

const entryNames = ['index.ts', 'register.ts', 'baseMenu.ts']
export const layer = file => {
  if (apiPath.test(file)) return 'api'
  if (/\/(hooks|composables)\//.test(file) || /\/use[A-Z][^/]*\.[cm]?[jt]sx?$/.test(file)) return 'hook'
  if (/(^|\/)services?(\/|\.[cm]?[jt]s$)|\.service\.[cm]?[jt]s$/.test(file)) return 'service'
  if (/(^|\/)(utils|constants|types|config)(\/|\.[cm]?[jt]s$)|\.(types|config|utils)\.[cm]?[jt]s$/.test(file)) return 'data'
  if (/\/store\//.test(file)) return 'store'
  if (/\/components\//.test(file) && /\.(vue|[jt]sx)$/.test(file)) return 'component'
  if (/\/(index|Page|BatchPage|detail)\.vue$/.test(file)) return 'page'
  return /\.(vue|[jt]sx)$/.test(file) ? 'component' : 'support'
}

const productAndInstance = ['Product/index.vue', 'Product/Detail/index.vue', 'Instance/index.vue', 'Instance/Detail/index.vue']
const fixedEntries = {
  legacySeven: [...productAndInstance, 'list/unified/index.vue', 'list/components/IotDeviceDetailView.vue', 'components/Metadata/index.vue'],
  routeEntries: [...productAndInstance, 'list/Detail/index.vue', 'list/unified/Page.vue', 'overview/index.vue'],
  dynamicRegistrations: ['list/unified/BatchPage.vue'],
}
const tabMaps = ['Instance/Detail/asyncComponent.ts', 'Product/Detail/asyncComponent.ts']

/** 从入口到叶子逐路径计数，共用子树保留不同父链。只折叠纯转出，不推测条件分支是否可达。 */
function componentDepth(all, file) {
  const result = { paths: 0, aboveFive: 0, actualAboveFive: 0, staticDepth: 0, actualDepth: 0 }
  const active = new Set()
  function visit(record, depth, actual) {
    active.add(record.file)
    const children = [...new Set(record.imports.filter(edge => !edge.typeOnly && !edge.lazy && all.get(edge.target)?.component).map(edge => edge.target))]
    const next = actual + (record.pureReexport ? 0 : 1)
    if (!children.length) {
      result.paths++
      if (depth > 5) result.aboveFive++
      if (next > 5) result.actualAboveFive++
      result.staticDepth = Math.max(result.staticDepth, depth)
      result.actualDepth = Math.max(result.actualDepth, next)
    }
    for (const target of children) if (!active.has(target)) visit(all.get(target), depth + 1, next)
    active.delete(record.file)
  }
  visit(all.get(file), 1, 0)
  return result
}

function businessEntries(all, moduleRoot, paths) {
  const prefix = moduleRoot + 'views/device/'
  const missing = new Set()
  const inScope = file => paths.some(path => file.startsWith(moduleRoot + path))
  const known = path => {
    const file = prefix + path
    if (!inScope(file)) return []
    if (!all.has(file)) { missing.add(file); return [] }
    return [file]
  }
  const entryDepths = {}
  for (const [group, names] of Object.entries(fixedEntries)) {
    entryDepths[group] = names.flatMap(known).map(file => ({ file, ...componentDepth(all, file) }))
  }
  // 注册表包含本次业务目录外的公开能力，只读取其同步深度，不扩大业务规则的治理范围。
  const register = moduleRoot + 'register.ts'
  if (!all.has(register) && defaultPaths.every(path => paths.includes(path))) missing.add(register)
  entryDepths.publicRegistrations = (all.get(register)?.registrations ?? []).flatMap(({ registry, name, paths }) =>
    paths.filter(file => all.get(file)?.component).map(file => ({ registry, name, file, ...componentDepth(all, file) })))
  const dynamicTabs = tabMaps.flatMap(known).flatMap(file => all.get(file).tabs.map(tab => {
    const resolved = all.get(tab.target)?.component
    const depth = resolved ? componentDepth(all, tab.target) : { staticDepth: null, actualDepth: null }
    return { file, ...tab, ...depth, status: resolved ? 'resolved' : 'pending' }
  }))
  const dynamicCoverage = { resolved: 0, manualConfirmed: 0, pending: 0 }
  for (const tab of dynamicTabs) dynamicCoverage[tab.status]++
  return { entryDepths, dynamicTabs, dynamicCoverage, missingEntries: [...missing].sort() }
}

/** 强连通分量只计算同步运行时导入，递归编辑器的懒加载边界单列保留。 */
export function stronglyConnected(records) {
  let sequence = 0
  const numbers = new Map(), low = new Map(), active = new Set(), stack = [], groups = []
  const visit = file => {
    numbers.set(file, ++sequence); low.set(file, sequence); stack.push(file); active.add(file)
    for (const edge of records.get(file).imports.filter(edge => !edge.typeOnly && !edge.lazy && records.has(edge.target))) {
      const target = edge.target
      if (!numbers.has(target)) { visit(target); low.set(file, Math.min(low.get(file), low.get(target))) }
      else if (active.has(target)) low.set(file, Math.min(low.get(file), numbers.get(target)))
    }
    if (low.get(file) === numbers.get(file)) {
      const members = []
      let member
      do { member = stack.pop(); active.delete(member); members.push(member) } while (member !== file)
      if (members.length > 1 || records.get(file).imports.some(edge => !edge.typeOnly && !edge.lazy && edge.target === file)) groups.push(members.sort())
    }
  }
  for (const file of records.keys()) if (!numbers.has(file)) visit(file)
  return groups.sort((a, b) => a[0].localeCompare(b[0]))
}

/** 治理范围从真实产品/设备目录及其本模块依赖闭包确定，路由和注册单独保留入口证据。 */
export function scanArchitecture({ root, moduleName = 'device-manager-ui', paths = defaultPaths }) {
  const moduleRoot = `modules/${moduleName}/`, all = new Map()
  const files = listSources(root, moduleRoot)
  for (const file of files) all.set(file, analyzeSource(root, file, moduleName))
  const selected = new Set(files.filter(file => paths.some(path => file.startsWith(moduleRoot + path))))
  for (const file of files) if (/^(hooks\/use(Product|Device)|components\/(DeviceProductPicker|DeviceTraceObservation|IotDeviceScopeCell|IotDeviceStatusPill|IotDeviceWorkbenchView)\.vue|utils\/managementRecords)/.test(file.slice(moduleRoot.length))) selected.add(file)
  const queue = [...selected]
  for (const file of queue) for (const edge of all.get(file).imports) if (all.has(edge.target) && !selected.has(edge.target) && !entryNames.includes(edge.target.slice(moduleRoot.length))) { selected.add(edge.target); queue.push(edge.target) }
  const records = new Map([...all].filter(([file]) => selected.has(file)))
  const consumers = new Map([...records.keys()].map(file => [file, []]))
  const externalConsumers = []
  for (const [file, record] of all) for (const edge of record.imports) if (consumers.has(edge.target)) consumers.get(edge.target).push({ file, line: edge.line, lazy: edge.lazy, typeOnly: edge.typeOnly })
  const publicUses = new Map(), corePrefix = 'jetlinks-web-core/src/components/'
  const addPublic = (name, from, mode) => { const key = `${mode}:${name}`; const use = publicUses.get(key) || { name, mode, consumers: [] }; use.consumers.push(from); publicUses.set(key, use) }
  // 复用第二阶段全局名的事实源；普通模板标签与具名导入分开统计，避免假定它们语义等价。
  const hostPath = 'jetlinks-web-core/src/components/hostGlobals.ts', globalNames = new Set()
  if (existsSync(join(root, hostPath))) {
    for (const name of analyzeSource(root, hostPath, moduleName).globals) globalNames.add(normalize(name))
  }
  for (const [file, record] of records) {
    const entry = all.get(moduleRoot + 'index.ts')
    record.entryPoints = [
      ...(entry?.globs.some(item => item.pattern === './views/**/index.vue') && /\/views\/.*\/index\.vue$/.test(file) ? ['index.ts import.meta.glob → ' + file.slice(moduleRoot.length + 6).replace('/index.vue', '')] : []),
      ...(entry?.routeAliases.filter(item => item.target === file).map(item => 'index.ts alias → ' + item.code) || []),
    ]
    record.layer = layer(file); record.consumers = consumers.get(file)
    record.publicReuse = []
    for (const edge of record.imports.filter(edge => edge.target?.startsWith(corePrefix) || /^@jetlinks-web\/(components|hooks|utils)(\/|$)/.test(edge.specifier))) {
      if (edge.typeOnly) continue
      const names = edge.names.map(name => name.imported === 'default' ? edge.specifier : name.imported)
      for (const name of names) { record.publicReuse.push(name); addPublic(name, file, 'import') }
    }
    for (const tag of new Set(record.tags)) if (globalNames.has(normalize(tag))) { record.publicReuse.push(tag); addPublic(tag, file, 'global') }
  }
  // 其它模块和 core 反向引用只读扫描，帮助保留兼容入口。
  const otherSources = listSources(root, 'modules').concat(listSources(root, 'jetlinks-web-core/src')).filter(file => !file.startsWith(moduleRoot))
  for (const file of otherSources) {
    const text = readFileSync(join(root, file), 'utf8')
    if (!text.includes(`@${moduleName}/`) && !text.includes(`/modules/${moduleName}/`) && !text.includes(`../${moduleName}/`)) continue
    const record = analyzeSource(root, file, moduleName)
    for (const edge of record.imports) if (selected.has(edge.target)) {
      const consumer = { file, target: edge.target, specifier: edge.specifier, typeOnly: edge.typeOnly, lazy: edge.lazy, line: edge.line }
      externalConsumers.push(consumer); consumers.get(edge.target).push(consumer)
    }
  }
  const entries = entryNames.filter(file => all.has(moduleRoot + file)).map(file => all.get(moduleRoot + file))
  const cycles = stronglyConnected(records)
  const hookCycles = cycles.filter(group => group.some(file => records.get(file).layer === 'hook'))
  const similarities = []
  const shapes = new Map()
  for (const record of records.values()) if (record.templateShape.split('|').length >= 8) {
    const matches = shapes.get(record.templateShape) || []; matches.push(record.file); shapes.set(record.templateShape, matches)
  }
  for (const matches of shapes.values()) if (matches.length > 1) similarities.push({ kind: 'template-structure', files: matches })
  const candidates = [...records.values()].filter(record => record.component && record.templateShape.split('|').length >= 20)
  const shingles = record => { const words = record.templateShape.split('|'); return new Set(words.slice(0, -3).map((_word, index) => words.slice(index, index + 4).join('|'))) }
  for (let left = 0; left < candidates.length; left++) for (let right = left + 1; right < candidates.length; right++) {
    const a = candidates[left], b = candidates[right]
    if (a.templateShape === b.templateShape || Math.min(a.tags.length, b.tags.length) / Math.max(a.tags.length, b.tags.length) < 0.9) continue
    const first = shingles(a), second = shingles(b)
    if (Math.min(first.size, second.size) < 12) continue
    const intersection = [...first].filter(token => second.has(token)).length
    const similarity = intersection / (first.size + second.size - intersection)
    if (similarity >= 0.9) similarities.push({ kind: 'similar-template-structure', score: Math.round(similarity * 100), files: [a.file, b.file] })
  }
  // 导入相同依赖且调用相同函数并不能证明职责相同，仍作为人工候选。
  const hooks = new Map()
  for (const record of records.values()) if (!record.component && record.calls.length >= 2) {
    const key = record.calls.map(call => call.name).sort().join('|') + ':' + record.imports.filter(edge => edge.api).map(edge => edge.specifier).sort().join('|')
    const matches = hooks.get(key) || []; matches.push(record.file); hooks.set(key, matches)
  }
  for (const matches of hooks.values()) if (matches.length > 1) similarities.push({ kind: 'request-shape', files: matches })
  return { root, moduleName, moduleRoot, paths, records, all, entries, cycles, hookCycles, externalConsumers, publicUses: [...publicUses.values()], similarities,
    ...businessEntries(all, moduleRoot, paths) }
}

/** 展开公开入口的星号导出，核验兼容名称时保留类型与值符号，不把 * 当成完整性证明。 */
export function publicExportNames(state, file, visited = new Set()) {
  if (!file || visited.has(file)) return []
  visited.add(file)
  const record = state.all.get(file) || (existsSync(join(state.root, file)) ? analyzeSource(state.root, file, state.moduleName) : undefined)
  if (!record) return []
  const names = new Set(file.endsWith('.vue') ? ['default'] : [])
  for (const item of record.exports) {
    if (item.name === '*') { for (const name of publicExportNames(state, item.target, visited)) if (name !== 'default') names.add(name) }
    else names.add(item.name)
  }
  return [...names].sort()
}
