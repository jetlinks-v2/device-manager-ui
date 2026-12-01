import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'
import ts from 'typescript'
import { createComponentRenderer } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const require = createRequire(import.meta.url)

test('legacy virtual rows disconnect their owned resize observers after every unmount', () => {
  const filename = fileURLToPath(new URL('../components/VirtualScroll/Item.vue', import.meta.url))
  const script = compileScript(parse(readFileSync(filename, 'utf8'), { filename }).descriptor, { id: 'virtual-row', inlineTemplate: true })
  const code = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const observers = [], module = { exports: {} }
  class ResizeObserver {
    constructor() { this.targets = new Set(); this.disconnected = false; observers.push(this) }
    observe(target) { this.targets.add(target) }
    disconnect() { this.targets.clear(); this.disconnected = true }
  }
  new Function('require', 'module', 'exports', 'ResizeObserver', code)(require, module, module.exports, ResizeObserver)
  for (let index = 0; index < 50; index++) {
    const view = createComponentRenderer(), app = view.renderer.createApp(module.exports.default)
    app.mount(view.root); app.unmount()
  }
  assert.equal(observers.length, 50)
  assert.ok(observers.every(observer => observer.disconnected && observer.targets.size === 0))
})
