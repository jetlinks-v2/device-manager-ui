import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { publicExportNames } from './graph.mjs'
import { inspectRules, inspectDocumentLinks } from './rules.mjs'
const relativeModule = (state, file) => file.startsWith(state.moduleRoot) ? file.slice(state.moduleRoot.length) : file
const role = record => ({ page: '页面布局与业务接线', component: '展示与局部交互', hook: '响应式业务会话', api: '请求与接口契约', service: '业务编排', data: '类型、配置与数据转换', store: '跨页面状态', support: '领域支撑' })[record.layer]

/** 完整明细保留在 JSON，统计不把源码字符串匹配当成业务行为覆盖率。 */
export function createReport(state) {
  const serializeRecord = ({ templateShape, contracts, imports, ...record }) => ({ ...record,
    contracts: { props: contracts.props, emits: contracts.emits, expose: contracts.expose },
    // 用旧口径计算依赖指纹，新增渲染证据不能让所有组件都被标记为已重构。
    dependencyHash: createHash('sha256').update(JSON.stringify(imports.map(({ renderUsage, reexport, ...edge }) => edge))).digest('hex'),
    imports: imports.map(({ names, ...edge }) => edge),
  })
  const files = [...state.records.values()].map(serializeRecord)
  // 包含公开入口，便于基线比较导出及动态注册契约。
  for (const entry of state.entries) if (!files.some(file => file.file === entry.file)) files.push(serializeRecord(entry))
  const components = files.filter(record => record.component)
  const issues = inspectRules(state)
  const docPaths = []
  try { readFileSync(join(state.root, state.moduleRoot, 'README.md')); docPaths.push(state.moduleRoot + 'README.md') } catch {}
  const docsRoot = join(state.root, state.moduleRoot, 'docs')
  try { for (const entry of readdirSync(docsRoot, { withFileTypes: true })) if (entry.isFile() && entry.name.endsWith('.md')) docPaths.push(state.moduleRoot + 'docs/' + entry.name) } catch {}
  docPaths.sort()
  issues.push(...inspectDocumentLinks(state.root, docPaths))
  const entrySummary = Object.fromEntries(Object.entries(state.entryDepths).map(([group, entries]) => {
    const total = key => entries.reduce((sum, entry) => sum + entry[key], 0)
    return [group, { entries: entries.length, paths: total('paths'), aboveFive: total('aboveFive'), actualAboveFive: total('actualAboveFive'),
      staticDepth: Math.max(0, ...entries.map(entry => entry.staticDepth)), actualDepth: Math.max(0, ...entries.map(entry => entry.actualDepth)) }]
  }))
  return { schemaVersion: 1, moduleName: state.moduleName, moduleRoot: state.moduleRoot,
    scope: { seeds: state.paths, directories: state.paths.filter(path => path.endsWith('/')), linkedFiles: state.paths.filter(path => !path.endsWith('/')), dependencyClosure: true, includesTypeDeclarations: true, synchronousCyclesExcludeLazyAndExplicitTypeImports: true },
    metrics: { sources: files.length, components: components.length, vue: components.filter(record => record.file.endsWith('.vue')).length,
      jsx: components.filter(record => record.file.endsWith('.jsx')).length, tsx: components.filter(record => record.file.endsWith('.tsx')).length,
      componentsAbove300: components.filter(record => record.lines > 300).length,
      componentApiImportFiles: components.filter(record => record.imports.some(edge => !edge.typeOnly && edge.api)).length,
      componentApiCalls: components.reduce((sum, record) => sum + record.calls.length, 0),
      publicImportUses: state.publicUses.filter(use => use.mode === 'import').reduce((sum, use) => sum + use.consumers.length, 0),
      publicGlobalUses: state.publicUses.filter(use => use.mode === 'global').reduce((sum, use) => sum + use.consumers.length, 0),
      explicitAny: files.reduce((sum, record) => sum + record.any, 0), bypasses: files.reduce((sum, record) => sum + record.bypasses.length, 0),
      synchronousCycles: state.cycles.length, crossModulePrivateImports: issues.filter(issue => issue.code === 'cross-module-private-import').length,
      upwardApiImports: issues.filter(issue => issue.code === 'api-upward-import').length,
      upwardUtilsImports: issues.filter(issue => issue.code === 'utils-upward-import').length,
      similarImplementationCandidates: state.similarities.length, externalConsumers: state.externalConsumers.length,
      definiteIssues: issues.filter(issue => issue.severity === 'error').length, reviewCandidates: issues.filter(issue => issue.severity === 'review').length },
    info: { dynamicCoverage: state.dynamicCoverage, entrySummary },
    entryDepths: state.entryDepths, dynamicTabs: state.dynamicTabs, hookCycles: state.hookCycles,
    publicExports: Object.fromEntries(['index.ts', 'components/Metadata/index.ts', 'components/ThingModelEditor/index.ts'].map(file => [state.moduleRoot + file, publicExportNames(state, state.moduleRoot + file)])),
    issues, cycles: state.cycles, similarities: state.similarities, entries: state.entries.map(({ file, registrations, routeAliases, globs, exports }) => ({ file, registrations, routeAliases, globs, exports })), externalConsumers: state.externalConsumers,
    publicUses: state.publicUses, files: files.sort((a, b) => a.file.localeCompare(b.file)) }
}
const cell = value => String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ')
const sourceLink = (state, file, label = relativeModule(state, file)) => existsSync(join(state.root, file)) ? `[${label}](${relative(state.moduleRoot + 'docs', file)})` : `\`${label}\``

