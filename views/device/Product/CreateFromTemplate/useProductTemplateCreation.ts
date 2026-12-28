import { computed, onScopeDispose, reactive, ref, toRaw } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { getTemplateDetail } from '../../../../api/template'
import { queryProductId, addProduct } from '../../../../api/product'
import { device } from '../../../../assets'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { inputReg } from '../../../../utils/utils'
import type { TemplateItem } from './templateCreation'
import { useProductTemplateCatalog } from './useProductTemplateCatalog'
import { templateProductPayload, type TemplateProductDraft } from './templateCreation'

/** 模板选择、产品草稿和提交属于当前向导，重复点击与旧会话响应均受版本保护。 */
export function useProductTemplateCreation(emit: { (event: 'success'): void; (event: 'cancel'): void }) {
  const catalog = useProductTemplateCatalog(), { $t } = catalog
  const loading = ref(false), currentStep = ref(0), formRef = ref<FormInstance>(), selectedTemplate = ref<TemplateItem>()
  const empty = (): TemplateProductDraft => ({ name: '', photoUrl: device.deviceProduct, deviceType: '' })
  const productForm = reactive(empty())
  const imageTypes = ['image/jpeg', 'image/png', 'image/jfif', 'image/pjp']
  let version = 0, disposed = false
  const rowSelection = computed(() => ({ selectedRowKeys: selectedTemplate.value?.id ? [selectedTemplate.value.id] : [], type: 'radio' as const,
    onChange: (keys: (string | number)[], rows: TemplateItem[]) => { selectedTemplate.value = rows[0] || (keys.length ? selectedTemplate.value : undefined) } }))
  const deviceList = computed(() => [
    { label: $t('Save.index.912481-11'), value: 'device', iconUrl: device.deviceType1, tooltip: $t('Save.index.912481-12') },
    { label: $t('Save.index.912481-13'), value: 'childrenDevice', iconUrl: device.deviceType2, tooltip: $t('Save.index.912481-14') },
    { label: $t('Save.index.912481-15'), value: 'gateway', iconUrl: device.deviceType3, tooltip: $t('Save.index.912481-16') },
  ])
  async function validateUniqueId(_rule: Rule, value: string) {
    if (!value) return
    const response = await queryProductId(value)
    if (response.success && response.result) throw new Error($t('Save.index.912481-18'))
  }
  const rules = computed<Record<string, Rule[]>>(() => ({
    id: [
      { max: 64, message: $t('Save.index.912481-20'), trigger: ['change', 'blur'] },
      { pattern: inputReg, message: $t('Save.index.912481-17'), trigger: ['change', 'blur'] },
      { validator: validateUniqueId, trigger: 'blur' },
    ],
    name: [{ required: true, message: $t('Save.index.912481-5'), trigger: 'blur' }, { max: 64, message: $t('Save.index.912481-20'), trigger: ['change', 'blur'] }],
    describe: [{ max: 200, message: $t('Save.index.912481-21'), trigger: 'blur' }],
  }))
  function changeDeviceType(value: string[]) { productForm.deviceType = value[0] || '' }
  function handleNext() {
    if (currentStep.value !== 0) return
    if (!selectedTemplate.value) { onlyMessage($t('template.message.selectTemplate'), 'error'); return }
    currentStep.value = 1
  }
  function handlePrev() { if (!loading.value && currentStep.value > 0) currentStep.value-- }
  function handleStepChange(step: number) { if (loading.value) return; if (step === 0) currentStep.value = 0; else if (step === 1) handleNext() }
  async function handleOk() {
    if (loading.value || currentStep.value !== 1 || !selectedTemplate.value) return
    loading.value = true
    const current = version
    try {
      try { await formRef.value?.validate() } catch { return }
      if (disposed || current !== version || !selectedTemplate.value) return
      const template = { ...selectedTemplate.value }, draft = { ...toRaw(productForm) }
      // 明细失败继续使用列表中已有模板字段，保持历史创建兼容行为。
      const response = await getTemplateDetail(template.id).catch(() => undefined)
      if (disposed || current !== version) return
      const detail = response?.success && response.result ? { ...template, ...response.result } : template
      const saved = await addProduct(templateProductPayload(draft, detail))
      if (disposed || current !== version) return
      onlyMessage($t(saved.success ? 'Save.index.912481-22' : 'Save.index.912481-23'), saved.success ? 'success' : 'error')
      if (saved.success) emit('success')
    } catch { if (!disposed && current === version) onlyMessage($t('Save.index.912481-23'), 'error') }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function handleCancel() { version++; catalog.cancel(); loading.value = false; emit('cancel') }
  async function show() {
    version++
    currentStep.value = 0
    loading.value = false
    selectedTemplate.value = undefined
    Object.assign(productForm, { ...empty(), id: undefined, describe: undefined })
    await catalog.loadTagCategories()
  }
  onScopeDispose(() => { disposed = true; version++ })
  return { ...catalog, loading, currentStep, formRef, selectedTemplate, rowSelection, productForm, imageTypes, rules, deviceList,
    changeDeviceType, handleStepChange, handleNext, handlePrev, handleOk, handleCancel, show }
}
