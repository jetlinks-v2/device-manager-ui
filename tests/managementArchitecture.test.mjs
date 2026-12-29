import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { analyzeSource } from '../scripts/architecture/source.mjs'
import { scanArchitecture, stronglyConnected } from '../scripts/architecture/graph.mjs'
import { createReport, renderInventory } from '../scripts/architecture/report.mjs'
import { compareArchitecture, inspectDocumentLinks } from '../scripts/architecture/rules.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'device-architecture-'))
  const write = (file, source) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), source) }
  const prefix = 'modules/device-manager-ui/'
  for (const file of ['index.ts', 'components/Metadata/index.ts', 'components/ThingModelEditor/index.ts']) write(prefix + file, 'export const Existing = true')
  const device = prefix + 'views/device/'
  for (const file of ['Product/index.vue', 'Product/Detail/index.vue', 'Instance/index.vue', 'Instance/Detail/index.vue',
    'list/unified/index.vue', 'list/components/IotDeviceDetailView.vue', 'components/Metadata/index.vue',
    'list/Detail/index.vue', 'list/unified/Page.vue', 'overview/index.vue', 'list/unified/BatchPage.vue']) {
    write(device + file, '<template><main /></template>')
  }
  write(prefix + 'register.ts', 'export default {}')
  for (const folder of ['Product', 'Instance']) write(device + folder + '/Detail/asyncComponent.ts', 'export const tabs = {}')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return { root, write, prefix, device, scan: () => createReport(scanArchitecture({ root })) }
}

test('AST identifies aliased API calls, explicit type imports, any and actual bypass comments', t => {
  const f = fixture(t)
  f.write(f.prefix + 'api/product.ts', 'export const read = () => 1; export interface Product { id: string }')
  const path = f.prefix + 'views/device/Product/index.vue'
  f.write(path, `<script setup lang="ts">
import { read as load } from '../../../api/product'
import type { Product } from '../../../api/product'
const value: any = load()
const text = '@ts-ignore is ordinary data'
// @ts-ignore
const row: Product = value
</script><template><SectionCard><span>{{ row.id }}</span></SectionCard></template>`)
  const source = analyzeSource(f.root, path, 'device-manager-ui')
  assert.equal(source.imports.filter(edge => edge.api && !edge.typeOnly).length, 1)
  assert.equal(source.imports.filter(edge => edge.api && edge.typeOnly).length, 1)
  assert.deepEqual(source.calls.map(call => call.name), ['load'])
  assert.equal(source.any, 1)
  assert.deepEqual(source.bypasses.map(item => item.token), ['@ts-ignore'])
  assert.deepEqual(source.tags, ['SectionCard', 'span'])
  const report = f.scan()
  assert.equal(report.metrics.componentApiCalls, 1)
  assert.ok(report.issues.some(issue => issue.code === 'component-api-import'))
  assert.ok(report.issues.some(issue => issue.code === 'type-or-lint-bypass'))
})

test('scope follows actual shared dependencies and preserves cross-module consumer evidence', t => {
  const f = fixture(t)
  f.write(f.prefix + 'views/device/Product/index.vue', '<script setup lang="ts">import { name } from "../../../utils/labels"</script><template>{{name}}</template>')
  f.write(f.prefix + 'utils/labels.ts', 'export const name = "Product"')
  f.write('modules/another-ui/views/index.ts', 'export { name } from "@device-manager-ui/utils/labels"')
  const report = f.scan()
  assert.ok(report.files.some(record => record.file.endsWith('/utils/labels.ts')))
  assert.equal(report.externalConsumers.length, 1)
  assert.equal(report.externalConsumers[0].file, 'modules/another-ui/views/index.ts')
})

test('cycle detection separates synchronous loops from lazy recursion and type-only edges', () => {
  const record = imports => ({ imports })
  const edge = (target, options = {}) => ({ target, lazy: false, typeOnly: false, ...options })
  const records = new Map([['a', record([edge('b')])], ['b', record([edge('a')])]])
  assert.deepEqual(stronglyConnected(records), [['a', 'b']])
  records.get('b').imports[0].lazy = true
  assert.deepEqual(stronglyConnected(records), [])
  records.get('b').imports[0] = edge('a', { typeOnly: true })
  assert.deepEqual(stronglyConnected(records), [])
})

