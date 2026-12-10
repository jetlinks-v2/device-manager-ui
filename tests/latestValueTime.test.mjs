import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createI18n } from 'vue-i18n'

process.env.TZ = 'Asia/Shanghai'
const root = resolve(import.meta.dirname, '..')
const core = process.env.JETLINKS_WEB_CORE_SRC || resolve(root, '../../jetlinks-web-core/src')
const bundle = await build({ stdin: { resolveDir: root, contents: `
  export * from './views/device/list/components/latestValueTime';
  export {default as Readings} from './views/device/list/components/DeviceLatestValues.vue';` },
  bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vue', 'vue-i18n'], plugins: [{ name: 'latest-values', setup(plugin) {
    plugin.onResolve({ filter: /^@jetlinks-web-core\/components\/ConditionFilter\/duration$/ }, () => ({ path: resolve(core, 'components/ConditionFilter/duration.ts') }))
    plugin.onResolve({ filter: /ObjectMemberValue\.vue$/ }, () => ({ path: 'value', namespace: 'fixture' }))
    plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `import {h} from 'vue'; export default {props:['value'],setup:p=>()=>h('span',String(p.value))}` }))
    plugin.onLoad({ filter: /DeviceLatestValues\.vue$/ }, async ({ path }) => {
      const { descriptor } = parse(await readFile(path, 'utf8'), { filename: path })
      return { contents: compileScript(descriptor, { id: 'latest-time', inlineTemplate: true }).content, loader: 'ts', resolveDir: resolve(path, '..') }
    })
  } }] })
const module = { exports: {} }
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports)
const { latestValueTime, latestValueTimeText, Readings } = module.exports
const cutoff = Date.parse('2026-12-04T10:30:00+08:00')
const now = cutoff + 2 * 60_000
const reading = (kind = 'metric') => ({ column: 'semantic.output', entryId: 'output', namespace: '', targetId: 'device',
  source: { kind, metadataId: 'minutes', fieldPath: '' }, name: '近1小时离线时长', value: 8, valueType: { type: 'long' }, timestamp: cutoff,
  attributes: kind === 'metric' ? { evaluationTime: cutoff, windowStart: cutoff - 3600_000, windowEnd: cutoff,
    inputTimeStart: cutoff - 3600_000, inputTimeEnd: cutoff - 10_000 } : undefined })

test('calculation cutoff stays tied to the result when the page refreshes and late corrections keep that cutoff', () => {
  const value = reading()
  value.timestamp = cutoff + 1000
  const first = latestValueTime(value, now)
  assert.equal(first.timestamp, cutoff)
  assert.equal(first.evaluated, true)
  assert.deepEqual(first.window, [cutoff - 3600_000, cutoff])
  assert.deepEqual(first.inputs, [cutoff - 3600_000, cutoff - 10_000])
  assert.deepEqual(latestValueTime({ ...value, value: 9 }, now + 300_000), first)
})

test('old properties and tags do not expire without an explicit constraint; absent evaluation is data time', () => {
  for (const kind of ['property', 'tag', 'metric']) {
    const value = { ...reading(kind), attributes: { processTime: now, ingestTime: now } }
    const result = latestValueTime(value, now + 1000 * 3600_000)
    assert.equal(result.timestamp, cutoff)
    assert.equal(result.evaluated, false)
    assert.equal(result.expired, false)
  }
  const value = { ...reading(), timestamp: undefined, attributes: { evaluationTime: 0 } }
  assert.equal(latestValueTime(value, now).timestamp, undefined)
})

test('quality follows declared expiry and estimated facts without inventing a delay threshold', () => {
  const value = reading()
  value.attributes.quality = { attributes: { validUntil: now }, estimated: true }
  assert.equal(latestValueTime(value, now).expired, false)
  assert.equal(latestValueTime(value, now + 1).expired, true)
  assert.equal(latestValueTime(value, now).estimated, true)
  value.attributes.quality = { stale: true }
  assert.equal(latestValueTime(value, cutoff).expired, true)
  value.attributes.quality = { late: true, delay: 120_000 }
  assert.equal(latestValueTime(value, now).expired, false)
  value.attributes.reason = 'inputExpired'
  assert.equal(latestValueTime(value, now).expired, true)
})

test('same-day compact times, cross-day dates and full timezone remain unambiguous', () => {
  assert.equal(latestValueTimeText(cutoff, 'zh-CN', now), '10:30:00')
  assert.match(latestValueTimeText(cutoff, 'zh-CN', now + 86400_000), /2026.*12.*04.*10:30:00/)
  assert.match(latestValueTimeText(cutoff, 'en-US', now, true), /2026.*10:30:00.*GMT\+8/)
  assert.equal(latestValueTime({ ...reading(), timestamp: NaN, attributes: undefined }, now).timestamp, undefined)
})

const Popover = defineComponent({ setup: (_, { slots }) => () => h('div', [slots.default?.(), slots.content?.()]) })
const Tag = defineComponent({ setup: (_, { slots }) => () => h('span', slots.default?.()) })
async function render(value, locale = 'zh', at = now) {
  const messages = JSON.parse(await readFile(resolve(root, `locales/lang/${locale}.json`), 'utf8'))
  const app = createSSRApp(Readings, { values: [value], now: new Date(at) })
  app.use(createI18n({ legacy: false, locale, messages: { [locale]: messages } }))
  app.component('a-popover', Popover); app.component('a-tag', Tag); app.component('a-button', Tag)
  return renderToString(app)
}

test('rendered reading exposes a focusable time and full facts in each supported language', async () => {
  for (const [locale, text] of [['zh', '截至'], ['en', 'As of'], ['ja', '時点']]) {
    const html = await render(reading(), locale)
    assert.ok(html.includes(text), locale)
    assert.match(html, /<button[^>]+type="button"[^>]+aria-label=/)
    assert.match(html, /<time datetime="2026-12-04T02:30:00.000Z"/)
    assert.doesNotMatch(html, /LatestValue\.time\./)
    assert.match(html, /09:30:00/)
    assert.match(html, /10:29:50/)
    assert.doesNotMatch(html, /计算完成|Computed at|Calculation completed/)
  }
})

test('empty values, invalid results and quality labels keep their distinct meanings', async () => {
  const value = reading()
  value.state = 'invalid'; value.value = null
  value.attributes.quality = { stale: true, estimated: true }
  let html = await render(value)
  assert.match(html, /无效/); assert.match(html, /结果已过期/); assert.match(html, /估算值/)
  value.state = 'success'; value.value = 0; value.attributes = undefined; value.timestamp = undefined
  html = await render(value)
  assert.match(html, />0<\/span>/); assert.match(html, /时间未知/)
  assert.doesNotMatch(html, /结果已过期|截至|统计范围/)
})
