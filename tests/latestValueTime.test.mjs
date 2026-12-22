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
  const shared = JSON.parse(await readFile(resolve(core, `locales/lang/${locale}.json`), 'utf8'))
  const app = createSSRApp(Readings, { values: value ? [value] : [], now: new Date(at) })
  app.use(createI18n({ legacy: false, locale, messages: { [locale]: { ...shared, ...messages } } }))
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
    assert.match(html, /0?9:30:00/)
    assert.match(html, /10:29:50/)
    assert.doesNotMatch(html, /计算完成|Computed at|Calculation completed/)
  }
})

test('recorded timestamps have an explicit localized label regardless of source kind or field name', async () => {
  for (const [locale, label] of [['zh', '记录于'], ['en', 'Recorded at'], ['ja', '記録時刻']]) {
    for (const kind of ['property', 'tag', 'metric']) {
      for (const at of [now, now + 86400_000]) {
        const html = await render({ ...reading(kind), attributes: undefined }, locale, at)
        const text = html.match(/<time[^>]*>([^<]*)<\/time>/)?.[1]
        assert.ok(text?.startsWith(`${label} `), `${locale}/${kind}: ${text}`)
        assert.match(text, /10:30:00/)
        if (at !== now) assert.match(text, /2026/)
        assert.doesNotMatch(text, /截至|As of|時点|LatestValue\./)
      }
    }
  }
})

test('only explicit time metadata supplies a reporting period and calculation cutoff', async () => {
  const metric = { ...reading('metric'), name: '流量', attributes: undefined }
  const html = await render(metric)
  assert.match(html, /以上次计算的时段为准/)
  assert.doesNotMatch(html, /计算截止时间|<dt[^>]*>统计时段/)
  const property = await render({ ...reading('property'), name: '近1小时流量' })
  assert.doesNotMatch(property, /计算|统计时段/)
  const timed = await render(reading('metric'))
  assert.match(timed, /计算截止时间/)
  assert.match(timed, /统计时段/)
  assert.match(timed, /数据时间范围/)
  assert.doesNotMatch(timed, /以上次计算的时段为准/)
})

test('continuous readings use natural elapsed and start text without duplicate timestamps in all languages', async () => {
  const value = { ...reading('property'), name: '设备状态', value: 'online', valueSince: cutoff, durationMillis: 2434169 }
  for (const [locale, elapsed] of [['zh', '已持续 40 分钟 34 秒'], ['en', 'For 40 minutes 34 seconds'], ['ja', '40 分 34 秒 継続']]) {
    const html = await render(value, locale, now + 86400_000)
    const button = html.match(/<button[^>]+class="device-latest-values__time"[\s\S]*?<\/button>/)?.[0]
    assert.ok(button?.includes(elapsed), `${locale}: ${button}`)
    assert.doesNotMatch(button, /2434169|10:30:00/)
    assert.doesNotMatch(html, /2434169/)
    assert.match(html, /10:30:00/)
    assert.equal(html.match(/10:30:00/g)?.length, 1)
    assert.doesNotMatch(html, /LatestValue\.|components\.ConditionFilter\./)
  }
})

test('different record times and calculation cutoffs keep their own meaning', async () => {
  const value = { ...reading('property'), valueSince: cutoff, timestamp: cutoff + 60_000, durationMillis: 2434169 }
  let html = await render(value)
  assert.match(html, /开始于/); assert.match(html, /记录于/)
  assert.match(html, /2026年12月4日 10:30:00 \(GMT\+8\)/)
  assert.match(html, /10:31:00/)
  html = await render({ ...reading(), attributes: { evaluationTime: cutoff }, valueSince: cutoff, durationMillis: 2434169 })
  assert.match(html, /计算截止时间/)
  assert.equal(html.match(/10:30:00/g)?.length, 2)
})

test('record times in the same displayed second do not repeat the start time', async () => {
  const value = { ...reading('property'), valueSince: cutoff + 100, timestamp: cutoff + 800, durationMillis: 2434169 }
  let html = await render(value)
  assert.match(html, /开始于/); assert.doesNotMatch(html, /记录于/)
  assert.equal(html.match(/10:30:00/g)?.length, 1)
  html = await render({ ...value, timestamp: cutoff + 1000 })
  assert.match(html, /记录于/); assert.match(html, /10:30:01/)
})

test('zero and unknown continuous duration stay distinct without deriving time from the page clock', async () => {
  const value = { ...reading('property'), valueSince: null }
  let html = await render(value)
  assert.doesNotMatch(html, /已持续/)
  value.durationMillis = 0
  html = await render(value)
  assert.match(html, /已持续 0 毫秒/)
})

test('empty values, invalid results and quality labels keep their distinct meanings', async () => {
  const value = reading()
  value.state = 'invalid'; value.value = null
  value.attributes.quality = { stale: true, estimated: true }
  let html = await render(value)
  assert.match(html, /数据无效/); assert.match(html, /已过期/); assert.match(html, /估算值/)
  assert.doesNotMatch(html, /记录值为空|暂无记录/)
  assert.match(await render(undefined), /暂无记录/)
  assert.match(await render({ ...value, state: 'success' }), /记录值为空/)
  value.state = 'success'; value.value = 0; value.attributes = undefined; value.timestamp = undefined
  html = await render(value)
  assert.match(html, />0<\/span>/); assert.match(html, /暂无时间信息/)
  assert.doesNotMatch(html, /已过期|截至|<dt[^>]*>统计时段|记录值为空|暂无记录/)
})
