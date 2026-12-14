import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

const root = resolve(import.meta.dirname, '..')
const core = process.env.JETLINKS_WEB_CORE_SRC || resolve(root, '../../jetlinks-web-core/src')
const helpMessages = Object.fromEntries(await Promise.all(['zh', 'en', 'ja'].map(async locale => [locale,
  Object.fromEntries(Object.entries(JSON.parse(await readFile(resolve(root, `locales/lang/${locale}.json`), 'utf8')))
    .filter(([key]) => key.startsWith('LatestValue.')))])))
const result = await build({ stdin: { resolveDir: root, contents: `
  export { default as Help } from './views/device/list/components/CatalogFieldHelp.vue';
  export { fixture } from 'layout-fixture';` }, bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vue'],
  plugins: [{ name: 'layout-boundaries', setup(plugin) {
    plugin.onResolve({ filter: /^@jetlinks-web-core\/components\/I18n$/ }, () => ({ path: resolve(core, 'components/I18n/text.ts') }))
    plugin.onResolve({ filter: /useCatalogFieldSources|module-registry|^vue-i18n$|^layout-fixture$/ }, () => ({ path: 'layout', namespace: 'fixture' }))
    plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `
      import { h, ref } from 'vue';
      const messages = ${JSON.stringify(helpMessages)};
      export const fixture = { entries: [], more: false, locale: 'zh' };
      export const useI18n = () => ({ locale: { get value() { return fixture.locale } }, t: (key, values={}) => Object.entries(values).reduce((text, [name,value]) => text.replaceAll('{'+name+'}',String(value)), messages[fixture.locale][key] || key) });
      export const moduleRegistry = { onChange: () => () => {}, getAllModules: () => new Map([
        ['fixture', { catalogFieldHelp: { 'custom-source': () => h('p', 'Source details') } }]
      ]) };
      export const useCatalogFieldSources = () => ({ sources: ref(fixture.entries), hasMore: ref(fixture.more),
        loading: ref(false), error: ref(false), loaded: ref(true), loadMore: () => {} });` }))
    plugin.onLoad({ filter: /CatalogFieldHelp\.vue$/ }, async ({ path }) => {
      const { descriptor } = parse(await readFile(path, 'utf8'), { filename: path })
      return { contents: compileScript(descriptor, { id: 'catalog-help-layout', inlineTemplate: true }).content,
        loader: 'ts', resolveDir: resolve(path, '..') }
    })
  } }] })
const module = { exports: {} }
new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports)
const { Help, fixture } = module.exports
const entry = id => ({ id, name: 'Temperature', thingType: 'custom-source', objectName: id, metadata: {} })
const render = (props = {}) => renderToString(createSSRApp(Help, { column: 'semantic.group.mean', entry: fixture.entries[0], ...props }))

test('one source shows its name once without an extra collapsed section', async () => {
  fixture.entries = [entry('Source A')]; fixture.more = false
  const html = await render()
  assert.match(html, /<h4[^>]*>Source A<\/h4>/)
  assert.equal(html.split('Source A').length - 1, 1)
  assert.doesNotMatch(html, /<details|<summary/)
  assert.match(html, /Source details/)
})

test('sources without a registered help presenter do not leave empty headings', async () => {
  fixture.more = false; fixture.locale = 'zh'
  for (const thingType of ['device', 'custom-without-help']) {
    fixture.entries = [{ ...entry('设备'), thingType }]
    const html = await render({ column: 'semantic.state', stateLabel: '离线' })
    assert.doesNotMatch(html, /<h4|<section|<details|<summary/)
    assert.match(html, /只计算设备本次处于“离线”状态的时长/)
  }
})

test('sources without help do not force a supported source into a collapsed group', async () => {
  fixture.entries = [entry('Source A'), { ...entry('Unavailable source'), thingType: 'custom-without-help' }]
  fixture.more = false
  const html = await render()
  assert.match(html, /<h4[^>]*>Source A<\/h4>/)
  assert.match(html, /Source details/)
  assert.doesNotMatch(html, /Unavailable source|<details|<summary/)
})

