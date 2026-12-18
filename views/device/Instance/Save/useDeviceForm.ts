import { onScopeDispose, reactive, ref, watch } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { cloneDeep } from 'lodash-es'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { queryNoPagingPost } from '../../../../api/product'
import { isExists, update, deviceCloudSave } from '../../../../api/instance'
import { device } from '../../../../assets'
import { isInput } from '@device-manager-ui/utils/utils'
import { ensureVisualizationDashboardProject } from '@device-manager-ui/utils/dashboardProject'
import { isSaaS } from '@jetlinks-web-core/utils/consts'
export interface DeviceFormData {
  id?: string; productId?: string; name: string; describe?: string; description?: string
  i18nMessages: Record<string, Record<string, string>>
  configuration: { type?: string }
  masterProductId?: string; masterId?: string; photoUrl: string; devicePhotoUrl?: string
}
interface ProductChoice { id: string; name: string; masterProductId?: string; edgeMasterId?: string; photoUrl?: string }
interface DeviceFormProps { data?: Partial<DeviceFormData>; showId: boolean }
type FormEmit = { (event: 'close'): void; (event: 'save', created: boolean, value: DeviceFormData): void }

/** 旧设备编辑弹窗持有独立草稿，产品选项只初始化一次，提交全流程持有加载锁。 */
export function useDeviceForm(props: DeviceFormProps, emit: FormEmit) {
  const { t } = useI18n(), formRef = ref<FormInstance>()
  const productList = ref<ProductChoice[]>([]), productsLoading = ref(false), loading = ref(false), error = ref('')
  const emptyDraft = (): DeviceFormData => ({ name: '', describe: '', i18nMessages: {}, configuration: { type: 'local' }, photoUrl: device.deviceCard })
  const modelRef = reactive<DeviceFormData>(emptyDraft())
  let disposed = false, generation = 0
  const active = (version: number) => !disposed && generation === version
  const loadProducts = async () => {
    productsLoading.value = true
    try {
      const response = await queryNoPagingPost({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ terms: [{ termType: 'eq', column: 'state', value: 1 }] }] })
      if (!disposed && response.status === 200) productList.value = response.result
    } catch (reason) { if (!disposed) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
    finally { if (!disposed) productsLoading.value = false }
  }
  const vailId = async (_rule: object, value: string) => {
    if (props.data?.id || !value) return
    if (!isInput(value)) throw new Error(t('Save.index.912481-17'))
    const response = await isExists(value)
    if (response.success && response.result) throw new Error(t('Save.index.902471-15'))
  }
  const onChange = (value: unknown) => {
    const product = productList.value.find(item => item.id === value)
    if (!product) return
    modelRef.masterProductId = product.masterProductId
    modelRef.masterId = product.edgeMasterId
    modelRef.configuration.type = 'local'
    if (!props.data?.id) modelRef.photoUrl = product.photoUrl || device.deviceCard
  }
  async function ensureDashboard(entity: DeviceFormData, productId?: string) {
    if ((!entity.id || !productId) && !isSaaS) return
    if (!entity.id) return
    try {
      await ensureVisualizationDashboardProject({ entityId: entity.id, projectName: entity.name, groupId: String(productId),
        groupName: productList.value.find(item => item.id === productId)?.name,
        configuration: { initDataConfigured: true, deviceDashboard: true, deviceId: entity.id } })
    } catch { if (!disposed) onlyMessage(t('device.InstanceSave.101004-1'), 'warning') }
  }
  const handleCancel = () => { generation++; emit('close'); formRef.value?.resetFields() }
  const handleSave = async () => {
    if (loading.value || !formRef.value) return
    loading.value = true
    error.value = ''
    const version = generation, created = !props.data?.id
    try {
      await formRef.value.validate()
      if (!active(version)) return
      const payload = cloneDeep(modelRef)
      if (!payload.id) delete payload.id
      const response = await update(payload)
      if (!active(version)) return
      if (!response.success) throw new Error(t('ThingModelEditor.saveFailed'))
      if (created && response.result?.id) await ensureDashboard(response.result, payload.productId)
      if (!active(version)) return
      if (created && payload.configuration.type === 'cloud' && response.result?.id && payload.masterProductId) {
        try {
          const cloud = await deviceCloudSave({ masterProductId: payload.masterProductId, deviceId: response.result.id,
            masterId: payload.masterId, masterDeviceName: response.result.name, masterAutoCreate: true })
          if (active(version) && cloud.success) onlyMessage(t('Save.index.902471-16'))
        } finally { if (active(version)) emit('save', created, response.result) }
      } else { onlyMessage(t('Save.index.902471-16')); emit('save', created, response.result) }
    } catch (reason) {
      if (active(version) && !(reason && typeof reason === 'object' && 'errorFields' in reason)) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed')
    } finally { if (active(version)) loading.value = false }
  }
  watch(() => props.data, value => {
    generation++
    loading.value = false; error.value = ''
    Object.assign(modelRef, emptyDraft(), cloneDeep(value ?? {}))
    modelRef.describe = value?.describe || value?.description
    modelRef.photoUrl = value?.photoUrl || value?.devicePhotoUrl || device.deviceCard
  }, { immediate: true })
  void loadProducts()
  onScopeDispose(() => { disposed = true; generation++ })
  return { $t: t, formRef, productList, productsLoading, loading, error, modelRef, loadProducts, vailId, onChange, handleCancel, handleSave }
}
