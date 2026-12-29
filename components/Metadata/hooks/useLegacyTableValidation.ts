import { ref, watch, type Ref } from 'vue'
import { useValidate } from './useValidate'
import { useFormContext } from '../context'
import type { ErrorItem } from './useValidate'
import type { LegacyTableProps, LegacyTableField } from '../legacyTable.types'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'

/** 兼容旧字段注册与分组错误定位，延迟定位交由宿主可清理的任务调度。 */
export function useLegacyTableValidation(props: LegacyTableProps, rows: Ref<MetadataItem[]>, onError: (error: ErrorItem) => void, onEdit: () => void) {
  const fields: Record<string, LegacyTableField> = {}
  const fieldsErrMap = ref<Record<string, string>>({})
  const fieldsGroupError = ref<Record<string, Array<Record<string, { message: string; index: string; serial: number }>>>>({})
  const findField = (index: number, name: string) => Object.values(fields).find(field => field.names[0] === index && field.names[1] === name)
  const { rules, validateItem, validate, errorMap } = useValidate(rows, () => props.columns, props.rowKey, {
    onError(errors) {
      const messages: Record<string, string> = {}
      errors.forEach((items, rowIndex) => items.forEach((error, fieldIndex) => {
        const field = findField(error.__dataIndex, error.field)
        field?.showErrorTip(error.message)
        messages[field?.eventKey || `${error.__dataIndex}-${error.field}`] = error.message
        if (!rowIndex && !fieldIndex) onError(error)
      }))
      fieldsErrMap.value = messages
    },
    onSuccess: () => { fieldsErrMap.value = {} },
    onEdit,
    validateRowKey: props.validateRowKey,
  })
  const removeField = (key: string) => { delete fields[key] }
  const removeFieldError = (key: string) => { delete fieldsErrMap.value[key] }
  watch(fieldsErrMap, messages => {
    const grouped: typeof fieldsGroupError.value = {}
    if (props.openGroup) Object.entries(messages).forEach(([key, message]) => {
      const [index] = key.split('-'), row = rows.value[Number(index)], groupId = row?.expands?.groupId
      if (groupId != null) (grouped[groupId] ||= []).push({ [key]: { message, index, serial: row.__serial } })
    })
    fieldsGroupError.value = grouped
  }, { deep: true })
  useFormContext({ dataSource: rows, errorMap, rules, validateItem,
    addField: (key: string, field: LegacyTableField) => { fields[key] = field }, removeField, removeFieldError,
    addFieldError: (key: string, message: string) => { fieldsErrMap.value[key] = message },
  })
  return { validate, fieldsErrMap, fieldsGroupError, removeField, removeFieldError }
}
