import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { layer } from './graph.mjs'
const privatePath = /^(?:@[^/]+-ui\/|modules\/[^/]+-ui\/)(views|components|hooks|services|store|api)\//
const publicFacades = ['index.ts', 'components/Metadata/index.ts', 'components/ThingModelEditor/index.ts']
const retiredRuleCodes = new Set(['component-lines'])
const utilityPath = /(^|\/)utils(\/|\.[cm]?[jt]s$)|\.utils\.[cm]?[jt]s$/
const uiLayers = new Set(['page', 'component', 'hook'])
const upperLayers = new Set([...uiLayers, 'store'])

// 每条内联 API 导入沿同步运行时边广度优先展开，遇到上层即停止该分支，每个目标只保留最短证据。
function apiViolations(state, file, edge) {
  const target = edge.target
  if (!target) return []
  const path = file + ':' + edge.line + ' → ' + target
  if (/\/api\//.test(file)) {
    return upperLayers.has(layer(target)) || /\/(views|components|store|hooks|composables)\//.test(target) ? [path] : []
  }
  if (upperLayers.has(layer(target)) || dirname(file) !== dirname(target) && /\/(views|components|store)\//.test(target)) return [path]
  if (edge.lazy) return []
  const seen = new Set([file, target]), queue = [{ target, path }], violations = []
  for (const current of queue) {
    for (const next of state.all.get(current.target)?.imports ?? []) {
      if (next.typeOnly || next.lazy || !next.target || seen.has(next.target)) continue
      seen.add(next.target)
      const path = current.path + ':' + next.line + ' → ' + next.target
      if (upperLayers.has(layer(next.target))) violations.push(path)
      else queue.push({ target: next.target, path })
    }
  }
  return violations
}

function reviewStructure(record, state, registered, add) {
  const file = record.file
  for (const hook of record.hookMetrics) {
    const review = (code, detail) => add('review', code, file, hook.name + ' ' + detail, hook.line)
    if (hook.returnedFields + hook.returnedSpreads > 25 || hook.spreads.some(name => /state\b/i.test(name))) {
      review('large-hook-return', hook.returnedFields + ' 个显式字段，展开 ' + hook.spreads.join(', '))
    }
    if (hook.lines > 150) review('large-hook-function', hook.lines + ' 行')
    const kinds = Object.keys(hook.resourceCalls).filter(kind => hook.resourceCalls[kind])
    if (kinds.length >= 3) review('mixed-async-resources', kinds.join(', '))
  }
  if (!record.component || record.pureReexport) return
  const child = state.records.get(record.passthroughTarget)
  if (child?.passthroughTarget) add('review', 'passthrough-component-chain', file, [file, child.file, child.passthroughTarget].join(' → '))
  if (record.lines >= 120 || registered.has(file) || record.entryPoints.length) return
  const consumers = record.consumers.filter(item => !item.typeOnly)
  if (consumers.some(item => item.lazy || !item.file.startsWith(state.moduleRoot) || state.all.get(item.file)?.pureReexport)) return
  const files = new Set(consumers.map(item => item.file))
  if (files.size === 1) add('review', 'single-consumer-short-component', file, consumers[0].file)
}

/** 可确定违规与人工审查候选分开返回，扫描结果不自动删除或合并任何源码。 */
export function inspectRules(state) {
  const issues = []
  const add = (severity, code, file, detail, line) => issues.push({ severity, code, file, detail, ...(line ? { line } : {}) })
  const moduleRoot = state.moduleRoot
  const registered = new Set(Object.values(state.entryDepths).flat().map(entry => entry.file))
  for (const entry of state.entries) for (const edge of entry.imports) if (!edge.typeOnly) registered.add(edge.target)
  for (const file of state.missingEntries) add('error', 'missing-known-entry', file, '已知业务入口缺失')
  for (const tab of state.dynamicTabs) {
    if (tab.specifier?.startsWith('.') && !tab.target) add('error', 'missing-known-entry', tab.file, tab.name + ' → ' + tab.specifier, tab.line)
  }
  for (const record of state.records.values()) {
    const file = record.file
    reviewStructure(record, state, registered, add)
    for (const error of record.parseErrors) add('error', 'source-parse', file, error)
    if (record.component) {
      for (const edge of record.imports.filter(edge => !edge.typeOnly && edge.api)) add('error', 'component-api-import', file, edge.specifier, edge.line)
      for (const edge of record.imports.filter(edge => !edge.typeOnly && edge.client)) add('error', 'component-request-client', file, edge.specifier, edge.line)
      for (const call of record.calls) add('error', 'component-api-call', file, call.name, call.line)
    }
    for (const edge of record.imports.filter(edge => !edge.typeOnly)) {
      if (edge.target?.startsWith('modules/') && !edge.target.startsWith(moduleRoot) && (privatePath.test(edge.target) || privatePath.test(edge.specifier))) add('error', 'cross-module-private-import', file, edge.specifier, edge.line)
      if (record.layer === 'api') {
        for (const path of apiViolations(state, file, edge)) add('error', 'api-upward-import', file, path, edge.line)
      }
      if (utilityPath.test(file) && edge.target && uiLayers.has(layer(edge.target))) {
        add('error', 'utils-upward-import', file, edge.target, edge.line)
      }
      if (record.layer === 'service' && edge.specifier === 'vue') add('review', 'service-vue-state', file, edge.names.map(name => name.local).join(', '), edge.line)
      if (file.startsWith(moduleRoot + 'components/') && edge.target?.startsWith(moduleRoot + 'views/')) add('review', 'module-component-view-import', file, edge.specifier, edge.line)
      if (record.layer === 'data' && utilityPath.test(file) && edge.specifier === 'vue') add('review', 'utility-vue-state', file, edge.names.map(name => name.local).join(', '), edge.line)
      if (/^(\.|@jetlinks-web-core\/|@[^/]+-ui\/)/.test(edge.specifier) && !edge.target && !/\.(json|png|jpe?g|svg|gif|webp|css|less|scss|mjs|woff2?)(\?|$)/.test(edge.specifier)) add('review', 'unresolved-source-import', file, edge.specifier, edge.line)
    }
    for (const bypass of record.bypasses) add('error', 'type-or-lint-bypass', file, bypass.token, bypass.line)
    if (record.contracts?.props.length > 3) add('review', 'large-prop-surface', file, record.contracts.props.join(', '))
    if (record.any) add('review', 'explicit-any', file, String(record.any))
  }
  for (const cycle of state.cycles) add('error', 'synchronous-cycle', cycle[0], cycle.join(' -> '))
  for (const consumer of state.externalConsumers) {
    if (consumer.file.startsWith('jetlinks-web-core/src/components/') && !consumer.typeOnly) add('error', 'core-business-dependency', consumer.file, consumer.target, consumer.line)
  }
  for (const entry of state.entries) {
    const names = new Map()
    for (const registration of entry.registrations) {
      const registrationKey = registration.registry + ':' + registration.name
      const previous = names.get(registrationKey)
      if (previous && JSON.stringify(previous.paths) !== JSON.stringify(registration.paths)) add('error', 'conflicting-registration', entry.file, registration.name, registration.line)
      else if (previous) add('review', 'repeated-registration', entry.file, registration.name, registration.line)
      names.set(registrationKey, registration)
      for (const target of registration.paths) if (!target) add('error', 'missing-registration-source', entry.file, registration.name, registration.line)
    }
  }
  for (const similarity of state.similarities) add('review', similarity.kind, similarity.files[0], similarity.files.join(' | '))
  for (const path of publicFacades) {
    const record = state.all.get(moduleRoot + path)
    if (!record) { add('error', 'missing-public-entry', moduleRoot + path, '公开兼容入口不存在'); continue }
    for (const item of record.exports) if (item.specifier && !item.target) add('error', 'missing-export-source', record.file, item.specifier)
  }
  return issues
}

/** 文档只核验实际本地链接；生成清单和完整 JSON 另由同一份记录渲染。 */
export function inspectDocumentLinks(root, paths) {
  const issues = []
  for (const file of paths) {
    const text = readFileSync(join(root, file), 'utf8').replace(/```[\s\S]*?```/g, '')
    for (const match of text.matchAll(/\[[^\]]*\]\((?:<([^>]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g)) {
      const raw = match[1] || match[2]
      if (/^(?:[a-z]+:|#|\/)/i.test(raw)) continue
      const target = decodeURIComponent(raw.split('#')[0]).replace(/:\d+$/, '')
      if (target && !existsSync(join(root, dirname(file), target))) issues.push({ severity: 'error', code: 'missing-document-target', file, detail: raw })
    }
  }
  return issues
}

/** 基线保留逐文件明细；只有显式开启差异门禁时才以新增违规作为退出条件。 */
export function compareArchitecture(current, baseline) {
  const key = issue => [issue.code, issue.file, issue.detail].join('|')
  const active = issue => issue.severity === 'error' && !retiredRuleCodes.has(issue.code)
  const previous = new Set(baseline.issues.filter(active).map(key))
  const present = new Set(current.issues.filter(active).map(key))
  const regressions = current.issues.filter(issue => active(issue) && !previous.has(key(issue)))
  if (current.metrics.explicitAny > baseline.metrics.explicitAny) regressions.push({ severity: 'error', code: 'any-growth', file: current.moduleRoot, detail: `${baseline.metrics.explicitAny} -> ${current.metrics.explicitAny}` })
  for (const facade of publicFacades) {
    const file = current.moduleRoot + facade
    const old = baseline.files.find(record => record.file === file)
    const next = current.files.find(record => record.file === file)
    if (!old || !next) continue
    const names = new Set(current.publicExports?.[file] || next.exports.map(item => item.name))
    for (const name of baseline.publicExports?.[file] || old.exports.map(item => item.name)) if (name !== '*' && !names.has(name)) regressions.push({ severity: 'error', code: 'removed-public-export', file, detail: name })
  }
  const entries = new Map(current.entries.flatMap(entry => entry.registrations.map(item => [item.registry + ':' + item.name, item])))
  for (const entry of baseline.entries) for (const item of entry.registrations) if (!entries.has(item.registry + ':' + item.name)) regressions.push({ severity: 'error', code: 'removed-registration', file: entry.file, detail: item.name })
  const oldFiles = new Map(baseline.files.map(record => [record.file, record.any]))
  const newFiles = new Map(current.files.map(record => [record.file, record.any]))
  const anyChanges = [...new Set([...oldFiles.keys(), ...newFiles.keys()])].map(file => ({ file, before: oldFiles.get(file) || 0, after: newFiles.get(file) || 0 })).filter(item => item.before !== item.after).map(item => ({ ...item, delta: item.after - item.before })).sort((a, b) => b.delta - a.delta || a.file.localeCompare(b.file))
  return { regressions, anyChanges, resolved: baseline.issues.filter(issue => active(issue) && !present.has(key(issue))) }
}
