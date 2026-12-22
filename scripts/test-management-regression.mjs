import { spawnSync } from 'node:child_process'
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const alarmTests = [
  'alarmWorkspace.test.ts', 'metricAlarm.test.ts', 'propertyRules.test.ts',
  'propertyRuleScope.test.ts', 'propertyRuleStatistics.test.ts', 'propertyCorrection.test.ts',
  'propertyExpression.test.ts', 'propertyUnits.test.mjs', 'notificationMessage.test.mjs',
  'alarmWorkspaceView.test.mjs', 'alarmButtonMenuPermissions.test.mjs',
]
const monitorTests = [
  'monitorData.test.ts', 'systemMonitor.test.ts', 'infrastructureDashboardLayout.test.ts',
  'realtimeResources.test.mjs', 'trendControls.test.mjs',
]
const agentTests = new Set([
  'agentTools.test.ts', 'deviceMetadataAgent.test.mjs', 'generalAgentProviderPrompts.test.ts', 'propertyAggregateSupport.test.ts',
  'deviceDetailLogSource.test.mjs', 'deviceConnectionAgent.test.mjs', 'propertyRuleAgent.test.mjs',
])
const summaryKeys = ['tests', 'suites', 'pass', 'fail', 'cancelled', 'skipped', 'todo']

function readOptions() {
  const options = { moduleRoot: defaultRoot, output: undefined, list: false }
  for (let index = 2; index < process.argv.length; index++) {
    const argument = process.argv[index]
    if (argument === '--list') options.list = true
    else if (argument === '--module-root' || argument === '--output') {
      const value = process.argv[++index]
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${argument}`)
      options[argument === '--module-root' ? 'moduleRoot' : 'output'] = path.resolve(value)
    } else if (argument === '--help') {
      process.stdout.write('node scripts/test-management-regression.mjs [--module-root DIR] [--output DIR] [--list]\n')
      process.exit(0)
    } else throw new Error(`Unknown argument ${argument}`)
  }
  return options
}

function discoverTests(moduleRoot) {
  return readdirSync(path.join(moduleRoot, 'tests'), { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.test\.(mjs|ts)$/.test(entry.name))
    .map(entry => `tests/${entry.name}`).sort()
}

function createPlan(moduleRoot) {
  const files = discoverTests(moduleRoot), assignments = new Map(), commands = []
  function add(id, args, testFiles) {
    for (const file of testFiles) {
      if (!files.includes(file)) throw new Error(`Loader ${id} references an absent test ${file}`)
      if (assignments.has(file)) throw new Error(`Test assigned twice ${file}`)
      assignments.set(file, id)
    }
    commands.push({ id, args, testFiles })
  }
  add('alarm-workspace', ['scripts/test-alarm-workspace.mjs'], alarmTests.map(file => `tests/${file}`))
  add('system-monitor', ['scripts/test-system-monitor.mjs'], monitorTests.map(file => `tests/${file}`))
  for (const file of files) {
    const name = path.basename(file)
    if (/^device.*\.test\.ts$/.test(name) || agentTests.has(name)) {
      add(name, ['scripts/run-agent-tool-tests.mjs', file], [file])
    }
  }
  const direct = files.filter(file => !assignments.has(file))
  if (direct.length) add('node-tests', ['--test', '--test-concurrency=4', ...direct], direct)
  const missing = files.filter(file => !assignments.has(file))
  if (missing.length) throw new Error(`Tests missing from the plan ${missing.join(', ')}`)
  return { schemaVersion: 1, moduleRoot, files, commands }
}

function parseSummary(output) {
  const summary = Object.fromEntries(summaryKeys.map(key => [key, 0]))
  for (const [, key, value] of output.matchAll(/^# (tests|suites|pass|fail|cancelled|skipped|todo) (\d+)\s*$/gm)) {
    summary[key] = Number(value)
  }
  return summary
}

function saveJson(filename, value) {
  writeFileSync(filename, JSON.stringify(value, null, 2) + '\n')
}

function runPlan(plan, outputDirectory) {
  mkdirSync(outputDirectory, { recursive: true })
  saveJson(path.join(outputDirectory, 'plan.json'), plan)
  const result = {
    schemaVersion: 1, nodeVersion: process.version, moduleRoot: plan.moduleRoot,
    startedAt: new Date().toISOString(), completedAt: undefined,
    testFileCount: plan.files.length, commandCount: plan.commands.length,
    totals: Object.fromEntries(summaryKeys.map(key => [key, 0])), commands: [],
    inventory: { added: [], removed: [] }, success: false,
  }
  process.stdout.write(`Regression plan covers ${plan.files.length} test files in ${plan.commands.length} commands\n`)
  process.stdout.write(`Full logs and reports saved in ${outputDirectory}\n`)
  for (const [index, command] of plan.commands.entries()) {
    const logFile = path.join(outputDirectory, `${String(index + 1).padStart(2, '0')}-${command.id}.log`)
    const descriptor = openSync(logFile, 'w'), startedAt = Date.now()
    let child
    try {
      child = spawnSync(process.execPath, command.args, {
        cwd: plan.moduleRoot,
        env: { ...process.env, FORCE_COLOR: '0', NODE_DISABLE_COLORS: '1' },
        stdio: ['ignore', descriptor, descriptor],
      })
    } finally {
      closeSync(descriptor)
    }
    const output = readFileSync(logFile, 'utf8'), totals = parseSummary(output)
    const status = child.status ?? 1
    const execution = {
      ...command, logFile, status, signal: child.signal,
      error: child.error?.message, durationMs: Date.now() - startedAt, totals,
    }
    result.commands.push(execution)
    for (const key of summaryKeys) result.totals[key] += totals[key]
    process.stdout.write(`[${index + 1}/${plan.commands.length}] ${command.id} exit=${status} tests=${totals.tests} pass=${totals.pass} fail=${totals.fail}\n`)
    if (status !== 0) {
      process.stderr.write(output)
      if (child.error) process.stderr.write(child.error.message + '\n')
      if (child.signal) process.stderr.write(`Terminated by ${child.signal}\n`)
    }
    saveJson(path.join(outputDirectory, 'summary.json'), result)
  }
  const currentFiles = discoverTests(plan.moduleRoot)
  result.inventory.added = currentFiles.filter(file => !plan.files.includes(file))
  result.inventory.removed = plan.files.filter(file => !currentFiles.includes(file))
  result.success = result.commands.every(command => command.status === 0)
    && !result.inventory.added.length && !result.inventory.removed.length
  result.completedAt = new Date().toISOString()
  saveJson(path.join(outputDirectory, 'summary.json'), result)
  process.stdout.write(JSON.stringify({ ...result.totals, testFiles: result.testFileCount, inventory: result.inventory, success: result.success }, null, 2) + '\n')
  return result.success
}

try {
  const options = readOptions(), plan = createPlan(options.moduleRoot)
  if (options.list) process.stdout.write(JSON.stringify(plan, null, 2) + '\n')
  else {
    const output = options.output ?? mkdtempSync(path.join(tmpdir(), 'device-manager-regression-'))
    process.exitCode = runPlan(plan, output) ? 0 : 1
  }
} catch (error) {
  process.stderr.write((error instanceof Error ? error.stack : String(error)) + '\n')
  process.exitCode = 1
}
