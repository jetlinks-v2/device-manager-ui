import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import ts from 'typescript'
import { parse, compileTemplate } from 'vue/compiler-sfc'
const require = createRequire(import.meta.url)
const { baseParse, parserOptions } = createRequire(require.resolve('vue/compiler-sfc'))('@vue/compiler-dom')
const ignored = new Set(['node_modules', 'dist', 'tests', '__tests__', 'scripts', 'coverage', 'public'])
export const normalize = name => name.replaceAll('-', '').toLowerCase()
export const apiPath = /(^|\/)api(\/|\.[cm]?[jt]s$)|\.api\.[cm]?[jt]s$/
const componentPath = /\.(vue|[jt]sx)$/
export const posix = path => path.replaceAll('\\', '/')

/** 源码枚举不读取构建产物；保留声明文件用于类型与导出契约盘点。 */
export function listSources(root, folder) {
  const files = []
  if (!existsSync(join(root, folder))) return files
  const visit = (dir, ancestors = new Set()) => {
    const real = realpathSync(join(root, dir))
    if (ancestors.has(real)) return
    const seen = new Set([...ancestors, real])
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.') || ignored.has(entry.name)) continue
      const path = posix(join(dir, entry.name))
      if (entry.isDirectory() || entry.isSymbolicLink() && statSync(join(root, path)).isDirectory()) visit(path, seen)
      else if (/\.(vue|[cm]?[jt]sx?)$/.test(entry.name)) files.push(path)
    }
  }
  visit(folder)
  return files
}

/** 只解析本地源码引用，包导出与动态注册另行核对，不猜第三方内部结构。 */
export function resolveSource(root, from, specifier, moduleName) {
  let spec = specifier.split('?')[0]
  if (spec.startsWith(`@${moduleName}/`)) spec = `modules/${moduleName}/${spec.slice(moduleName.length + 2)}`
  else if (spec.startsWith('@jetlinks-web-core/')) spec = `jetlinks-web-core/src/${spec.slice(19)}`
  else if (/^@[\w-]+-ui\//.test(spec)) spec = spec.replace(/^@([^/]+)\//, 'modules/$1/')
  else if (spec.startsWith('.')) spec = posix(join(dirname(from), spec))
  else if (spec.startsWith('@/') && from.startsWith('jetlinks-web-core/')) spec = `jetlinks-web-core/src/${spec.slice(2)}`
  else return undefined
  const alternatives = [spec]
  if (/\.js$/.test(spec)) alternatives.push(spec.slice(0, -3))
  for (const candidate of alternatives) {
    for (const suffix of ['', '.ts', '.tsx', '.vue', '.js', '.jsx', '.d.ts', '/index.ts', '/index.tsx', '/index.vue', '/index.js', '/index.jsx']) {
      const path = candidate + suffix
      if (/\.(vue|[cm]?[jt]sx?)$/.test(path) && existsSync(join(root, path))) return path
    }
  }
}

function unwrap(node) {
  while (node && (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node))) node = node.expression
  return node
}

function isTypeStatement(node) {
  if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) return true
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause, names = clause?.namedBindings
    return clause?.isTypeOnly || !clause?.name && names && ts.isNamedImports(names)
      && names.elements.length > 0 && names.elements.every(item => item.isTypeOnly)
  }
  if (ts.isExportDeclaration(node)) return node.isTypeOnly || node.exportClause && ts.isNamedExports(node.exportClause)
    && node.exportClause.elements.length > 0 && node.exportClause.elements.every(item => item.isTypeOnly)
  return false
}

// 只折叠能证明返回同一默认组件的文件。额外运行语句、setup 和实际模板均保留层数。
function defaultForward(statements, imports) {
  const runtime = imports.filter(edge => !edge.typeOnly)
  const [edge] = runtime
  if (runtime.length !== 1 || !componentPath.test(edge.target) || edge.lazy || edge.names.length !== 1) return null
  const [name] = edge.names
  if (name.imported !== 'default') return null
  const [first, last] = statements
  if (statements.length === 1 && ts.isExportDeclaration(first) && name.local === 'default') return { target: edge.target }
  if (statements.length === 2 && ts.isImportDeclaration(first) && ts.isExportAssignment(last) && !last.isExportEquals
    && ts.isIdentifier(last.expression) && last.expression.text === name.local) return { target: edge.target }
  return null
}

