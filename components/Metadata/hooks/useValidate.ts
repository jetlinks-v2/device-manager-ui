import { computed, ref, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import Schema, { type ValidateError } from 'async-validator'
import { cloneDeep } from 'lodash-es'
import { handlePureRecord, collectValidateRules } from '../utils'
import type { ColumnsType } from '../utils'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'

export interface ErrorItem {
  message: string
  __serial: number
  __dataIndex: number
  field: string
  filedValue?: unknown
  groupId?: string
}
export interface OptionsType {
  onError?: (errors: ErrorItem[][]) => void
  onSuccess?: () => void
  onEdit?: (item?: MetadataItem) => void
  validateRowKey?: boolean
}
type ValidationResult = { valid: true; value: MetadataItem } | { valid: false; errors: ErrorItem[] }

/** 异步字段校验按输入顺序汇总；校验期间继续编辑不会改变本次提交快照。 */
export function useValidate(dataSource: Ref<MetadataItem[]>, columns: MaybeRefOrGetter<ColumnsType>, rowKey: string, options: OptionsType = {}) {
  const errorMap = ref<Record<string, string>>({})
  const rules = computed(() => collectValidateRules(toValue(columns)))
  const validateRow = (schema: Schema, value: MetadataItem, index: number): Promise<ValidationResult> => new Promise(resolve => {
    schema.validate(value, { firstFields: true }, (errors: ValidateError[] | null) => {
      if (errors?.length) resolve({ valid: false, errors: errors.map(error => ({ message: error.message || '', field: error.field || '',
        __serial: value.__serial, __dataIndex: index, filedValue: error.fieldValue, groupId: value.expands?.groupId })) })
      else resolve({ valid: true, value })
    })
  })
  const validateItem = async (data: MetadataItem, index = 0) => {
    const result = await validateRow(new Schema(rules.value), cloneDeep(data), index)
    if (!result.valid) return Promise.reject(result.errors)
    return result.value
  }
  const validate = async () => {
    const snapshot = cloneDeep(dataSource.value), schema = new Schema(rules.value)
    const results = await Promise.all(snapshot.map((row, index) => options.validateRowKey || row[rowKey]
      ? validateRow(schema, row, index) : Promise.resolve(undefined)))
    const errors = results.flatMap(result => result && !result.valid ? [result.errors] : [])
    if (errors.length) { options.onError?.(errors); return Promise.reject(errors) }
    options.onSuccess?.()
    return results.flatMap(result => result?.valid ? [handlePureRecord(result.value)] : [])
  }
  return { validate, validateItem, errorMap, rules }
}
