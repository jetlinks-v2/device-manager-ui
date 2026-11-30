import assert from 'node:assert/strict'
import { buildQueryFilter, decodeConditionFilterQuery, encodeConditionFilterQuery, type ConditionFilterField } from '@jetlinks-web-core/components/ConditionFilter'
import { latestConditionTerm, type LatestFilterValue } from '../api/deviceLatestData'

const value: LatestFilterValue = {
  source: { kind: 'property', relation: 'self', rootType: 'product', rootId: '产品A',
    metadataId: 'temperature', fieldPath: '', scopeVersion: 'declared-type' },
  operator: 'gt', value: 40, label: '温度', unit: '℃',
}
const fields: ConditionFilterField[] = [{ dataIndex: 'latestValue', title: '最新值', search: {
  type: 'component', defaultTermType: 'eq',
  handleTerms: term => latestConditionTerm(term.value as LatestFilterValue, term.type),
} }]
const terms = [{ column: 'latestValue', termType: 'eq', value },
  { column: 'latestValue', termType: 'eq', type: 'or', value: { ...value, operator: 'isnull', value: undefined } }]
const encoded = encodeConditionFilterQuery(terms, fields)
const restored = decodeConditionFilterQuery(encoded, fields)
assert.equal(restored.length, 2)
assert.equal(restored[0].value.source.rootId, '产品A')
assert.equal(restored[0].value.value, 40)
assert.equal(restored[1].type, 'or')
const query = buildQueryFilter(restored, fields)
assert.equal(query.terms[0].termType, 'latest-value')
assert.equal(query.terms[0].column, 'id')
assert.equal(query.terms[0].value.source.fieldPath, '')
assert.equal(query.terms[0].value.label, undefined)
assert.equal(query.terms[0].value.unit, undefined)
assert.equal(query.terms[1].value.operator, 'isnull')
assert.equal(query.terms[1].type, 'or')
assert.equal(latestConditionTerm({ ...value, value: 0 })?.value.value, 0)
assert.equal(latestConditionTerm({ ...value, value: false })?.value.value, false)
assert.equal(latestConditionTerm(undefined), undefined)
console.log('LATEST_UI_CONTRACT passed')