function dynamicImports(node) {
  const paths = []
  function find(child) {
    if (ts.isCallExpression(child) && child.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [path] = child.arguments
      paths.push(path && ts.isStringLiteralLike(path) ? path.text : null)
    }
    ts.forEachChild(child, find)
  }
  find(node)
  return paths
}

// 只读取详情 tabs 对象及一层本地常量。两个键可共用一个 loader，无法静态定位的键仍占一个待核实名额。
function readTabs(ast, loc, resolve) {
  const values = new Map()
  for (const statement of ast.statements) if (ts.isVariableStatement(statement)) {
    for (const decl of statement.declarationList.declarations) if (ts.isIdentifier(decl.name)) values.set(decl.name.text, unwrap(decl.initializer))
  }
  const tabs = values.get('tabs')
  if (!tabs || !ts.isObjectLiteralExpression(tabs)) return []
  return tabs.properties.map(property => {
    const name = property.name?.text ?? property.getText(ast)
    let value = unwrap(property.initializer ?? property.name)
    if (value && ts.isIdentifier(value)) value = values.get(value.text)
    const knownLoader = value && ts.isCallExpression(value) && ['defineAsyncComponent', 'loadTab'].includes(value.expression.getText(ast))
    const paths = knownLoader ? dynamicImports(value) : []
    const specifier = paths.length === 1 ? paths[0] : null
    return { name, line: loc(property), specifier, target: specifier ? resolve(specifier) ?? null : null }
  })
}

const resourcePatterns = {
  watches: /^watch(Effect|PostEffect|SyncEffect)?$/,
  lifecycles: /^on(BeforeMount|Mounted|BeforeUpdate|Updated|Activated|Deactivated|BeforeUnmount|Unmounted|ScopeDispose)$/,
  timers: /^(setTimeout|setInterval|requestAnimationFrame)$/,
  subscriptions: /^(subscribe|unsubscribe|unSubscribe)$/,
  listeners: /^(addEventListener|removeEventListener)$/,
}

/** 资源按 Hook 词法范围统计（包括回调），返回面只取该函数自身最大的对象，避免把回调或互斥分支相加。 */
function measureHook(node, name, line, lines, bindings) {
  const resourceCalls = { watches: 0, lifecycles: 0, timers: 0, subscriptions: 0, listeners: 0, apiCalls: 0 }
  let fields = 0, spreads = []
  function visit(child, nested = false) {
    const value = child === node.body ? unwrap(child) : ts.isReturnStatement(child) && unwrap(child.expression)
    if (!nested && value && ts.isObjectLiteralExpression(value) && value.properties.length >= fields + spreads.length) {
      spreads = value.properties.filter(ts.isSpreadAssignment).map(item => item.expression.getText())
      fields = value.properties.length - spreads.length
    }
    if (ts.isCallExpression(child)) {
      const call = child.expression.getText()
      const binding = bindings.get(call.split('.')[0])
      const method = ts.isIdentifier(child.expression) ? binding?.imported ?? call : child.expression.name?.text
      if (binding?.api || binding?.client || call === 'fetch' || call === 'window.fetch') resourceCalls.apiCalls++
      else for (const [kind, pattern] of Object.entries(resourcePatterns)) if (pattern.test(method)) resourceCalls[kind]++
    }
    ts.forEachChild(child, next => visit(next, nested || ts.isFunctionLike(child)))
  }
  visit(node.body)
  const duplicateSpreads = [...new Set(spreads.filter((item, index) => spreads.indexOf(item) !== index))]
  return { name, line, lines, returnedFields: fields, returnedSpreads: spreads.length, spreads, duplicateSpreads, resourceCalls }
}

function matchComponentImports(record, references) {
  const tags = new Set(record.tags.map(normalize))
  const summary = { template: 0, 'script-or-dynamic': 0, unused: 0 }
  for (const edge of record.imports) {
    if (edge.typeOnly || !componentPath.test(edge.target ?? edge.specifier)) continue
    const rendered = edge.names.some(({ local }) => tags.has(normalize(local)))
    const referenced = edge.lazy || edge.reexport || edge.names.some(({ local }) => references.has(local))
    edge.renderUsage = rendered ? 'template' : referenced ? 'script-or-dynamic' : 'unused'
    summary[edge.renderUsage]++
  }
  record.renderUsage = summary
}