test('registration conflicts and missing compatibility exports are definite failures', t => {
  const f = fixture(t)
  f.write(f.prefix + 'register.ts', `import {defineAsyncComponent} from 'vue'; export default { components: {
  Same: defineAsyncComponent(() => import('./views/device/Product/index.vue')),
  Same: defineAsyncComponent(() => import('./views/device/Instance/index.vue')),
  Missing: defineAsyncComponent(() => import('./missing.vue')),
} }`)
  f.write(f.prefix + 'views/device/Product/index.vue', '<template><span /></template>')
  f.write(f.prefix + 'views/device/Instance/index.vue', '<template><span /></template>')
  const baseline = f.scan()
  assert.ok(baseline.issues.some(issue => issue.code === 'conflicting-registration'))
  assert.ok(baseline.issues.some(issue => issue.code === 'missing-registration-source'))
  f.write(f.prefix + 'components/Metadata/index.ts', 'export const Replacement = true')
  const comparison = compareArchitecture(f.scan(), baseline)
  assert.ok(comparison.regressions.some(issue => issue.code === 'removed-public-export' && issue.detail === 'Existing'))
})

test('retiring component-lines preserves Info without claiming resolutions or hiding API and type growth', t => {
  const f = fixture(t)
  const page = f.prefix + 'views/device/Product/index.vue'
  f.write(page, '<template><span /></template>\n' + '\n'.repeat(301))
  const baseline = f.scan()
  assert.equal(baseline.metrics.componentsAbove300, 1)
  assert.equal(baseline.metrics.definiteIssues, 0)
  assert.match(renderInventory(scanArchitecture({ root: f.root }), baseline), /componentsAbove300 仅为 Info/)
  baseline.issues.push({ severity: 'error', code: 'component-lines', file: page, detail: '302 > 300' })
  assert.equal(compareArchitecture(f.scan(), baseline).regressions.length, 0)
  f.write(f.prefix + 'api/product.ts', 'export const read=()=>1')
  f.write(page, '<script setup lang="ts">import {read} from "../../../api/product";const a:any=read()</script><template><span /></template>')
  const current = f.scan(), comparison = compareArchitecture(current, baseline)
  assert.deepEqual(comparison.resolved, [])
  assert.ok(comparison.regressions.some(issue => issue.code === 'component-api-import'))
  assert.ok(comparison.regressions.some(issue => issue.code === 'any-growth'))
})

test('document checks resolve local source links and report missing paths without external fetches', t => {
  const f = fixture(t)
  f.write(f.prefix + 'docs/check.md', '[Public](../index.ts)\n[Missing](../does-not-exist.ts)\n[Remote](https://example.org/a)\n```md\n[Example](missing.ts)\n```')
  const issues = inspectDocumentLinks(f.root, [f.prefix + 'docs/check.md'])
  assert.equal(issues.length, 1)
  assert.equal(issues[0].detail, '../does-not-exist.ts')
})

test('DOM template parsing accepts void tags and public star exports retain every compatibility name', async t => {
  const f = fixture(t)
  f.write(f.prefix + 'views/device/Product/index.vue', '<template><input><img src="test.png"><br></template>')
  f.write(f.prefix + 'components/Metadata/exports.ts', 'export const One = 1; export const Two = 2')
  f.write(f.prefix + 'components/Metadata/index.ts', 'export * from "./exports"')
  const baseline = f.scan()
  assert.equal(baseline.issues.filter(issue => issue.code === 'source-parse').length, 0)
  assert.deepEqual(baseline.publicExports[f.prefix + 'components/Metadata/index.ts'], ['One', 'Two'])
  f.write(f.prefix + 'components/Metadata/exports.ts', 'export const One = 1')
  assert.ok(compareArchitecture(f.scan(), baseline).regressions.some(issue => issue.code === 'removed-public-export' && issue.detail === 'Two'))
  const { auditManagement } = await import('../scripts/audit-management.mjs')
  const { compactBaseline } = await import('../scripts/architecture/report.mjs')
  f.write('before.json', JSON.stringify(compactBaseline(baseline)))
  const report = auditManagement({ root: f.root, baseline: join(f.root, 'before.json') })
  assert.equal(report.comparison.anyChanges.length, 0)
  assert.ok(report.comparison.regressions.some(issue => issue.code === 'removed-public-export'))
  assert.ok(report.files.every(record => !record.contracts?.declarations))
})

test('template code generation catches conditional slot failures before a production build', t => {
  const f = fixture(t)
  f.write(f.prefix + 'views/device/Product/index.vue', '<template><SomeButton><template v-if="enabled" #icon><span /></template><template v-else><span /></template></SomeButton></template>')
  assert.ok(f.scan().issues.some(issue => issue.code === 'source-parse' && /Codegen/.test(issue.detail)))
})

