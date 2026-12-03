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
const result = await build({ stdin: { resolveDir: root, contents: `
  export { default as Help } from './views/device/list/components/CatalogFieldHelp.vue';
  export { fixture } from 'layout-fixture';` }, bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vue'],
  plugins: [{ name: 'layout-boundaries', setup(plugin) {
    plugin.onResolve({ filter: /useCatalogFieldSources|module-registry|^vue-i18n$|^layout-fixture$/ }, () => ({ path: 'layout', namespace: 'fixture' }))
    plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `
      import { ref } from 'vue';
      export const fixture = { entries: [], more: false };
      export const useI18n = () => ({ t: key => key });
      export const moduleRegistry = { onChange: () => () => {}, getAllModules: () => new Map() };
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
const entry = id => ({ id, name: id, providerId: 'unknown', queryBinding: { origin: id } })
const render = () => renderToString(createSSRApp(Help, { column: 'semantic.group.mean', entry: fixture.entries[0] }))

test('one source shows its name once without an extra collapsed section', async () => {
  fixture.entries = [entry('Source A')]; fixture.more = false
  const html = await render()
  assert.match(html, /<h4[^>]*>Source A<\/h4>/)
  assert.equal(html.split('Source A').length - 1, 1)
  assert.doesNotMatch(html, /<details|<summary/)
})

test('multiple sources and incomplete source pages keep their individual disclosure controls', async () => {
  fixture.entries = [entry('Source A'), entry('Source B')]; fixture.more = false
  assert.equal((await render()).match(/<details/g)?.length, 2)
  fixture.entries = [entry('Source A')]; fixture.more = true
  assert.equal((await render()).match(/<details/g)?.length, 1)
})
