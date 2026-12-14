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
    assert.match(html, /只计算当前这一次的连续时长/)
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
  assert.match(html, /查找当前为“离线”、且本次连续保持该状态的时长满足所设条件的设备/)
  assert.match(html, /只计算当前这一次的连续时长/)
  assert.match(html, /起点未知时，不会匹配时长条件/)
  assert.match(html, /例如，选择“超过 1 天”/)
  assert.ok(html.indexOf('查找当前为') < html.indexOf('<h4'))
  assert.equal(html.split('Device').length - 1, 1)
  assert.doesNotMatch(html, /semantic\.state|canonical|SQL|LatestValue\./)
})

test('value and source-time help explains that one latest record must satisfy both conditions', async () => {
  fixture.entries = [entry('Product A')]; fixture.more = false; fixture.locale = 'zh'
  const html = await render({ column: 'semantic.temperature' })
  assert.match(html, /查找“Temperature”的最新值满足所设条件的设备/)
  assert.match(html, /两个条件必须由同一条最新记录满足/)
  assert.match(html, /该值的来源时间在所选时段内/)
  assert.ok(html.indexOf('查找“Temperature”') < html.indexOf('<h4'))
})

test('help resolves stored metadata names in the current language', async () => {
  fixture.entries = [{ ...entry('Device'), name: '设备状态', i18nName: '设备状态',
    metadata: { expands: { i18nMessages: { name: { en: 'Device state', ja: 'デバイス状態' } } } } }]
  fixture.more = false
  try {
    fixture.locale = 'en'
    assert.match(await render(), /Find devices whose latest “Device state”/)
    fixture.locale = 'ja'
    assert.match(await render(), /デバイス状態/)
  } finally { fixture.locale = 'zh' }
})

test('state-period explanations use metadata labels in each language without offline-specific wording', async () => {
  fixture.entries = [entry('Controller')]; fixture.more = false
  try {
    for (const [locale, label, intent, example] of [
      ['zh', '运行', /查找当前为“运行”/, /例如，选择“超过 1 天”/],
      ['en', 'Running', /Find devices currently “Running”/, /For example, “more than 1 day”/],
      ['ja', '稼働中', /現在「稼働中」/, /例えば「1 日を超える」/],
    ]) {
      fixture.locale = locale
      const html = await render({ column: 'semantic.state', stateLabel: label })
      assert.match(html, intent); assert.match(html, example)
      assert.doesNotMatch(html, /离线|offline|LatestValue\./i)
    }
  } finally { fixture.locale = 'zh' }
})
