import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const Vue = require('vue')
const Ant = require('ant-design-vue')
const { createI18n } = require('vue-i18n')
const { renderToString } = require('vue/server-renderer')
const { parse, compileScript } = require('vue/compiler-sfc')
const { mountFixture, flush } = require('./gateway/save-contract.cjs')
const media = 'views/link/AccessConfig/components/Media/'
const messages = Object.fromEntries(['zh', 'en', 'ja'].map(locale => [locale,
  JSON.parse(readFileSync(resolve(root, 'locales/lang', `${locale}.json`), 'utf8')),
]))

// 编译真实业务映射及表单组件，保留 Vue、Ant 和语言资源；HTTP 边界复用网关保存夹具。
function load(file) {
  const filename = resolve(root, file)
  let source = readFileSync(filename, 'utf8')
  if (file.endsWith('.vue')) source = compileScript(parse(source, { filename }).descriptor,
    { id: 'gb-source-policy', inlineTemplate: true }).content
  const module = { exports: {} }
  const localRequire = id => id.startsWith('.')
    ? load(resolve(dirname(filename), id + (extname(id) ? '' : '.ts'))) : require(id)
  new Function('require', 'module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(
    localRequire, module, module.exports)
  return module.exports
}
const { gb28181SourceModeKey } = load(`${media}gb28181SourcePolicy.ts`)
const { buildOutlineSections } = load('views/link/AccessConfig/Outline/outlineSections.ts')
const Policy = load(`${media}Gb28181SourcePolicy.vue`).default

for (const independent of [false, true]) {
  for (const editing of [false, true]) {
    for (const selected of [false, true]) {
      test(`${editing ? 'edit' : 'create'} ${independent ? 'cluster' : 'shared'} gateway saves boolean ${selected}`, async t => {
        const f = mountFixture('Media/GB28181', 'gb28181-2016', editing,
          { independent, configuration: { strictSource: selected } })
        t.after(() => f.app.unmount())
        await flush()
        const state = f.state
        assert.equal(state.formState.strictSource, editing ? selected : false)
        Object.assign(state.formData, { name: 'Source policy gateway' })
        Object.assign(state.formState, f.configuration, { strictSource: selected })
        // 模板 refs 只替换字段校验边界，保存、序列化、API 及向导使用真实实现。
        state.formRef1 = { validate: async () => JSON.parse(JSON.stringify(state.formState)) }
        state.formRef2 = { validate: async () => ({ cluster: [{ clusterNodeId: 'node-1',
          port: 5060, host: '0.0.0.0', publicHost: '127.0.0.1', publicPort: 5061 }] }) }
        await f.wizard.submit()
        await flush()
        const writes = f.records.filter(item => item.url === '/gateway/device')
        assert.equal(writes.length, 1)
        assert.equal(writes[0].method, editing ? 'PATCH' : 'POST')
        assert.equal(writes[0].body.configuration.strictSource, selected)
        assert.equal(writes[0].body.configuration.shareCluster, !independent)
        assert.equal(writes[0].body.provider, 'gb28181-2016')
        const summary = f.wizard.steps.value.find(step => step.id === 0).rows
        assert.equal(summary.find(row => row.label === 'Media.GB28181.sourceMode').value,
          gb28181SourceModeKey(selected))
        assert.deepEqual(f.errors, [])
      })
    }
  }
}

for (const value of [undefined, false, true, 'false', 'true', 'TRUE']) {
  test(`legacy source policy ${String(value)} restores and displays the backend policy`, async t => {
    const configuration = value === undefined ? {} : { strictSource: value }
    const f = mountFixture('Media/GB28181', 'gb28181-2016', true, { configuration })
    t.after(() => f.app.unmount())
    await flush()
    const strict = value === true || value === 'true' || value === 'TRUE'
    assert.equal(f.state.formState.strictSource, strict)
    const model = { gateway: { provider: 'gb28181-2016', configuration: f.configuration },
      builtin: true, properties: [], documents: [], children: [], issues: [] }
    const before = structuredClone(model)
    const section = buildOutlineSections(model, key => messages.zh[key] || key).find(item => item.key === 'signal')
    assert.equal(section.rows.find(row => row.label === messages.zh['Media.GB28181.sourceMode']).value,
      messages.zh[gb28181SourceModeKey(strict)])
    assert.deepEqual(model, before, 'read-only detail must not change configuration')
  })
}

for (const locale of ['zh', 'en', 'ja']) {
  for (const selected of [false, true]) {
    test(`${locale} renders the selected mode and its operational explanation (${selected})`, async () => {
      const policyMessages = Object.fromEntries(Object.entries(messages).map(([lang, values]) =>
        [lang, Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('Media.GB28181.source')))]))
      const i18n = createI18n({ legacy: false, locale, flatJson: true, messages: policyMessages })
      const app = Vue.createSSRApp({ render: () => Vue.h(Ant.Form, { model: { strictSource: selected } },
        { default: () => Vue.h(Policy, { modelValue: selected }) }) })
      app.use(Ant.default).use(i18n)
      const html = await renderToString(app)
      assert.ok(html.includes(messages[locale]['Media.GB28181.sourceMode']))
      assert.ok(html.includes(messages[locale][selected ? 'Media.GB28181.sourceStrictHelp' : 'Media.GB28181.sourceCompatibleHelp']))
      const checkedInputs = html.match(/<input\b[^>]*\bchecked[^>]*>/g) || []
      assert.equal(checkedInputs.length, 1)
      assert.match(checkedInputs[0], new RegExp(`value="${selected}"`))
      assert.ok(!html.includes('Media.GB28181.source'))
    })
  }
}
