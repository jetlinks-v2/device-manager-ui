import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scanArchitecture } from './architecture/graph.mjs'
import { createReport, renderInventory, compactBaseline } from './architecture/report.mjs'
import { compareArchitecture } from './architecture/rules.mjs'

/** 同一入口支持实际工作区与修改前快照，完整检查和仅检查新增违规分开执行。 */
export function auditManagement(options = {}) {
  const root = resolve(options.root || fileURLToPath(new URL('../../..', import.meta.url)))
  const state = scanArchitecture({ root, moduleName: options.moduleName, paths: options.paths })
  const report = createReport(state)
  let baseline
  if (options.baseline) {
    baseline = options.baseline.endsWith('.json') ? JSON.parse(readFileSync(options.baseline, 'utf8'))
      : createReport(scanArchitecture({ root: resolve(options.baseline), moduleName: options.moduleName, paths: options.paths }))
    report.comparison = compareArchitecture(report, baseline)
    report.baselineMetrics = baseline.metrics
  }
  if (options.output) { mkdirSync(dirname(options.output), { recursive: true }); writeFileSync(options.output, JSON.stringify(report) + '\n') }
  if (options.writeDoc) {
    // 本次将重建生成清单，其旧链接不作为重建后报告的失败事实。
    report.issues = report.issues.filter(issue => !(issue.code === 'missing-document-target' && issue.file === report.moduleRoot + 'docs/产品与设备组件治理清单.md'))
    report.metrics.definiteIssues = report.issues.filter(issue => issue.severity === 'error').length
    if (baseline) report.comparison = compareArchitecture(report, baseline)
    const docs = resolve(root, 'modules', report.moduleName, 'docs')
    mkdirSync(docs, { recursive: true })
    writeFileSync(resolve(docs, 'architecture-report.json'), JSON.stringify(report) + '\n')
    if (baseline) writeFileSync(resolve(docs, 'architecture-baseline.json'), JSON.stringify(compactBaseline(baseline)) + '\n')
    writeFileSync(resolve(docs, '产品与设备组件治理清单.md'), renderInventory(state, report, baseline))
  }
  return report
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), options = {}
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (arg === '--root') options.root = args[++index]
    else if (arg === '--module') options.moduleName = args[++index]
    else if (arg === '--paths') options.paths = args[++index].split(',')
    else if (arg === '--baseline') options.baseline = args[++index]
    else if (arg === '--json') options.output = resolve(args[++index])
    else if (arg === '--write-doc') options.writeDoc = true
    else if (arg === '--check') options.check = true
    else if (arg === '--check-diff') options.checkDiff = true
    else throw new Error(`未知参数 ${arg}`)
  }
  if (options.checkDiff && !options.baseline) throw new Error('--check-diff 需要 --baseline')
  const report = auditManagement(options)
  console.log(JSON.stringify({ metrics: report.metrics, baseline: report.baselineMetrics,
    regressions: report.comparison?.regressions.length, resolved: report.comparison?.resolved.length }, null, 2))
  const failures = options.checkDiff ? report.comparison.regressions : options.check ? report.issues.filter(issue => issue.severity === 'error') : []
  for (const issue of failures) console.error(`${issue.code} ${issue.file}${issue.line ? ':' + issue.line : ''} ${issue.detail}`)
  if (failures.length) process.exitCode = 1
}