test('multiple sources and incomplete source pages keep their individual disclosure controls', async () => {
  fixture.entries = [entry('Source A'), entry('Source B')]; fixture.more = false
  assert.equal((await render()).match(/<details/g)?.length, 2)
  fixture.entries = [entry('Source A')]; fixture.more = true
  assert.equal((await render()).match(/<details/g)?.length, 1)
})

test('duration help leads with current-period intent and labels the threshold as an example before source information', async () => {
  fixture.entries = [{ ...entry('Device'), name: '设备状态' }]; fixture.more = false; fixture.locale = 'zh'
  const html = await render({ column: 'semantic.state', stateLabel: '离线' })
  assert.match(html, /只计算设备本次处于“离线”状态的时长/)
  assert.match(html, /状态变化后重新计时。开始时间未知的设备不会匹配时长条件/)
  assert.match(html, /例如，“大于 1 天”表示设备已连续处于“离线”状态超过 24 小时/)
  assert.ok(html.indexOf('只计算设备本次') < html.indexOf('<h4'))
  assert.equal(html.split('Device').length - 1, 1)
  assert.doesNotMatch(html, /semantic\.state|canonical|SQL|LatestValue\./)
})

test('value and source-time help explains that one latest record must satisfy both conditions', async () => {
  fixture.entries = [entry('Product A')]; fixture.more = false; fixture.locale = 'zh'
  const html = await render({ column: 'semantic.temperature' })
  assert.match(html, /按“Temperature”的最新值筛选设备/)
  assert.match(html, /同时设置最新值和记录时间时，两者必须来自同一条最新记录/)
  assert.doesNotMatch(html, /状态开始时间|统计时段/)
  assert.ok(html.indexOf('按“Temperature”') < html.indexOf('<h4'))
})

test('state and metric help rely on the declared semantics even without a source presenter', async () => {
  fixture.entries = [{ ...entry('Source'), name: '读数', thingType: 'unknown' }]
  fixture.more = false
  try {
    for (const [locale, stateText, metricText, periodText] of [
      ['zh', '状态开始时间不变', '最新计算结果', '以上次计算的时段为准'],
      ['en', 'state start time stays the same', 'latest calculated value', 'the latest calculation determines'],
      ['ja', '状態の開始時刻は変わりません', '最新の計算結果', '直近の計算で使われた期間'],
    ]) {
      fixture.locale = locale
      const state = await render({ stateful: true })
      const metric = await render({ metric: true })
      assert.ok(state.includes(stateText) && !state.includes(periodText))
      assert.ok(metric.includes(metricText) && metric.includes(periodText) && !metric.includes(stateText))
      assert.doesNotMatch(state + metric, /LatestValue\.|<h4/)
    }
  } finally { fixture.locale = 'zh' }
})

test('help resolves stored metadata names in the current language', async () => {
  fixture.entries = [{ ...entry('Device'), name: '设备状态', i18nName: '设备状态',
    metadata: { expands: { i18nMessages: { name: { en: 'Device state', ja: 'デバイス状態' } } } } }]
  fixture.more = false
  try {
    fixture.locale = 'en'
    assert.match(await render(), /Filter devices by the latest value of “Device state”/)
    fixture.locale = 'ja'
    assert.match(await render(), /デバイス状態/)
  } finally { fixture.locale = 'zh' }
})

test('state-period explanations use metadata labels in each language without offline-specific wording', async () => {
  fixture.entries = [entry('Controller')]; fixture.more = false
  try {
    for (const [locale, label, intent, example] of [
      ['zh', '运行', /只计算设备本次处于“运行”状态的时长/, /例如，“大于 1 天”/],
      ['en', 'Running', /current uninterrupted period in the “Running” state/, /For example, “greater than 1 day”/],
      ['ja', '稼働中', /今回「稼働中」になってから/, /例えば「1 日を超える」/],
    ]) {
      fixture.locale = locale
      const html = await render({ column: 'semantic.state', stateLabel: label })
      assert.match(html, intent); assert.match(html, example)
      assert.doesNotMatch(html, /离线|offline|LatestValue\./i)
    }
  } finally { fixture.locale = 'zh' }
})
