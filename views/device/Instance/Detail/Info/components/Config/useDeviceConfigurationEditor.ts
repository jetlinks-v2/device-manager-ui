import { onScopeDispose, reactive, ref, toRaw, watch, type ExtractPropTypes, type PropType, type SetupContext } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { cloneDeep } from 'lodash-es'
import { modify } from '../../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../../store/instance'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useI18n } from 'vue-i18n'
import type { DeviceConfigurationAccess, DeviceConfigurationGateway, DeviceConfigurationGroup, DeviceConfigurationProperty } from './deviceConfiguration'
export const DeviceConfigurationEditorProps = {
  config: { type: Array as PropType<DeviceConfigurationGroup[]>, default: () => [] },
  gatewaysDetail: { type: Array as PropType<DeviceConfigurationGateway[]>, default: () => [] },
  access: { type: Object as PropType<DeviceConfigurationAccess>, default: () => ({}) },
} as const
export type DeviceConfigurationEditorProps = ExtractPropTypes<typeof DeviceConfigurationEditorProps>
export type DeviceConfigurationEditorEvents = ['close', 'save']

/** 配置编辑持有独立草稿，完整等待校验和提交，取消不修改实例配置。 */
export function useDeviceConfigurationEditor(props: Readonly<DeviceConfigurationEditorProps>, emit: SetupContext<DeviceConfigurationEditorEvents>['emit']) {
  const { t: $t } = useI18n(), instanceStore = useInstanceStore(), formRef = ref<FormInstance>()
  const modelRef = reactive<Record<string, unknown>>({}), activeKey = ref<string | undefined>(props.gatewaysDetail[0]?.id)
  const saving = ref(false), failed = ref(false)
  let disposed = false, version = 0
  function getOptions(property: DeviceConfigurationProperty) {
    const type = property.type
    if (type.type === 'enum') return (type.elements || []).map(item => ({ label: item.text, value: item.value }))
    if (type.type === 'boolean') return [{ label: type.falseText, value: type.falseValue }, { label: type.trueText, value: type.trueValue }]
    return undefined
  }
  function getRules(property: DeviceConfigurationProperty): Rule[] {
    const rules: Rule[] = [], expands = property.type.expands
    if (expands?.required) rules.push({ required: true, message: `${$t(property.type.type === 'enum' || property.type.type === 'boolean' ? 'DeviceAccess.index.594346-12' : 'DeviceAccess.index.594346-13')}${property.name}` })
    if (expands?.maxLength) rules.push({ max: expands.maxLength, message: $t('I18n.maxLength', { max: expands.maxLength }) })
    return rules
  }
  watch(() => instanceStore.current?.configuration, source => {
    version++
    Object.keys(modelRef).forEach(key => delete modelRef[key])
    const groups = props.access.provider === 'composite-device-gateway' ? props.gatewaysDetail.flatMap(gateway => gateway.transportDetail?.allConfig || []) : props.config
    for (const group of groups) for (const property of group.properties) modelRef[property.property] = cloneDeep(source?.[property.property])
  }, { immediate: true })
  function onClose() { version++; emit('close'); formRef.value?.resetFields() }
  async function saveBtn() {
    if (saving.value) return
    const current = version, id = instanceStore.current?.id
    if (!id) return
    saving.value = true; failed.value = false
    try {
      try { await formRef.value?.validate() } catch { return }
      if (disposed || current !== version) return
      const response = await modify(id, { id, configuration: cloneDeep(toRaw(modelRef)) })
      if (disposed || current !== version || instanceStore.current?.id !== id) return
      if (response.status !== 200) throw new Error('configuration-save')
      onlyMessage($t('Config.Save.696838-3')); emit('save')
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) saving.value = false }
  }
  onScopeDispose(() => { disposed = true; version++ })
  return { $t, formRef, modelRef, activeKey, saving, failed, getOptions, getRules, onClose, saveBtn }
}