test('entry groups preserve the seven historical roots and separate route, public and dynamic registrations', t => {
  const { root, prefix, device, write, scan } = fixture(t)
  write(prefix + 'register.ts', "export default { components: { Public: defineAsyncComponent(() => import('./views/device/list/components/IotDeviceDetailView.vue')) } }")
  write(device + 'overview/index.vue', '<script setup>import Workbench from "./Workbench.vue"</script><template><Workbench/></template>')
  write(device + 'overview/Workbench.vue', '<template><main /></template>')
  write(device + 'Instance/Detail/asyncComponent.ts', "export const tabs = { Info: defineAsyncComponent(() => import('./index.vue')) }")
  write(device + 'Product/Detail/asyncComponent.ts', [
    'const productModelTab = loadTab(() => import("./index.vue"))',
    'export const tabs = { Metadata: productModelTab, MetadataMap: productModelTab,',
    '  Detail: loadTab(() => import("../../overview/index.vue")), Unknown: loadTab(() => import(target)) }',
  ].join('\n'))
  const report = scan()
  assert.deepEqual(report, scan())
  assert.deepEqual(report.info.entrySummary.legacySeven, { entries: 7, paths: 7, aboveFive: 0, actualAboveFive: 0, staticDepth: 1, actualDepth: 1 })
  const { routeEntries, publicRegistrations, dynamicRegistrations } = report.entryDepths
  assert.ok(routeEntries.some(item => item.file === device + 'list/Detail/index.vue'))
  assert.ok(routeEntries.some(item => item.file === device + 'list/unified/Page.vue'))
  assert.equal(routeEntries.find(item => item.file === device + 'overview/index.vue').staticDepth, 2)
  assert.equal(publicRegistrations[0].name, 'Public')
  assert.equal(dynamicRegistrations[0].file, device + 'list/unified/BatchPage.vue')
  assert.deepEqual(report.dynamicTabs.map(item => [item.name, item.staticDepth, item.actualDepth]), [
    ['Info', 1, 1], ['Metadata', 1, 1], ['MetadataMap', 1, 1], ['Detail', 2, 2], ['Unknown', null, null],
  ])
  assert.equal(report.dynamicTabs[2].target, device + 'Product/Detail/index.vue')
  assert.deepEqual(report.info.dynamicCoverage, { resolved: 4, manualConfirmed: 0, pending: 1 })
  assert.equal(report.metrics.definiteIssues, 0)
  rmSync(join(root, device, 'Product/index.vue'))
  assert.deepEqual(scan().issues.filter(issue => issue.code === 'missing-known-entry').map(issue => issue.file), [device + 'Product/index.vue'])
  rmSync(join(root, device, 'overview/index.vue'))
  const missing = scan().issues.find(issue => issue.file.endsWith('/Product/Detail/asyncComponent.ts') && issue.severity === 'error')
  assert.equal(missing.code, 'missing-known-entry')
  assert.match(missing.detail, /Detail → .*overview\/index\.vue/)
})

test('only pure default forwards collapse, preserving static paths, setup, template and runtime boundaries', t => {
  const { device, write, scan } = fixture(t)
  const dir = device + 'Product/'
  write(dir + 'index.vue', '<script setup>import Wrap from "./Wrap.vue"</script><template><Wrap/></template>')
  write(dir + 'Wrap.vue', '<script lang="ts">// compatibility\nimport { type Props } from "./Leaf.vue"; import Alias from "./Alias.vue"; export default Alias</script>')
  write(dir + 'Alias.vue', '<script>export { default } from "./Leaf.vue"</script>')
  write(dir + 'Leaf.vue', '<template><div/></template>')
  for (const [name, extra] of [['Setup', '<script setup>const a = 1</script>'], ['Template', '<template><main/></template>'], ['Runtime', '']]) {
    write(dir + name + '.vue', extra + '<script>import Leaf from "./Leaf.vue";' + (name === 'Runtime' ? 'init();' : '') + 'export default Leaf</script>')
  }
  const report = scan()
  const first = report.entryDepths.legacySeven[0]
  assert.deepEqual([first.paths, first.staticDepth, first.actualDepth], [1, 4, 2])
  assert.deepEqual(report.files.filter(item => item.pureReexport).map(item => item.pureReexport.target), [dir + 'Leaf.vue', dir + 'Alias.vue'])
})