/** 治理清单由真实记录生成，每个组件都有前后实现、调用者、依赖、风险和契约证据。 */
export function renderInventory(state, current, baseline) {
  const before = new Map((baseline?.files || []).map(record => [record.file, record]))
  const after = new Map(current.files.map(record => [record.file, record]))
  const rows = [...new Set([...before.keys(), ...after.keys()])].filter(file => (after.get(file) || before.get(file)).component).sort()
  const lines = ['<!-- 由 node scripts/audit-management.mjs --write-doc 生成，源码与入口以当前扫描结果为准。 -->', '# 产品与设备组件治理清单', '',
    '本清单覆盖产品、传统设备入口、统一设备入口、共用物模型及它们的模块内依赖。固件任务只纳入本次设备选择联动的精确文件，列表见 JSON 的 scope.linkedFiles，不扩展其它固件目录。治理范围由目录种子和实际导入闭包共同确定。动态注册与跨模块消费者单列保存，源码扫描只能确认结构事实，运行时权限、后端链路和视觉行为需要配套回归。', '',
    '完整逐文件记录见 [architecture-report.json](architecture-report.json)，其中包含类型、API、生命周期调用、业务 Store、调用者、显式懒加载、循环、公共组件复用与精确问题位置。' + (baseline ? '旧版记录见 [architecture-baseline.json](architecture-baseline.json)。' : '本次未提供修改前基线。') + '', '', '## 统计口径', '',
    '- Vue、JSX、TSX 计入组件文件数，TSX 配置文件也计入。空行与注释计入总行数，末尾换行不额外增加一行。行数及 componentsAbove300 仅为 Info 观察指标，不参与阻断或违规解决数统计。',
    '- 入口同步深度沿非类型、非懒加载组件引用统计，实际组合深度仅折叠纯默认转出。动态覆盖率按两个详情映射的 Tab 键统计，条件可达性需人工核实。',
    '- API 依赖只统计运行时导入，显式类型导入单列保留。API 调用数来自 TypeScript 调用表达式与导入绑定。',
    '- 同步循环排除显式 type-only 和动态 import 边，递归编辑器的延迟展开保留在明细中。',
    '- 相似结构仅是人工审查候选，不能据此认定业务语义相同。any 为显式 AnyKeyword 数量，继承自三方声明的隐式类型未冒充已消除。',
    '- 公共能力按具名/默认导入与 hostGlobals 模板名分别统计，历史 CheckButton、CardSelect 名称不会自动视为同一契约。', '', '## 扫描对比', '', '| 指标 | 修改前 | 当前 |', '| --- | --- | --- |']
  for (const [name, value] of Object.entries(current.metrics)) lines.push(`| ${name} | ${baseline?.metrics[name] ?? '未提供基线'} | ${value} |`)
  lines.push('', '## 按真实业务场景处理', '', '| 场景 | 真实入口及处理建议 | 必须保留的契约 |', '| --- | --- | --- |',
    '| 产品目录、分类与表卡切换 | ' + sourceLink(state, state.moduleRoot + 'views/device/Product/index.vue') + '；ProductDirectoryResults 使用 VirtualScroll 卡片，每批 24 条，KeepAlive 的 max 为 3。分类和操作分别交给目录 hook 与动作 hook。 | 项目端新增/导入限制、原分类虚拟节点、权限编码及状态操作。 |',
    '| 统一设备搜索与回显 | ' + sourceLink(state, state.moduleRoot + 'views/device/list/unified/useUnifiedDeviceList.ts') + '；统一设备列表按小于 640px 适配表格/卡片，通过游标每批 50 条。编辑筛选值和后端查询值保留各自语义，用纯转换连接。 | 原 URL 参数、固定设备范围、资产权限、0/false、like 和远程 ID 回显。 |',
    '| 新增与编辑 | ' + sourceLink(state, state.moduleRoot + 'views/device/Instance/Save/useDeviceForm.ts') + '；独立草稿、校验前提交锁、旧作用域回执隔离，产品和设备的不同创建流程分别保留。 | 云端创建、看板初始化、动态 instanceSave 扩展及保存/关闭事件。 |',
    '| 物模型分区与复杂类型 | ' + sourceLink(state, state.moduleRoot + 'components/ThingModelEditor/index.vue') + ' 和 ' + sourceLink(state, state.moduleRoot + 'views/device/components/Metadata/Base/hooks/useModelEditor.ts') + '；复用 core 编辑器，领域层只承接权限、继承和持久化。 | 原 metadata 结构、未知扩展、继承标识、分组、快照 accept、未保存确认及独立参考值保存。 |',
    '| 规则调试与实时数据 | ' + sourceLink(state, state.moduleRoot + 'components/FRuleEditor/Debug/useRuleDebug.ts') + '；本地输入通过 emits 更新，主订阅、再次执行订阅和计时器同会话释放。 | 原 Topic、虚拟 ID、产品/设备上下文和规则调试结果格式。 |',
    '| 导入与导出 | ' + sourceLink(state, state.moduleRoot + 'views/device/components/Metadata/Import/useMetadataImport.ts') + ' 和 ' + sourceLink(state, state.moduleRoot + 'views/device/Instance/Import/useDeviceFileImport.ts') + '；转换、保存与 UI 会话分开，失败保留输入，关闭后拒绝旧回写。 | JSON/TSL、Excel/CSV、插件控制器选择、认证与租户/项目上下文。 |',
    '| 传统设备入口及扩展详情 | ' + sourceLink(state, state.moduleRoot + 'views/device/Instance/index.vue') + '；旧 Instance 仍使用 ProTable 与 ProSearch。保留原路由和注册入口，逐项将接入、运行数据和操作收敛到对应职责。表中剩余违规不能作为标准样板。 | InstancePage/InstanceDetailPage、旧菜单与跨模块注册、原 UI 和业务流程。 |',
  )
  lines.push('', '## 页面与组件逐项清单', '', '路径保留表示公开入口保持兼容。新 hook 或子组件列在当前文件的真实依赖中。静态扫描无法证明业务无副作用，表中如实列出 Store、生命周期与 API 事实。风险评估以可达消费者和遗留违规为依据。', '',
    '| 名称及职责 | 原实现 → 当前实现 | 入口、调用者与范围 | API / Store / 生命周期 | 重复、循环及跨层 | 复用与处理 | 风险及必须保留的契约 |', '| --- | --- | --- | --- | --- | --- | --- |')
  for (const file of rows) {
    const original = before.get(file), next = after.get(file), record = next || original
    const callers = (record.consumers || []).filter(item => !item.typeOnly)
    const deps = (record.imports || []).filter(edge => !edge.typeOnly && edge.target).map(edge => relativeModule(state, edge.target))
    const hookDeps = deps.filter(path => /(?:\/hooks\/|\/use[A-Z])/.test(path))
    const problems = current.issues.filter(issue => issue.file === file && issue.severity === 'error')
    const repeated = current.similarities.filter(item => item.files.includes(file)).length
    const source = next ? sourceLink(state, file) : `\`${relativeModule(state, file)}\``
    const action = !next ? '移除；原引用需核验' : !original ? '新增职责单元' : record.lines !== original.lines || record.dependencyHash !== original.dependencyHash ? '按职责重构；入口保留' : '保留现有实现'
    lines.push(`| ${source}<br>${role(record)} | ${original ? original.lines + ' 行' : '无'} → ${next ? next.lines + ' 行' : '已移除'} | ${(record.entryPoints || []).map(cell).join('<br>')}<br>${callers.length} 个运行时调用者；${callers.slice(0, 3).map(item => cell(relativeModule(state, item.file))).join('<br>') || '路由发现、注册或待确认'} | API ${record.calls?.length ?? record.apiCallCount ?? 0}；Store ${record.stores?.length ?? record.storeCount ?? 0}；生命周期 ${record.effects?.length ?? record.effectCount ?? 0} | 相似候选 ${repeated}；${problems.map(issue => cell(issue.code)).join('、') || '无已确定结构违规'} | ${action}<br>公共 ${[...new Set(record.publicReuse || [])].slice(0, 5).map(cell).join('、') || '沿现有组件组合'}<br>${hookDeps.slice(0, 3).map(cell).join('<br>')} | ${problems.length ? '遗留问题需继续治理；' : ''}${callers.length > 1 ? '多消费者兼容；' : ''}保留原 props/emits/ref、路由、权限、API 及视觉交互；具体依赖见 JSON |`)
  }
  lines.push('', '## 公开注册与跨模块引用', '', '| 消费方 | 目标 | 形式 |', '| --- | --- | --- |')
  for (const item of current.externalConsumers) lines.push(`| ${sourceLink(state, item.file, item.file)} | ${sourceLink(state, item.target)} | ${item.typeOnly ? '类型引用' : item.lazy ? '动态导入' : '同步引用'} |`)
  lines.push('', '## 可确定的剩余结构问题', '', '以下每项保留精确源码和位置。完整门禁仍会对它们返回失败，差异门禁单独回答是否增加违规。', '', '| 规则 | 文件 | 位置与事实 |', '| --- | --- | --- |')
  for (const issue of current.issues.filter(issue => issue.severity === 'error')) lines.push(`| ${cell(issue.code)} | ${sourceLink(state, issue.file)} | ${issue.line || ''} ${cell(issue.detail)} |`)
  lines.push('', '## 相似实现审查', '', '相同树形、卡片或请求调用并不意味着业务规则相同。保留产品与设备语义差异，优先通过现有公共组件和纯转换复用。', '')
  for (const candidate of current.similarities) lines.push(`- ${candidate.kind}，${candidate.files.map(file => sourceLink(state, file)).join('、')}`)
  lines.push('', '## 重复执行', '', '```sh', 'node modules/device-manager-ui/scripts/audit-management.mjs --check', 'node modules/device-manager-ui/scripts/audit-management.mjs --baseline /绝对路径/修改前工作区 --check-diff', 'node modules/device-manager-ui/scripts/audit-management.mjs --baseline /绝对路径/修改前工作区 --write-doc', '```', '', '测试、类型诊断和构建结果以本阶段验证文档为准。本清单不把源码结构计数等同于行为测试覆盖。', '')
  return lines.join('\n')
}

/** 基线仅保存比较和原实现盘点所需事实，避免重复保存两份完整依赖明细。 */
export function compactBaseline(report) {
  return { schemaVersion: report.schemaVersion, moduleName: report.moduleName, moduleRoot: report.moduleRoot, scope: report.scope,
    metrics: report.metrics, publicExports: report.publicExports, cycles: report.cycles, similarities: report.similarities,
    issues: report.issues.filter(issue => issue.severity === 'error'),
    entries: report.entries.map(entry => ({ file: entry.file, registrations: entry.registrations })),
    files: report.files.map(record => ({ file: record.file, lines: record.lines, component: record.component, layer: record.layer,
      any: record.any, exports: record.exports, dependencyHash: record.dependencyHash,
      apiCallCount: record.calls?.length ?? record.apiCallCount ?? 0, storeCount: record.stores?.length ?? record.storeCount ?? 0, effectCount: record.effects?.length ?? record.effectCount ?? 0,
      consumers: record.consumers, publicReuse: record.publicReuse,
    })),
  }
}
