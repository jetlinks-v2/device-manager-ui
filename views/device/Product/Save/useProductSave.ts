import { computed, onScopeDispose, ref, toRaw } from 'vue'
import { Modal } from 'ant-design-vue'
import { addProduct, editProduct } from '../../../../api/product'
import { useAuthStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { ensureVisualizationDashboardProject } from '../../../../utils/dashboardProject'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useProductCreatedGuide } from '../hooks/useProductCreatedGuide'
import { useProductSaveDraft } from './useProductSaveDraft'

/** 提交编排与编辑草稿独立，关闭或销毁后忽略旧会话的界面回写。 */
export function useProductSave(props: { isAdd: number }, success: () => void) {
  const draft = useProductSaveDraft(() => props.isAdd)
  const { $t, form, formRef, visible } = draft
  const loading = ref(false)
  const isProject = isProjectRuntime() && !isPrivateDeployment()
  const auth = useAuthStore()
  const canSave = computed(() => props.isAdd === 1
    ? !isProject && auth.hasPermission('device/Product:add')
    : auth.hasPermission('device/Product:update'))
  let version = 0, disposed = false
  const {
    open: createdGuideOpen, state: createdGuideState, enabling: enablingCreatedProduct,
    show: showCreatedProductGuide, resume: resumeCreatedProductGuide, resumePending: resumePendingCreatedProductGuide,
    close: closeCreatedProductGuide, skip: skipCreatedProductGuide, configureAccess: configureCreatedProductAccess,
    configureMetadata: configureCreatedProductMetadata, enableProduct: enableCreatedProduct,
    addDevice: addCreatedProductDevice, batchImport: importCreatedProductDevices,
  } = useProductCreatedGuide()
  /** 引导启用与详情页共用确认节奏。 */
  const handleEnableCreatedProduct = () => {
    Modal.confirm({
      title: $t('DialogTips.index.379211-29'), content: $t('DialogTips.index.379211-30'),
      okText: $t('DialogTips.index.379211-27'), cancelText: $t('DialogTips.index.379211-17'),
      onOk: async () => { if (await enableCreatedProduct()) success() },
    })
  }
  async function ensureProductDashboardProject(productId: string, name: string) {
    try {
      await ensureVisualizationDashboardProject({ entityId: productId, projectName: name, groupId: productId, groupName: name,
        configuration: { initDataConfigured: true, productDashboard: true, productId } })
    } catch { if (!disposed) onlyMessage($t('device.ProductSave.101005-1'), 'warning') }
  }
  async function submitData() {
    if (!canSave.value || loading.value || draft.draftLoading.value || !draft.detailReady.value) return
    // 校验也受提交锁保护，连续点击不能并发穿过异步 validator。
    loading.value = true
    const current = version
    try {
      try { await formRef.value?.validate() } catch { return }
      if (disposed || current !== version || !visible.value || !canSave.value) return
      const snapshot = structuredClone(toRaw(form)), mode = props.isAdd
      const { type: _type, ...payload } = snapshot
      const response = mode === 1 ? await addProduct(payload) : await editProduct({ ...snapshot,
        classifiedId: snapshot.classifiedId || '', classifiedName: snapshot.classifiedName || '' })
      if (response.success && mode === 1 && response.result?.id) await ensureProductDashboardProject(String(response.result.id), snapshot.name)
      if (disposed || current !== version) return
      if (!response.success) { onlyMessage($t('Save.index.912481-23'), 'error'); return }
      onlyMessage($t('Save.index.912481-22'))
      visible.value = false
      success()
      if (mode === 1) showCreatedProductGuide(response.result, snapshot.name)
    } catch { if (!disposed && current === version) onlyMessage($t('Save.index.912481-23'), 'error') }
    finally { if (!disposed && current === version) loading.value = false }
  }
  function retry() { version++; loading.value = false; return draft.retry() }
  function close() { version++; loading.value = false; draft.close() }
  function show(...args: Parameters<typeof draft.show>) { version++; loading.value = false; return draft.show(...args) }
  onScopeDispose(() => { disposed = true; version++ })
  return { ...draft, canSave, show, close, retry, loading, submitData, isProject, createdGuideOpen, createdGuideState, enablingCreatedProduct,
    resumeCreatedProductGuide, resumePendingCreatedProductGuide, closeCreatedProductGuide, skipCreatedProductGuide,
    configureCreatedProductAccess, configureCreatedProductMetadata, handleEnableCreatedProduct, addCreatedProductDevice, importCreatedProductDevices }
}