test('component locals match Vue and JSX tags before names are discarded, with distinct dynamic and unused edges', t => {
  const { device, write, scan } = fixture(t)
  const dir = device + 'Product/'
  for (const name of ['A', 'B', 'C', 'D', 'E']) write(dir + name + '.vue', '<template><div/></template>')
  write(dir + 'index.vue', [
    '<script setup lang="ts">',
    'import MyPanel from "./A.vue"; import CardItem from "./B.vue"; import Selected from "./C.vue";',
    'import Lazy from "./D.vue"; import Absent from "./E.vue"; const components = { Lazy }',
    '</script><template><MyPanel/><card-item/><component :is="Selected"/>{{ "Absent" }}</template>',
  ].join('\n'))
  write(dir + 'Page.tsx', 'import Row from "./A.vue"; import type Other from "./E.vue"; export const render = () => <Row></Row>')
  const report = JSON.parse(JSON.stringify(scan()))
  const page = report.files.find(item => item.file === dir + 'index.vue')
  assert.ok(page.imports.every(edge => !('names' in edge)))
  assert.deepEqual(page.imports.map(edge => edge.renderUsage), ['template', 'template', 'script-or-dynamic', 'script-or-dynamic', 'unused'])
  assert.deepEqual(page.renderUsage, { template: 2, 'script-or-dynamic': 2, unused: 1 })
  const jsx = report.files.find(item => item.file === dir + 'Page.tsx')
  assert.deepEqual(jsx.imports.map(edge => edge.renderUsage), ['template', undefined])
})

test('inline API and utility layers reject upward dependencies with source lines but allow local helpers and type-only edges', t => {
  const { device, write, scan } = fixture(t)
  const alarm = device + 'alarm/'
  write(device + 'Product/entry.ts', 'import "../alarm/api"; import "../components/Rules/statistics/api"; import "../components/Rules/load.service"')
  write(device + 'components/Rules/statistics/api.ts', 'export const query = () => 1')
  write(device + 'components/Rules/load.service.ts', 'export const load = () => 1')
  write(device + 'components/Rules/codec.ts', 'export const decode = () => 1')
  write(device + 'components/Rules/View.vue', '<template><div/></template>')
  write(alarm + 'api.ts', 'import "./notificationRecipients"\nimport "../components/Rules/codec"\nimport "./utils"\nimport type { Unit } from "./hooks/useUnits"')
  write(alarm + 'notificationRecipients.ts', 'export { type Unit } from "./hooks/useUnits"; export const lazy = () => import("./hooks/useUnits")')
  write(alarm + 'utils.ts', 'import { decode } from "../components/Rules/codec"\nimport { useUnits } from "./hooks/useUnits"\nimport View from "../components/Rules/View.vue"\nexport const out = () => [decode, useUnits, View]')
  write(alarm + 'hooks/useUnits.ts', 'export type Unit = number; export function useUnits() {}')
  write(device + 'Product/index.vue', '<script setup>import { query } from "../components/Rules/statistics/api"; query()</script><template><div/></template>')
  const report = scan()
  const layer = file => report.files.find(record => record.file === device + file).layer
  assert.equal(layer('components/Rules/statistics/api.ts'), 'api')
  assert.equal(layer('components/Rules/load.service.ts'), 'service')
  assert.equal(layer('components/Rules/codec.ts'), 'support')
  assert.equal(layer('alarm/utils.ts'), 'data')
  assert.equal(report.metrics.componentApiCalls, 1)
  assert.equal(report.metrics.componentApiImportFiles, 1)
  const errors = report.issues.filter(item => item.severity === 'error')
  const upward = errors.filter(item => item.code === 'api-upward-import')
  assert.deepEqual(upward.map(item => item.line), [2, 3, 3])
  assert.match(upward[0].detail, /Rules\/codec\.ts/)
  assert.ok(upward.some(item => /api\.ts:3 → .*utils\.ts:2 → .*hooks\/useUnits\.ts/.test(item.detail)))
  assert.ok(upward.some(item => /api\.ts:3 → .*utils\.ts:3 → .*Rules\/View\.vue/.test(item.detail)))
  const utilsUpward = errors.filter(item => item.code === 'utils-upward-import')
  assert.deepEqual(utilsUpward.map(item => [item.file, item.detail]), [
    [alarm + 'utils.ts', alarm + 'hooks/useUnits.ts'],
    [alarm + 'utils.ts', device + 'components/Rules/View.vue'],
  ])
})

