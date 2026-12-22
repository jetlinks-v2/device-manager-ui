export interface DiagnosisValueType {
  type: string
  elements?: { text?: string; label?: string; value: unknown }[]
}
export interface DiagnosisInput {
  id: string
  name?: string
  value?: unknown
  valueType: DiagnosisValueType
  required?: boolean
}
export interface DiagnosisMetadataField {
  id: string
  name?: string
  valueType?: DiagnosisValueType
  expands?: { type?: string[]; required?: boolean }
}
export interface DiagnosisMetadata {
  properties?: DiagnosisMetadataField[]
  functions?: (DiagnosisMetadataField & { inputs?: DiagnosisMetadataField[] })[]
}
export type DiagnosisMessageType = 'READ_PROPERTY' | 'WRITE_PROPERTY' | 'INVOKE_FUNCTION'
export interface DiagnosisDraft {
  type?: DiagnosisMessageType
  properties?: string
  function?: string
  inputs: DiagnosisInput[]
  propertyValue?: string
}

/** 空文本不提交，数字零和布尔否仍是有效功能入参。 */
export function diagnosisFunctionParameters(inputs: readonly DiagnosisInput[]): Record<string, unknown> {
  return Object.fromEntries(
    inputs
      .filter((input) => input.value !== undefined && input.value !== null && input.value !== '')
      .map((input) => [input.id, input.value]),
  )
}
/** 枚举优先使用后端 text，布尔文案沿页面当前语言。 */
export function diagnosisInputOptions(type: DiagnosisValueType, t: (key: string) => string) {
  if (type.type === 'enum')
    return (type.elements || []).map((option) => ({
      label: option.text || option.label || String(option.value),
      value: option.value,
    }))
  if (type.type === 'boolean')
    return [
      { label: t('Function.EditTable.273732-1'), value: true },
      { label: t('Function.EditTable.273732-2'), value: false },
    ]
}
