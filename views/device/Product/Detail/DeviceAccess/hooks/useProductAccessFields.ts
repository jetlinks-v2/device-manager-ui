import { computed, ref, watch } from 'vue'
import { cloneDeep, isEqual } from 'lodash-es'
import Schema from 'async-validator'
import { useI18n } from 'vue-i18n'
import type { InlineEditForm, InlineEditGroup, InlineEditFieldDefinition, InlineEditResult } from '@jetlinks-web-core/components/InlineEditForm'
import type { ConfigMetadata, ConfigProperty } from '../../../typings'

export function useProductAccessFields(props: { groups: ConfigMetadata[]; modelValue: Record<string, unknown>; readonly: boolean }, emit: (event: 'change', value: Record<string, unknown>) => void) {
  const { t } = useI18n()
  const editor = ref<InstanceType<typeof InlineEditForm>[]>([])
  const resetRevision = ref(0)
  const drafts = ref<Record<string, unknown>>({}), confirmed = ref<Record<string, unknown>>({})
  const errors = ref<Record<string, string>>({})
  let previous: Record<string, unknown> = {}
  const properties = computed(() => props.groups.flatMap(group => group.properties || []))
  const property = (key: string) => properties.value.find(item => item.property === key)
  function options(item: ConfigProperty) {
    if (item.type.type === 'enum') return (item.type.elements || []).map(value => ({ label: value.text, value: value.value }))
    if (item.type.type === 'boolean') {
      const type = item.type as ConfigProperty['type'] & { falseText?: string; falseValue?: boolean; trueText?: string; trueValue?: boolean }
      return [{ label: type.falseText, value: type.falseValue }, { label: type.trueText, value: type.trueValue }]
    }
  }
  function display(item: ConfigProperty, value: unknown) {
    return options(item)?.find(option => option.value === value)?.label
      ?? (value == null || value === '' ? t('Product.directory.notSet') : typeof value === 'object' ? JSON.stringify(value) : String(value))
  }
  const groups = computed<InlineEditGroup[]>(() => props.groups.filter(group => group.properties?.length).map((group, index) => ({
    key: String(index), title: group.name, fields: (group.properties || []).map((item): InlineEditFieldDefinition => {
      const kind = item.type.type, choices = options(item)
      const builtin = kind === 'password' ? 'password' : ['string', 'text'].includes(kind) ? 'text'
        : ['int', 'float', 'double', 'number'].includes(kind) && (confirmed.value[item.property] == null || typeof confirmed.value[item.property] === 'number') ? 'number'
        : kind === 'enum' && choices?.every(option => ['string', 'number'].includes(typeof option.value)) ? 'select' : 'custom'
      return {
        key: item.property, label: item.name, editor: builtin, hint: item.description, error: errors.value[item.property],
        initialValue: kind === 'password' ? '' : confirmed.value[item.property],
        value: kind === 'password' && isEqual(drafts.value[item.property], confirmed.value[item.property]) ? '' : drafts.value[item.property],
        displayValue: kind === 'password' ? undefined : display(item, confirmed.value[item.property]),
        secretSet: kind === 'password' && Boolean(confirmed.value[item.property]),
        options: builtin === 'select' ? choices : undefined, readonly: props.readonly,
      }
    }),
  })))
  const messages = computed(() => ({ save: t('Product.access.finishField'), cancel: t('Product.directory.cancel'), empty: t('Product.directory.notSet'), saving: t('Product.access.saving'), failed: t('Product.access.saveFailed') }))
  async function check(values: Record<string, unknown>, items = properties.value) {
    const rules: Record<string, any[]> = {}
    for (const item of items) {
      const field = []
      if (item.type.expands?.required) field.push({ required: true, message: `${t(['enum', 'boolean'].includes(item.type.type) ? 'DeviceAccess.index.594346-12' : 'DeviceAccess.index.594346-13')}${item.name}` })
      if (item.type.expands?.maxLength && typeof values[item.property] === 'string') field.push({ max: Number(item.type.expands.maxLength), message: t('Product.access.maxLength', { max: Number(item.type.expands.maxLength) }) })
      if (field.length) rules[item.property] = field
    }
    await new Schema(rules).validate(values)
  }
  function change(key: string, value: unknown) { delete errors.value[key]; drafts.value[key] = cloneDeep(value) }
  async function submit(key: string, value: unknown): Promise<InlineEditResult> {
    const item = property(key)
    if (!item || props.readonly) return { ok: false }
    try {
      await check({ [key]: value }, [item])
      confirmed.value[key] = cloneDeep(value)
      emit('change', { [key]: cloneDeep(value) })
      return { ok: true }
    } catch (error: any) { return { ok: false, error: error?.errors?.[0]?.message || t('Product.access.validationFailed') } }
  }
  function reset() { resetRevision.value++; errors.value = {}; drafts.value = cloneDeep(props.modelValue); confirmed.value = cloneDeep(props.modelValue); previous = cloneDeep(props.modelValue) }
  async function validate() {
    const values = cloneDeep(props.modelValue)
    for (const item of properties.value) {
      const value = drafts.value[item.property]
      if (Object.hasOwn(drafts.value, item.property) && !(item.type.type === 'password' && value === '')) values[item.property] = cloneDeep(value)
    }
    try { await check(values) }
    catch (error: any) {
      errors.value = Object.fromEntries((error?.errors || []).map((item: { field: string; message: string }) => [item.field, item.message]))
      throw error
    }
    errors.value = {}
    drafts.value = cloneDeep(values); confirmed.value = cloneDeep(values)
    return Object.fromEntries(properties.value.map(item => [item.property, values[item.property]]))
  }
  watch(() => props.modelValue, value => {
    for (const key of new Set([...Object.keys(previous), ...Object.keys(value)])) {
      if (!isEqual(previous[key], value[key])) { delete errors.value[key]; drafts.value[key] = cloneDeep(value[key]); confirmed.value[key] = cloneDeep(value[key]) }
    }
    previous = cloneDeep(value)
  }, { deep: true, immediate: true })
  function edit() { const first = properties.value[0]; if (first) editor.value.forEach(form => form.editField(first.property)) }
  return { editor, groups, messages, property, options, change, submit, validate, reset, resetRevision, edit }
}