test('Hook metrics isolate callback returns, detect duplicate spreads, group resources and expose synchronous Hook cycles', t => {
  const { device, write, scan } = fixture(t)
  const dir = device + 'Product/'
  write(dir + 'api.ts', 'export const load = () => 1')
  write(dir + 'useSession.ts', [
    '/* session', ' * owner */',
    'import { watch as observe, onUnmounted } from "vue"; import { load } from "./api"; import "./usePeer"',
    'export function useSession() {',
    '  observe(id, () => { load(); return { a: 1, b: 2, c: 3, d: 4 } })',
    '  onUnmounted(clean); window.setTimeout(clean); source.subscribe(clean); window.addEventListener("scroll", clean)',
    ...Array(150).fill(''),
    '  return { value, save, ...state, ...state }',
    '}',
    'export const useSmall = () => ({ item: 1 })',
  ].join('\n'))
  write(dir + 'usePeer.ts', 'import "./useSession"; export const usePeer = () => ({' + Array.from({ length: 26 }, (_, index) => 'p' + index).join(',') + '})')
  const report = scan()
  const record = report.files.find(item => item.file === dir + 'useSession.ts')
  assert.equal(record.commentLines, 2)
  assert.equal(record.functionCount, 3)
  assert.equal(record.maxFunctionLines, 155)
  assert.equal(record.maxFunctionName, 'useSession')
  const [session, small] = record.hookMetrics
  assert.equal(session.returnedFields, 2)
  assert.equal(session.returnedSpreads, 2)
  assert.deepEqual(session.duplicateSpreads, ['state'])
  assert.deepEqual(session.resourceCalls, { watches: 1, lifecycles: 1, timers: 1, subscriptions: 1, listeners: 1, apiCalls: 1 })
  assert.equal(small.returnedFields, 1)
  assert.deepEqual(report.hookCycles, [[dir + 'usePeer.ts', dir + 'useSession.ts']])
  assert.deepEqual(report.issues.filter(item => item.severity === 'error').map(item => item.code), ['synchronous-cycle'])
  const reviews = report.issues.filter(item => item.severity === 'review')
  assert.deepEqual(reviews.map(item => item.code).sort(), ['large-hook-function', 'large-hook-return', 'large-hook-return', 'mixed-async-resources'])
})

test('single consumer reviews exclude public, lazy, cross-module and compatibility components', t => {
  const { device, prefix, write, scan } = fixture(t)
  const dir = device + 'Product/'
  const names = ['Short', 'Public', 'External', 'Alias', 'Lazy']
  for (const name of names) write(dir + name + '.vue', '<template><div/></template>')
  write(dir + 'Alias.vue', '<script>export { default } from "./Impl.vue"</script>')
  write(dir + 'Impl.vue', '<template><div/></template>')
  write(dir + 'index.vue', '<script setup>' + names.slice(0, -1).map(name => 'import ' + name + ' from "./' + name + '.vue"').join('\n')
    + '\nconst lazy = () => import("./Lazy.vue")</script><template><Short/><Public/><External/><Alias/></template>')
  write(prefix + 'register.ts', 'export default { components: { Public: defineAsyncComponent(() => import("./views/device/Product/Public.vue")) } }')
  write('modules/other-ui/page.ts', 'import External from "@device-manager-ui/views/device/Product/External.vue"')
  const report = scan()
  assert.equal(report.metrics.definiteIssues, 0)
  assert.deepEqual(report.issues.filter(item => item.code === 'single-consumer-short-component').map(item => [item.severity, item.file]), [['review', dir + 'Short.vue']])
})

test('only consecutive import-only forwarding components produce a passthrough review', t => {
  const { device, write, scan } = fixture(t)
  const dir = device + 'Product/'
  write(dir + 'index.vue', '<script setup>import A from "./A.vue"; init()</script><template><A/></template>')
  write(dir + 'A.vue', '<script setup>import B from "./B.vue"</script><template><B v-bind="$attrs"/></template>')
  write(dir + 'B.vue', '<script setup>import C from "./C.vue"</script><template><C/></template>')
  write(dir + 'C.vue', '<template><div/></template>')
  const report = scan()
  assert.equal(report.metrics.definiteIssues, 0)
  assert.deepEqual(report.issues.filter(item => item.code === 'passthrough-component-chain').map(item => [item.severity, item.file]), [['review', dir + 'A.vue']])
})
