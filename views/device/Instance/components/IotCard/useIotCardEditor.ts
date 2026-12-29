import { computed, onScopeDispose, reactive, ref, toRaw, watch, type PropType, type ExtractPropTypes, type SetupContext } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { queryPlatformNoPage, validateId, add, edit } from '../../../../../api/iot-card/cardManagement'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { OperatorList, TypeList } from './data'
import { useI18n } from 'vue-i18n'
import type { IotNetworkCard } from './iotCardTypes'
export const IotCardEditorProps = { type: String, data: { type: Object as PropType<IotNetworkCard>, default: undefined } } as const
export type IotCardEditorProps = ExtractPropTypes<typeof IotCardEditorProps>
export type IotCardEditorEvents = ['change']
interface CardDraft { id: string; iccId: string; platformConfigId?: string; operatorName?: string; cardType?: string; describe: string }

/** 物联卡草稿与平台选项分别加载，校验和提交共用锁，失败保留输入。 */
export function useIotCardEditor(props: Readonly<IotCardEditorProps>, emit: SetupContext<IotCardEditorEvents>['emit']) {
  const { t: $t } = useI18n(), formRef = ref<FormInstance>()
  const btnLoading = ref(false), failed = ref(false), platformsLoading = ref(false)
  const platformConfigCacheList = ref<{ id: string; name: string; operatorName?: string }[]>([])
  const empty = (): CardDraft => ({ id: '', iccId: '', platformConfigId: undefined, operatorName: undefined, cardType: undefined, describe: '' })
  const modelRef = reactive(empty())
  let disposed = false, version = 0
  async function vailIccId(_rule: Rule, value: string) {
    if (!value || props.type !== 'add') return
    const response = await validateId(value)
    if (response.status !== 200) throw new Error($t('IotCard.Save.570033-16'))
    if (!response.result?.passed) throw new Error(response.result?.reason || $t('IotCard.Save.570033-16'))
  }
  const rules = computed<Record<string, Rule[]>>(() => ({
    id: [{ required: true, message: $t('IotCard.Save.570033-5') }, { max: 64, message: $t('IotCard.Save.570033-17') }, { validator: vailIccId, trigger: 'blur' }],
    iccId: [{ required: true, message: $t('IotCard.Save.570033-7') }, { max: 64, message: $t('IotCard.Save.570033-17') }],
    platformConfigId: [{ required: true, message: $t('IotCard.Save.570033-11') }],
    operatorName: [{ required: true, message: $t('IotCard.Save.570033-9') }],
    cardType: [{ required: true, message: $t('IotCard.Save.570033-13') }],
  }))
  const platformConfigList = computed(() => platformConfigCacheList.value.filter(item => item.operatorName === modelRef.operatorName).map(item => ({ label: item.name, value: item.id })))
  function filterOption(input: string, option?: object) { return !!option && 'label' in option && typeof option.label === 'string' && option.label.toLowerCase().includes(input.toLowerCase()) }
  async function loadPlatforms() {
    platformsLoading.value = true
    try {
      const response = await queryPlatformNoPage({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ column: 'state', value: 'enabled' }] })
      if (disposed) return
      if (response.status !== 200) throw new Error('card-platform')
      platformConfigCacheList.value = response.result || []
    } catch { if (!disposed) failed.value = true }
    finally { if (!disposed) platformsLoading.value = false }
  }
  watch(() => props.data, source => {
    version++
    Object.keys(modelRef).forEach(key => Reflect.deleteProperty(modelRef, key))
    const cardType = typeof source?.cardType === 'object' ? source.cardType.value : source?.cardType
    Object.assign(modelRef, empty(), source, { cardType })
  }, { immediate: true })
  function handleCancel() { version++; emit('change', false); formRef.value?.resetFields() }
  async function handleOk() {
    if (btnLoading.value) return
    const current = version
    btnLoading.value = true; failed.value = false
    try {
      try { await formRef.value?.validate() } catch { return }
      if (disposed || current !== version) return
      const payload = { ...toRaw(modelRef) }
      const response = props.type === 'add' ? await add(payload) : await edit(payload)
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('card-save')
      onlyMessage($t('IotCard.Save.570033-18')); emit('change', true); formRef.value?.resetFields()
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) btnLoading.value = false }
  }
  void loadPlatforms()
  onScopeDispose(() => { disposed = true; version++ })
  return { OperatorList, TypeList, $t, btnLoading, failed, platformsLoading, formRef, modelRef, rules, filterOption, platformConfigList, handleCancel, handleOk, loadPlatforms }
}