/** Vue 模板使用编译器 AST，代码使用 TypeScript AST；相似性只作为人工审查候选。 */
export function analyzeSource(root, file, moduleName) {
  const raw = readFileSync(join(root, file), 'utf8')
  const record = { file, lines: raw.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length,
    component: componentPath.test(file), imports: [], calls: [], effects: [], stores: [], tags: [], any: 0, bypasses: [], exports: [], registrations: [], globals: [], globs: [], routeAliases: [], dynamicComponents: [], contracts: { props: [], emits: [], expose: [], declarations: [] }, parseErrors: [], templateShape: '',
    pureReexport: null, commentLines: 0, functionCount: 0, maxFunctionLines: 0, maxFunctionName: null, hookMetrics: [] }
  const scripts = [], references = new Set(), commentLines = new Set()
  let canForward = record.component, singleChild = false, importsOnly = true
  if (file.endsWith('.vue')) {
    const { descriptor, errors } = parse(raw, { filename: file, sourceMap: false })
    canForward = !descriptor.scriptSetup && !descriptor.template?.src
    record.parseErrors.push(...errors.map(error => typeof error === 'string' ? error : error.message))
    for (const block of [descriptor.script, descriptor.scriptSetup]) if (block) scripts.push({ code: block.content, offset: block.loc.start.line - 1, kind: /^[jt]sx$/.test(block.lang) ? ts.ScriptKind.TSX : ts.ScriptKind.TS })
    if (descriptor.template) {
      try {
        const compiled = compileTemplate({ source: descriptor.template.content, filename: join(root, file), id: file, compilerOptions: { expressionPlugins: ['typescript'] } })
        record.parseErrors.push(...compiled.errors.map(error => typeof error === 'string' ? error : error.message))
        const shape = []
        const expression = text => {
          if (!text) return
          const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text)
          while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
            if (scanner.getToken() === ts.SyntaxKind.Identifier) references.add(scanner.getTokenText())
          }
        }
        const walk = node => {
          if (node.type === 5) expression(node.content.content)
          if (node.type === 1) {
            for (const prop of node.props) if (prop.type === 7) expression(prop.exp?.content)
            record.tags.push(node.tag)
            if (['registrycomponent', 'remotecomponent'].includes(normalize(node.tag))) {
              const code = node.props.find(property => property.type === 6 && property.name === 'code')
              const binding = node.props.find(property => property.type === 7 && property.name === 'bind' && property.arg?.content === 'code')
              record.dynamicComponents.push({ component: node.tag, code: code?.value?.content, expression: binding?.exp?.content })
            }
            shape.push(node.tag + ':' + node.props.filter(prop => prop.type === 7).map(prop => prop.name).sort().join(','))
          }
          for (const child of node.children || []) walk(child)
        }
        const template = baseParse(descriptor.template.content, { ...parserOptions, onError: error => record.parseErrors.push(error.message) })
        walk(template)
        const roots = template.children.filter(child => child.type !== 3 && !(child.type === 2 && !child.content.trim()))
        canForward &&= !roots.length
        const [child] = roots
        singleChild = roots.length === 1 && child.type === 1 && !child.children.length
          && child.props.every(prop => prop.type === 7 && prop.name === 'bind' && !prop.arg && prop.exp?.content === '$attrs')
        record.templateShape = shape.join('|')
      } catch (error) { record.parseErrors.push(error.message) }
    }
  } else scripts.push({ code: raw, offset: 0, kind: /\.[jt]sx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS })
  for (const block of scripts) {
    const ast = ts.createSourceFile(file, block.code, ts.ScriptTarget.Latest, true, block.kind)
    const loc = node => ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + block.offset + 1
    const bindings = new Map(), hookCandidates = []
    const statements = ast.statements.filter(node => !isTypeStatement(node) && !ts.isEmptyStatement(node))
    importsOnly &&= statements.every(ts.isImportDeclaration)
    if (/\/(Instance|Product)\/Detail\/asyncComponent\.ts$/.test(file)) {
      record.tabs = readTabs(ast, loc, spec => resolveSource(root, file, spec, moduleName))
    }
    const addImport = (specifier, names, typeOnly, node, lazy = false) => {
      if (!specifier) return
      const target = resolveSource(root, file, specifier, moduleName)
      const api = apiPath.test(target || specifier) || /(^|\/)api$/.test(specifier)
      const client = ['@jetlinks-web/core', 'axios'].includes(specifier) && names.some(name => /^(request|axios|default)$/.test(name.imported))
      const edge = { specifier, target, names, typeOnly, lazy, api, client, line: loc(node) }
      if (ts.isExportDeclaration(node)) edge.reexport = true
      record.imports.push(edge)
      if (!typeOnly && !edge.reexport) for (const name of names) bindings.set(name.local, { api, client, imported: name.imported })
    }
    function visit(node) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) record.tags.push(node.tagName.getText(ast))
      if (ts.isIdentifier(node) && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
        && !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)) references.add(node.text)
      if (ts.isFunctionLike(node) && node.body) {
        const line = loc(node)
        const lines = ast.getLineAndCharacterOfPosition(node.end - 1).line + block.offset + 2 - line
        const name = (ts.isVariableDeclaration(node.parent) ? node.parent.name : node.name ?? node.parent.name)?.getText(ast) ?? '<anonymous>'
        record.functionCount++
        if (lines > record.maxFunctionLines) {
          record.maxFunctionLines = lines
          record.maxFunctionName = name
        }
        const declaration = ts.isVariableDeclaration(node.parent) ? node.parent.parent.parent : node
        if (/^use[A-Z]/.test(name) && ts.isSourceFile(declaration.parent)) {
          hookCandidates.push({ node, name, line, lines })
        }
      }
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause, names = []
        if (clause?.name) names.push({ imported: 'default', local: clause.name.text })
        if (ts.isNamespaceImport(clause?.namedBindings ?? node)) names.push({ imported: '*', local: clause.namedBindings.name.text })
        if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) for (const item of clause.namedBindings.elements) if (!item.isTypeOnly) names.push({ imported: item.propertyName?.text || item.name.text, local: item.name.text })
        addImport(node.moduleSpecifier.text, names, !!isTypeStatement(node), node)
        return
      }
      if (ts.isExportDeclaration(node)) {
        const names = node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements.map(item => ({ imported: item.propertyName?.text || item.name.text, local: item.name.text, typeOnly: item.isTypeOnly })) : [{ imported: '*', local: '*' }]
        const specifier = node.moduleSpecifier?.text
        record.exports.push(...names.map(name => ({ name: name.local, imported: name.imported, typeOnly: !!node.isTypeOnly || !!name.typeOnly, specifier, target: specifier ? resolveSource(root, file, specifier, moduleName) : undefined })))
        if (specifier) addImport(specifier, names.filter(item => !item.typeOnly), !!isTypeStatement(node), node)
      }
      if (node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword) && !ts.isExportDeclaration(node)) {
        if (ts.isVariableStatement(node)) { for (const declaration of node.declarationList.declarations) if (ts.isIdentifier(declaration.name)) record.exports.push({ name: declaration.name.text, typeOnly: false }) }
        else if (node.name) record.exports.push({ name: node.name.text, typeOnly: ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) })
        if (node.modifiers.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword)) record.exports.push({ name: 'default', typeOnly: false })
      }
      if (ts.isExportAssignment(node)) record.exports.push({ name: 'default', typeOnly: false })
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && /Globals$/.test(node.name.text)) {
        const value = unwrap(node.initializer)
        if (value && ts.isObjectLiteralExpression(value)) for (const property of value.properties) if (property.name) record.globals.push(property.name.text || property.name.getText(ast))
      }
      if (ts.isCallExpression(node)) {
        const name = node.expression.getText(ast)
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword || name === 'require') {
          if (node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) addImport(node.arguments[0].text, [], false, node, true)
        }
        if (['defineProps', 'defineEmits', 'defineExpose'].includes(name)) {
          const kind = name === 'defineProps' ? 'props' : name === 'defineEmits' ? 'emits' : 'expose'
          const argument = node.arguments[0] || node.typeArguments?.[0]
          record.contracts.declarations.push({ kind, source: node.getText(ast), line: loc(node) })
          if (argument && ts.isObjectLiteralExpression(argument)) record.contracts[kind].push(...argument.properties.map(property => property.name?.text).filter(Boolean))
          if (argument && ts.isTypeLiteralNode(argument)) record.contracts[kind].push(...argument.members.map(member => member.name?.text).filter(Boolean))
          if (argument && ts.isArrayLiteralExpression(argument)) record.contracts[kind].push(...argument.elements.filter(ts.isStringLiteralLike).map(item => item.text))
        }
        if (name === 'import.meta.glob' && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) record.globs.push({ pattern: node.arguments[0].text, line: loc(node) })
        const binding = bindings.get(name.split('.')[0])
        if (binding?.api || binding?.client || name === 'fetch' || name === 'window.fetch') record.calls.push({ name, line: loc(node), client: !!binding?.client || name.endsWith('fetch') })
        if (/^(watch(Effect)?|onMounted|onActivated|onDeactivated|onScopeDispose|setTimeout|setInterval|.*\.(subscribe|addEventListener|removeEventListener|unSubscribe))$/.test(name)) record.effects.push({ name, line: loc(node) })
      }
      if (ts.isPropertyAssignment(node) && ts.isCallExpression(node.initializer) && node.initializer.expression.getText(ast) === 'defineAsyncComponent') {
        const imports = dynamicImports(node.initializer).filter(Boolean)
        const owners = []
        for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
          if (ts.isPropertyAssignment(parent)) owners.push(parent.name.text || parent.name.getText(ast))
          if (ts.isObjectLiteralExpression(parent)) for (const field of parent.properties) if (ts.isPropertyAssignment(field) && ['id', 'key', 'code'].includes(field.name.text) && ts.isStringLiteralLike(field.initializer)) owners.push(field.name.text + '=' + field.initializer.text)
        }
        record.registrations.push({ name: node.name.text || node.name.getText(ast), registry: owners.reverse().join('/'), paths: imports.map(path => resolveSource(root, file, path, moduleName)), line: loc(node) })
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isElementAccessExpression(node.left) && ts.isStringLiteralLike(node.left.argumentExpression)) {
        for (const path of dynamicImports(node.right).filter(Boolean)) {
          record.routeAliases.push({ code: node.left.argumentExpression.text, target: resolveSource(root, file, path, moduleName), line: loc(node) })
        }
      }
      if (node.kind === ts.SyntaxKind.AnyKeyword) record.any++
      ts.forEachChild(node, visit)
    }
    visit(ast)
    if (canForward && scripts.length === 1) record.pureReexport = defaultForward(statements, record.imports)
    for (const { node, name, line, lines } of hookCandidates) {
      const exported = record.exports.some(item => !item.typeOnly && !item.specifier && (item.imported ?? item.name) === name)
        || ast.statements.some(item => ts.isExportAssignment(item) && item.expression.getText(ast) === name)
      if (exported) record.hookMetrics.push(measureHook(node, name, line, lines, bindings))
    }
    for (const diagnostic of ast.parseDiagnostics) record.parseErrors.push(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, block.code)
    while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
      if (![ts.SyntaxKind.SingleLineCommentTrivia, ts.SyntaxKind.MultiLineCommentTrivia].includes(scanner.getToken())) continue
      const comment = scanner.getTokenText()
      const start = ast.getLineAndCharacterOfPosition(scanner.getTokenPos()).line + block.offset + 1
      const end = ast.getLineAndCharacterOfPosition(scanner.getTextPos() - 1).line + block.offset + 1
      for (let line = start; line <= end; line++) commentLines.add(line)
      for (const match of comment.matchAll(/@ts-(?:ignore|nocheck)|eslint-disable(?:-next-line|-line)?/g)) record.bypasses.push({ token: match[0], line: start })
    }
  }
  record.commentLines = commentLines.size
  matchComponentImports(record, references)
  if (importsOnly && singleChild && record.imports.filter(edge => !edge.typeOnly).length === 1) {
    record.passthroughTarget = record.imports.find(edge => edge.renderUsage === 'template')?.target
  }
  record.stores = record.imports.filter(edge => !edge.typeOnly && /(^|\/)store(\/|$)/.test(edge.target || edge.specifier)).map(edge => edge.specifier)
  return record
}
