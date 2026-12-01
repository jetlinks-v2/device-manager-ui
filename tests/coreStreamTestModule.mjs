import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const vue = require('vue'), rx = require('rxjs')
const root = resolve(process.env.METRIC_TEST_CORE_ROOT || fileURLToPath(new URL('../../../jetlinks-web-core/', import.meta.url)), 'src')

/** 业务回归执行真实公共 hook；普通状态用例可将帧边界设为同步，帧行为由独立用例覆盖。 */
export function createCoreStreamLoader(boundary, immediateFrames = false) {
  const modules = new Map()
  const load = file => {
    const path = resolve(root, file)
    if (immediateFrames && path.endsWith('/utils/streamFrame.ts')) return { bufferOnFrame: () => rx.map(value => [value]) }
    if (modules.has(path)) return modules.get(path).exports
    const module = { exports: {} }; modules.set(path, module)
    const code = ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    new Function('require', 'module', 'exports', code)(name => {
      if (name === 'vue') return vue
      if (name === 'rxjs') return rx
      if (name.startsWith('.')) return load(resolve(dirname(path), name + '.ts'))
      return boundary(name)
    }, module, module.exports)
    return module.exports
  }
  return load
}
