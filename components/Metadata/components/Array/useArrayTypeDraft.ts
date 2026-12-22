import { computed, ref, watch } from 'vue'
import { cloneDeep } from 'lodash-es'
import { Form, type FormInstance } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { MetadataItem, MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'

export interface ArrayTypeDraft {
  type?: string
  scale?: number
  expands: { maxLength?: number }
  boolean: { trueText: string; trueValue: string | number | boolean; falseText: string; falseValue: string | number | boolean }
  format?: string
  enum: { multiple?: boolean; elements: NonNullable<MetadataValueType['elements']> }
  elementType: MetadataValueType
  properties: MetadataItem[]
}
interface ValidatableRows { validate(): Promise<MetadataItem[] | false> }
interface ValidatableEnum { validate(): Promise<boolean> }

/** 嵌套值始终复制到本次弹层会话，取消不会回写父级对象。 */
export function createArrayTypeDraft(value: MetadataValueType, t: (key: string) => string): ArrayTypeDraft {
  return {
    type: value.type, scale: value.scale,
    expands: { maxLength: value.maxLength ?? value.expands?.maxLength },
    boolean: {
      trueText: value.trueText ?? t('Array.index.399995-3'), trueValue: value.trueValue ?? 'true',
      falseText: value.falseText ?? t('Array.index.399995-4'), falseValue: value.falseValue ?? 'false',
    },
    format: value.format,
    enum: { multiple: value.multiple, elements: cloneDeep(value.elements ?? []) },
    elementType: cloneDeep(value.type === 'array' ? value.elementType ?? {} : {}),
    properties: cloneDeep(value.properties ?? []),
  }
}

/** 原类型的未知扩展保持原值，改变类型时只携带新类型的有效字段。 */
export function serializeArrayTypeDraft(data: ArrayTypeDraft, original: MetadataValueType): MetadataValueType {
  const value: MetadataValueType = data.type === original.type ? cloneDeep(original) : {}
  value.type = data.type
  switch (data.type) {
    case 'float': case 'double': value.scale = data.scale; break
    case 'boolean': Object.assign(value, data.boolean); break
    case 'enum': value.elements = cloneDeep(data.enum.elements); value.multiple = data.enum.multiple; break
    case 'string': case 'password': value.expands = { ...value.expands, ...data.expands }; break
    case 'date': value.format = data.format; break
    case 'object': value.properties = cloneDeep(data.properties); break
    case 'array': value.elementType = cloneDeep(data.elementType); break
  }
  return value
}

/** 管理旧数组参数弹层的草稿、嵌套校验和确认边界。 */
export function useArrayTypeDraft(props: { value: MetadataValueType }, emit: {
  (event: 'update:value', value: MetadataValueType): void
  (event: 'confirm', value: MetadataValueType): void
  (event: 'cancel'): void
}) {
  const { t } = useI18n()
  const formItemContext = Form.useInjectFormItemContext()
  const formRef = ref<FormInstance>()
  const enumTableRef = ref<ValidatableEnum>()
  const tableRef = ref<ValidatableRows>()
  const visible = ref(false)
  const saving = ref(false)
  const formData = ref(createArrayTypeDraft(props.value, t))
  const rules = [{ required: true, message: t('Array.index.399995-5'), trigger: 'change' as const }]
  const showDouble = computed(() => ['float', 'double'].includes(formData.value.type ?? ''))
  const showString = computed(() => ['string', 'password'].includes(formData.value.type ?? ''))
  const showBoolean = computed(() => formData.value.type === 'boolean')
  const showDate = computed(() => formData.value.type === 'date')
  const showEnum = computed(() => formData.value.type === 'enum')
  const showArray = computed(() => formData.value.type === 'array')
  const showObject = computed(() => formData.value.type === 'object')
  const initValue = () => { formData.value = createArrayTypeDraft(props.value, t) }
  const onCancel = () => { formRef.value?.resetFields(); initValue(); emit('cancel') }
  const TypeChange = (extra: ArrayTypeDraft['boolean']) => {
    if (Object.keys(extra).length) formData.value.boolean = { ...extra }
  }
  const onOk = async () => {
    if (saving.value) return
    saving.value = true
    try {
      if (!await formRef.value?.validate()) return
      // 任一嵌套校验失败都必须阻止确认，隐藏分支的旧 ref 不参与当前类型校验。
      if (showEnum.value && enumTableRef.value && !await enumTableRef.value.validate()) return
      if (showObject.value && tableRef.value) {
        const rows = await tableRef.value.validate()
        if (!rows) return
        formData.value.properties = rows
      }
      const value = serializeArrayTypeDraft(formData.value, props.value)
      emit('update:value', value)
      emit('confirm', value)
      formItemContext.onFieldChange()
      visible.value = false
    } catch {
      // 表单及嵌套编辑器负责展示字段错误，失败保留弹层和草稿。
    } finally { saving.value = false }
  }
  watch(() => props.value, initValue, { deep: true })
  return { $t: t, formRef, enumTableRef, tableRef, visible, formData, rules, showDouble, showString,
    showBoolean, showDate, showEnum, showArray, showObject, onOk, onCancel, TypeChange }
}
