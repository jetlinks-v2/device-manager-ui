import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createComponentLoader } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const require = createRequire(import.meta.url)
const { parse, compileScript, compileTemplate, compileStyleAsync } = require('vue/compiler-sfc')

async function verifySfc(relativePath) {
  const fullPath = fileURLToPath(new URL(`../${relativePath}`, import.meta.url))
  const source = await readFile(fullPath, 'utf8')
  const id = `data-v-${relativePath.replace(/[^a-z0-9]/gi, '-')}`
  const { descriptor, errors } = parse(source, { filename: relativePath })
  assert.deepEqual(errors, [], `${relativePath} parse errors`)
  const script = compileScript(descriptor, { id })
  const template = compileTemplate({
    source: descriptor.template.content,
    filename: relativePath,
    id,
    scoped: descriptor.styles.some(style => style.scoped),
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(template.errors, [], `${relativePath} template errors`)
  for (const style of descriptor.styles) {
    const css = await compileStyleAsync({
      source: style.content,
      filename: relativePath,
      id,
      scoped: style.scoped,
      preprocessLang: style.lang,
    })
    assert.deepEqual(css.errors, [], `${relativePath} style errors`)
  }
  return source
}

test('边缘节点列表与骨架组件 SFC 脚本、模板及样式均可编译', async () => {
  const edgeEntry = await verifySfc('views/device/list/unified/EdgeNodeListPage.vue')
  const listEntry = await verifySfc('views/device/list/unified/ListEntry.vue')
  await verifySfc('views/device/list/unified/UnifiedDeviceListSkeleton.vue')
  await verifySfc('views/device/list/unified/UnifiedDeviceResultsSkeleton.vue')
  const results = await verifySfc('views/device/list/unified/UnifiedDeviceResults.vue')
  const sidebar = await verifySfc('views/device/list/components/IotDeviceScopeSidebar.vue')

  assert.match(edgeEntry, /<UnifiedDeviceListSkeleton\s+v-if="pending"\s+edge-nodes\s*\/>/)
  assert.doesNotMatch(edgeEntry, /<a-spin\b/)
  assert.match(listEntry, /<UnifiedDeviceListSkeleton\s+v-if="legacyEdgeLink && edgeTarget"\s+edge-nodes\s*\/>/)
  assert.doesNotMatch(results, /<a-skeleton\b/)
  assert.match(results, /v-else-if="model\.loading \|\| model\.totalLoading"/)
  assert.match(results, /model\.details\[record\.id\] === 'loading' \|\| \(model\.hasDetailEnrich && !model\.details\[record\.id\]\)/)
  assert.doesNotMatch(sidebar, /<a-skeleton\b/)
  assert.match(sidebar, /class="iot-device-scope__skeleton-row"/)
})

test('结果区骨架按边缘节点列渲染三行监控条与 88px 行高，并在紧凑视口切换为卡片骨架', async () => {
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
  })
  const ResultsSkeleton = load(fileURLToPath(new URL('../views/device/list/unified/UnifiedDeviceResultsSkeleton.vue', import.meta.url))).default
  const columns = [
    { key: 'name', width: 240 },
    { key: 'status', width: 184 },
    { key: 'monitor', width: 208 },
    { key: 'product' },
    { key: 'scope', width: 184 },
    { key: 'action', width: 80 },
  ]
  const tableHtml = await renderToString(createSSRApp({
    render: () => h(ResultsSkeleton, { columns, rowHeight: 88, showMonitor: true, rows: 3 }),
  }))
  assert.match(tableHtml, /class="device-results-skeleton__table"/)
  assert.match(tableHtml, /height:\s*88px/)
  assert.equal((tableHtml.match(/class="device-results-skeleton__monitor"/g) || []).length, 3)

  const cardHtml = await renderToString(createSSRApp({
    render: () => h(ResultsSkeleton, { columns, compact: true, cardHeight: 320, showMonitor: true, rows: 3 }),
  }))
  assert.match(cardHtml, /class="device-results-skeleton__cards"/)
  assert.match(cardHtml, /min-height:\s*320px/)
  assert.equal((cardHtml.match(/class="device-results-skeleton__card"/g) || []).length, 3)
  assert.equal((cardHtml.match(/device-results-skeleton__monitor/g) || []).length > 0, true)
})

test('入口页整页骨架在边缘节点模式下包含工具栏、侧栏和监控列表占位', async () => {
  const baseStubs = { 'vue-i18n': { useI18n: () => ({ t: key => key }) } }
  const ResultsSkeleton = createComponentLoader(baseStubs)(fileURLToPath(new URL('../views/device/list/unified/UnifiedDeviceResultsSkeleton.vue', import.meta.url))).default
  const PageSkeleton = createComponentLoader({
    ...baseStubs,
    './UnifiedDeviceResultsSkeleton.vue': { __esModule: true, default: ResultsSkeleton },
  })(fileURLToPath(new URL('../views/device/list/unified/UnifiedDeviceListSkeleton.vue', import.meta.url))).default
  const html = await renderToString(createSSRApp({
    render: () => h(PageSkeleton, { edgeNodes: true }),
  }))
  assert.match(html, /role="status"/)
  assert.match(html, /aria-busy="true"/)
  assert.match(html, /unified-list-skeleton__toolbar/)
  assert.match(html, /unified-list-skeleton__scope/)
  assert.match(html, /device-results-skeleton__monitor/)
})
