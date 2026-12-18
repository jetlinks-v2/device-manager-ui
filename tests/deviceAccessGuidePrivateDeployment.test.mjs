import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { compileScript, parse } from 'vue/compiler-sfc'
import ts from 'typescript'

const directory = fileURLToPath(new URL('..', import.meta.url))
const paneSource = readFileSync(resolve(directory, 'views/device/list/components/device-detail/IotDeviceAccessGuidePane.vue'), 'utf8')
const asideSource = readFileSync(resolve(directory, 'views/device/list/components/device-detail/IotDeviceAccessGuideAside.vue'), 'utf8')
const detailHookSource = readFileSync(resolve(directory, 'views/device/list/hooks/useIotDeviceAccessDetail.ts'), 'utf8')

test('private deployment hides the access guide and does not request its document', () => {
  assert.match(paneSource, /isPrivateDeployment/)
  assert.match(paneSource, /const showAccessGuide = !isPrivateDeployment\(\)/)
  assert.match(paneSource, /:show-access-guide="showAccessGuide"/)
  assert.match(detailHookSource, /showAccessGuide \? \[loadAccessGuideDocument\(\)\] : \[\]/)
})

test('private deployment renders protocol Markdown without the guide switch or guide body', async () => {
  const require = createRequire(import.meta.url)
  const { descriptor } = parse(asideSource)
  const script = compileScript(descriptor, { id: 'access-markdown', inlineTemplate: true })
  const code = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const exports = {}
  const dependencies = {
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web-core/components': {
      MarkdownPreview: defineComponent({ props: ['content'], setup: props => () => h('article', props.content) }),
    },
  }
  new Function('require', 'exports', code)(id => dependencies[id] || require(id), exports)
  const app = createSSRApp(exports.default, { showAccessGuide: false, protocolDocument: '# Protocol source', accessGuideDocument: 'Guide-only content' })
  app.component('CloudEmpty', defineComponent({ setup: () => () => h('span', 'Empty') }))
  app.component('a-segmented', defineComponent({ setup: () => () => h('span') }))
  app.component('a-spin', defineComponent({ setup: (_, { slots }) => () => slots.default?.() }))
  const html = await renderToString(app)
  assert.match(html, /<article># Protocol source<\/article>/)
  assert.doesNotMatch(html, /Guide-only content|a-segmented|IotDeviceAccess.guide.tab/)
})
