import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { transformSync } from 'esbuild'

const source=readFileSync(new URL('../views/device/Product/hooks/useProductFilters.ts',import.meta.url),'utf8')
const ast=ts.createSourceFile('product.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS)
const names=['collectCategoryScopeIds','normalizeProductSearchTerm']
const hook=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name.text==='useProductFilters')
const declarations=hook.body.statements.filter(node=>ts.isVariableStatement(node)&&node.declarationList.declarations.some(d=>ts.isIdentifier(d.name)&&names.includes(d.name.text)))
const code=transformSync(declarations.map(n=>n.getText(ast)).join('\n'),{loader:'ts'}).code
const tree=[{id:'industry',children:[{id:'gateway',children:[]},{id:'sensor',children:[]}]}]
const normalize=new Function('categoryTree','productUnclassifiedScopeId',code+';return normalizeProductSearchTerm')({value:tree},'__product-unclassified__')

test('a parent category condition includes all of its descendants',()=>{
  const term={column:'classifiedId',termType:'eq',value:'industry',type:'and'}
  assert.deepEqual(normalize(term),{...term,termType:'in',value:['industry','gateway','sensor']})
  assert.equal(term.value,'industry')
})
test('unclassified is an explicit null condition in the normal search pipeline',()=>{
  assert.deepEqual(normalize({column:'classifiedId',termType:'eq',value:'__product-unclassified__'}),{column:'classifiedId',termType:'isnull',value:1})
})
test('nested category conditions preserve the existing boolean expression',()=>{
  const name={column:'name',termType:'like',value:'%Pump%',type:'or'}
  const result=normalize({type:'and',terms:[{column:'classifiedId',termType:'eq',value:'gateway'},name]})
  assert.equal(result.type,'and');assert.deepEqual(result.terms[0].value,['gateway']);assert.deepEqual(result.terms[1],name)
})
