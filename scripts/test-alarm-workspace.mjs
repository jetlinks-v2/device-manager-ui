import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = await mkdtemp(path.join(tmpdir(), 'iot-alarm-tests-'))
try {
  const entry = path.join(output, 'alarmWorkspace.test.mjs')
  await build({ entryPoints: [
    ...['alarmWorkspace', 'metricAlarm', 'propertyRules', 'propertyRuleScope', 'propertyRuleStatistics', 'propertyCorrection', 'propertyExpression'].map(name => path.join(root, `tests/${name}.test.ts`)),
    path.join(root, 'tests/propertyUnits.test.mjs'),
    path.join(root, 'tests/notificationMessage.test.mjs'),
  ], outdir: output,
    bundle: true, platform: 'node', format: 'esm', outExtension: { '.js': '.mjs' }, target: 'node22', logLevel: 'warning',
    plugins: [{ name: 'mock-alarm-transport', setup(api) {
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/Expression$/ }, () => ({ path: path.join(root, 'tests/propertyExpression.test-shim.ts') }))
      api.onResolve({ filter: /^axios$/ }, () => ({ path: import.meta.resolve('axios'), external: true }))
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/Expression\/utils$/ }, () => ({ path: path.resolve(root, '../../jetlinks-web-core/src/components/Expression/utils.ts') }))
      api.onResolve({ filter: /^@device-manager-ui\/api\/device-library$/ }, () => ({ path: path.join(root, 'tests/alarmRequest.test-shim.ts') }))
      api.onResolve({ filter: /^@device-manager-ui\/api\/instance$/ }, () => ({ path: path.join(root, 'tests/alarmRequest.test-shim.ts') }))
      api.onResolve({ filter: /^@jetlinks-web\/core$/ }, () => ({ path: path.join(root, 'tests/alarmRequest.test-shim.ts') }))
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/ConditionFilter$/ }, () => ({ path: path.resolve(root, '../../jetlinks-web-core/src/components/ConditionFilter/utils.ts') }))
      api.onResolve({ filter: /^@jetlinks-web\/utils$/ }, () => ({ path: path.join(root, 'tests/alarmRequest.test-shim.ts') }))
      api.onResolve({ filter: /^@jetlinks-web-core\/locales$/ }, () => ({ path: path.join(root, 'tests/alarmRequest.test-shim.ts') }))
      api.onResolve({ filter: /^@jetlinks-web-core\/utils\/components-registry$/ }, () => ({ path: path.join(root, 'tests/propertyRuleScope.test-shim.ts') }))
      api.onResolve({ filter: /^(@jetlinks-web-core\/store|vue-router|ant-design-vue)$/ }, () => ({ path: path.join(root, 'tests/propertyRuleScope.test-shim.ts') }))
    } }],
  })
  process.exitCode = spawnSync(process.execPath, [
    '--test',
    entry,
    path.join(output, 'metricAlarm.test.mjs'),
    path.join(output, 'propertyRules.test.mjs'),
    path.join(output, 'propertyCorrection.test.mjs'),
    path.join(output, 'propertyExpression.test.mjs'),
    path.join(output, 'propertyRuleScope.test.mjs'),
    path.join(output, 'propertyRuleStatistics.test.mjs'),
    path.join(output, 'propertyUnits.test.mjs'),
    path.join(output, 'notificationMessage.test.mjs'),
    path.join(root, 'tests/alarmWorkspaceView.test.mjs'),
    path.join(root, 'tests/alarmButtonMenuPermissions.test.mjs'),
  ], { stdio: 'inherit' }).status ?? 1
} finally {
  const resolved = path.resolve(output)
  if (path.dirname(resolved) !== path.resolve(tmpdir()) || !path.basename(resolved).startsWith('iot-alarm-tests-')) {
    throw new Error('Unexpected test output directory')
  }
  await rm(resolved, { recursive: true, force: true })
}
