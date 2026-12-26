import type { Rule } from 'ant-design-vue/es/form'
import { cloneDeep } from 'lodash-es'
import { computed, onScopeDispose, reactive, ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { queryTree } from '../../../../api/category'
import { loadProductEditSource } from '../services/productEditSource'
import { device } from '../../../../assets'
import type { ProductItem } from '../typings'
import { createProductDraft, productCategoryOptions, type ProductCategoryNode, type CloudProductSelection } from './productSaveModel'

/** 分类、表单与可见性属于单次编辑会话，异步打开只接受最后一次调用。 */
export function useProductSaveDraft(mode: () => number) {
  const { t: $t } = useI18n()
  const hasAccessConfiguration = ref(false)
  const treeList = ref<ProductCategoryNode[]>([])
  const visible = ref(false), loadError = ref(false), detailReady = ref(false), draftLoading = ref(false)
  const formRef = ref<FormInstance>()
  const productName = ref('')
  const form = reactive(createProductDraft())
  const imageTypes = ['image/jpeg', 'image/png', 'image/jfif', 'image/pjp']
  const deviceList = computed(() => [
    { label: $t('Save.index.912481-11'), value: 'device', iconUrl: device.deviceType1 },
    { label: $t('Save.index.912481-13'), value: 'childrenDevice', iconUrl: device.deviceType2 },
    { label: $t('Save.index.912481-15'), value: 'gateway', iconUrl: device.deviceType3 },
  ])
  const rules = computed<Record<string, Rule[]>>(() => ({
    type: [{ validator: async () => {
      if (form.type === 'template' && (!form.masterProductId || !form.edgeMasterId)) throw new Error($t('device.ProductSave.101005-7'))
    }, trigger: 'change' }],
    name: [{ required: true, message: $t('Save.index.912481-5'), trigger: 'blur' }, { max: 64, message: $t('Save.index.912481-20'), trigger: ['change', 'blur'] }],
    deviceType: [{ required: true, message: $t('Save.index.912481-19') }],
    manufacturer: [{ max: 64, message: $t('Save.index.912481-20'), trigger: ['change', 'blur'] }],
    model: [{ max: 64, message: $t('Save.index.912481-20'), trigger: ['change', 'blur'] }],
    describe: [{ max: 200, message: $t('Save.index.912481-21'), trigger: 'blur' }],
  }))
  let version = 0
  /** 切回自定义时清除模板来源，避免带入上一次选择的物模型。 */
  function typeChange() {
    form.masterProductId = undefined
    form.edgeMasterId = undefined
    form.metadata = undefined
    productName.value = ''
    formRef.value?.clearValidate('type')
  }
  function valueChange(_value: string, labels: string[]) { form.classifiedName = labels?.[0] || '' }
  function changeDeviceType(value: string[]) { form.deviceType = value[0] || '' }
  function chooseCloudProduct(data: CloudProductSelection) {
    Object.assign(form, { masterProductId: data.masterProductId, edgeMasterId: data.edgeMasterId, metadata: data.metadata, deviceType: 'childrenDevice' })
    productName.value = data.productName
    void formRef.value?.validateFields('type')
  }
  let currentSource: Partial<ProductItem> = {}
  async function loadCategories(current: number) {
    // 分类属于当前打开会话，失败不能保留另一会话的候选树。
    treeList.value = []
    try {
      const response = await queryTree({ paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }] })
      if (current !== version) return
      if (response.status !== 200) throw new Error('category')
      treeList.value = productCategoryOptions(response.result || [])
    } catch { if (current === version) loadError.value = true }
  }
  async function show(data: Partial<ProductItem> = {}) {
    const current = ++version
    currentSource = cloneDeep(data)
    loadError.value = false
    detailReady.value = false
    draftLoading.value = true
    hasAccessConfiguration.value = false
    Object.assign(form, createProductDraft())
    await loadCategories(current)
    if (current !== version) return
    if (mode() === 2) {
      if (data.id) {
        try {
          const detail = await loadProductEditSource(data.id)
          if (current !== version) return
          Object.assign(form, createProductDraft(data, detail))
          hasAccessConfiguration.value = !!(detail.accessId || data.accessId)
          detailReady.value = true
        } catch { if (current === version) loadError.value = true }
      } else loadError.value = true
    } else if (mode() === 1) detailReady.value = true
    if (current !== version) return
    productName.value = form.masterProductId || ''
    draftLoading.value = false
    visible.value = true
  }
  async function retry() {
    if (!detailReady.value) return show(currentSource)
    const current = ++version
    loadError.value = false
    draftLoading.value = true
    await loadCategories(current)
    if (current === version) draftLoading.value = false
  }
  function close() { version++; visible.value = false; draftLoading.value = false; detailReady.value = false }
  onScopeDispose(() => { version++ })
  return { $t, hasAccessConfiguration, treeList, visible, formRef, productName, form, imageTypes, deviceList, rules, loadError, detailReady, draftLoading, retry,
    valueChange, typeChange, changeDeviceType, chooseCloudProduct, show, close }
}
