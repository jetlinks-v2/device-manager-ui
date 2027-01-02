import { computed, onScopeDispose, ref, unref, watch, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIotAddDeviceDrawer, type IotAddDeviceCreatedPayload } from '../hooks/useIotAddDeviceDrawer'
import { useIotEditDeviceDrawer } from '../hooks/useIotEditDeviceDrawer'
import type { IotDevice } from '../types'
import type { DeviceCreationExtension } from '@device-manager-ui/deviceCreationExtension'
import type { DeviceCreateDrawerOptions } from '@device-manager-ui/deviceListProvider'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'

type CreationExtensionExpose = { submit?: () => Promise<void> | void }
type FormExpose = { validate?: () => Promise<unknown>; clearValidate?: () => void }
export type IotAddDeviceDrawerProps = {
  open: boolean
  allowed?: boolean
  projectId: string
  deviceType?: string
  parentId?: string
  device?: IotDevice | null
  initialProductId?: string
  initialTemplateId?: string
  productFilter?: DeviceCreateDrawerOptions
}
export type IotAddDeviceDrawerEvents = {
  (event: 'update:open', value: boolean): void
  (event: 'created', payload: IotAddDeviceCreatedPayload): void
  (event: 'saved', deviceId: string): void
  (event: 'refresh'): void
}

/**
 * 新增/编辑入口只拥有当前步骤、表单暴露对象和扩展提交状态，真实草稿与远程候选由对应领域 Hook 写入。
 * 打开、设备或产品切换时更新当前会话，旧扩展回执必须匹配当前 props；关闭、停用和卸载由子 Hook 释放
 * 监听与在途请求，宿主只接收 created/saved 结果并负责外层抽屉可见性。
 */
export function useIotDeviceCreationDialog(props: Readonly<IotAddDeviceDrawerProps>, emit: IotAddDeviceDrawerEvents) {
  const { t: $t } = useI18n()
  const isEditMode = computed(() => Boolean(props.device))
  const currentStep = ref(0)
  const creationExtension = ref<DeviceCreationExtension>()
  const preserveFormOnSourceSelection = ref(false)
  const pendingInitialGuideAdvance = ref(false)
  let guidedProductAdvanceVersion = 0
  let guidedAdvanceTimer: ReturnType<typeof setTimeout> | undefined
  const addDrawerProps = {
    get open() {
      return props.open && !isEditMode.value
    },
    get allowed() { return props.allowed },
    get projectId() {
      return props.projectId
    },
    get deviceType() {
      return props.deviceType
    },
    get parentId() {
      return props.parentId
    },
    get initialProductId() {
      return props.initialProductId
    },
    get initialTemplateId() {
      return props.initialTemplateId
    },
    get productFilter() {
      return props.productFilter
    },
  }
  const editDrawerProps = {
    get open() {
      return props.open && isEditMode.value
    },
    get allowed() { return props.allowed },
    get projectId() {
      return props.projectId
    },
    get device() {
      return props.device ?? null
    },
  }
  const {
    creationSource,
    creationMode,
    isLibraryAvailable,
    selectedProductKey,
    selectedProduct,
    selectedTemplateKey,
    selectedSource,
    productMenuAvailable,
    canUseInitialProduct,
    productMessage,
    productLoading,
    productFilterTerms,
    libraryLoading,
    libraryTagLoading,
    initialTemplateLoading,
    libraryMessage,
    busy,
    submitAction,
    errorMessage,
    formRef,
    form,
    formRules,
    installProgressState,
    installRecovery,
    installUnconfirmed,
    areaTreeData,
    groupTreeData,
    spaceAreaSupported,
    configOptionsLoading,
    configOptionsFailed,
    categoryTree,
    categoryLoading,
    categoryFailed,
    loadProductCategories,
    totalProductCount,
    unclassifiedProductCount,
    selectedCategoryId,
    productCandidates,
    productTotal,
    productPageIndex,
    productPageSize,
    libraryProducts,
    libraryTagGroups,
    libraryPageIndex,
    libraryPageSize,
    libraryTotal,
    selectSource,
    selectProduct,
    selectTemplate,
    selectProductCategory,
    selectUnclassifiedProductCategory,
    loadProductCandidates,
    loadDeviceLibraryTemplates,
    browseTemplates,
    loadConfigOptions,
    onClose,
    onSubmit,
    bindCreatedDevice,
    bindingDraft,
    onAreaChange,
  } = useIotAddDeviceDrawer(addDrawerProps, {
    updateOpen: (value) => emit('update:open', value),
    created: (payload) => emit('created', payload),
    templateReady: enterConfigurationStep,
  })
  const {
    busy: editBusy,
    optionsLoading: editOptionsLoading,
    optionsFailed: editOptionsFailed,
    loadOptions: retryEditOptions,
    errorMessage: editErrorMessage,
    formRef: editFormRef,
    form: editForm,
    formRules: editFormRules,
    areaTreeData: editAreaTreeData,
    groupTreeData: editGroupTreeData,
    spaceAreaSupported: editSpaceAreaSupported,
    onAreaChange: onEditAreaChange,
    onUpdateOpen: onEditUpdateOpen,
    onSubmit: onEditSubmit,
  } = useIotEditDeviceDrawer(editDrawerProps, {
    updateOpen: (value) => emit('update:open', value),
    saved: (deviceId) => emit('saved', deviceId),
  })
  const sourceOptions = computed(() => [
    { value: 'library', title: $t('IotDeviceList.add.librarySource') },
    ...(productMenuAvailable.value ? [{ value: 'product', title: $t('IotDeviceList.add.productSource') }] : []),
  ])
  const extensionSubmitting = ref(false)
  const extensionBinding = ref(false)
  let extensionSession = 0
  let pendingBinding: ReturnType<typeof bindingDraft> | undefined
  const optionsFailed = computed(() => isEditMode.value ? editOptionsFailed.value : currentStep.value === 1 && configOptionsFailed.value)
  function retryOptions() {
    if (isEditMode.value) void retryEditOptions()
    else void loadConfigOptions()
  }
  const activePrimaryBusy = computed(() =>
    isEditMode.value ? editBusy.value : busy.value || extensionSubmitting.value || extensionBinding.value,
  )
  const activeSubmitDisabled = computed(() => {
    if (optionsFailed.value || activePrimaryBusy.value || (!isEditMode.value && installUnconfirmed.value)) return true
    if (isEditMode.value) return !props.device || editOptionsLoading.value
    if (currentStep.value === 0) return initialTemplateLoading.value || !selectedSource.value
    return configOptionsLoading.value || Boolean(creationExtension.value && !selectedProduct.value)
  })
  const activeErrorMessage = computed(() => (isEditMode.value
    ? editErrorMessage.value
    : errorMessage.value || (creationSource.value === 'library' && currentStep.value === 0 ? libraryMessage.value : '')))
  const activeForm = computed(() => (isEditMode.value ? editForm : form))
  const activeFormRules = computed(() => (isEditMode.value ? unref(editFormRules) : unref(formRules)))
  const activeAreaTreeData = computed(() => (isEditMode.value ? editAreaTreeData.value : areaTreeData.value))
  const activeGroupTreeData = computed(() => (isEditMode.value ? editGroupTreeData.value : groupTreeData.value))
  const activeOnAreaChange = computed(() => (isEditMode.value ? onEditAreaChange : onAreaChange))
  const isCreating = computed(() => !isEditMode.value && busy.value && submitAction.value === 'install')
  const showInstallProgress = computed(() => !isEditMode.value && (isCreating.value || Boolean(installRecovery.value) || installUnconfirmed.value))
  const creationExtensionRef = ref<CreationExtensionExpose | null>(null)
  const activeSubmitText = computed(() => {
    if (isEditMode.value) return editBusy.value ? $t('IotDeviceList.add.saving') : $t('IotDeviceList.add.save')
    if (currentStep.value === 0) return $t('IotDeviceList.add.next')
    if (installRecovery.value) return $t('IotDeviceList.add.retryLibraryInstall')
    return busy.value ? $t('IotDeviceList.add.creating') : $t('IotDeviceList.add.confirm')
  })
  function setActiveFormRef(value: Element | ComponentPublicInstance | null) {
    if (isEditMode.value) editFormRef.value = value as FormExpose | null
    else formRef.value = value as FormExpose | null
  }
  async function onActiveClose() {
    if (activePrimaryBusy.value) return
    if (isEditMode.value) onEditUpdateOpen(false)
    else {
      const shouldRefresh = Boolean(installRecovery.value || installUnconfirmed.value)
      await onClose()
      if (shouldRefresh) emit('refresh')
    }
  }
  function backToSource() {
    if (activePrimaryBusy.value) return
    pendingBinding = undefined
    extensionSession++
    guidedProductAdvanceVersion++
    creationExtension.value = undefined
    currentStep.value = 0
    preserveFormOnSourceSelection.value = true
    if (creationSource.value === 'library') browseTemplates()
    // 返回后保留选中的产品/模板，用户可看见当前选择并手动确认“下一步”。
    pendingInitialGuideAdvance.value = false
  }
  function enterConfigurationStep() {
    const product = selectedProduct.value
    creationExtension.value =
      creationSource.value === 'product' && product ? findCreationExtension(product.accessProvider) : undefined
    currentStep.value = 1
    void loadConfigOptions()
  }
  function handleProductSelect(productId: string) {
    pendingInitialGuideAdvance.value = false
    guidedProductAdvanceVersion++
    selectProduct(productId, preserveFormOnSourceSelection.value)
    preserveFormOnSourceSelection.value = false
    creationExtension.value = undefined
  }
  function handleTemplateSelect(templateId: string) {
    selectTemplate(templateId, preserveFormOnSourceSelection.value)
    preserveFormOnSourceSelection.value = false
    creationExtension.value = undefined
  }
  watch(selectedProduct, async (product) => {
    // 仅首次异步预选的引导产品自动进入基础信息；返回选择页后与普通入口一致，必须手动点击“下一步”。
    if (
      props.open &&
      !isEditMode.value &&
      pendingInitialGuideAdvance.value &&
      creationSource.value === 'product' &&
      product !== null &&
      product.id === props.initialProductId &&
      currentStep.value === 0
    ) {
      pendingInitialGuideAdvance.value = false
      const advanceVersion = ++guidedProductAdvanceVersion
      // 预选状态需先可见，再进入基础信息，避免用户误以为产品选择被跳过。
      await new Promise<void>((resolve) => (guidedAdvanceTimer = setTimeout(resolve, 450)))
      if (
        advanceVersion !== guidedProductAdvanceVersion ||
        !props.open || creationSource.value !== 'product' ||
        props.initialProductId !== product.id ||
        selectedProduct.value?.id !== product.id ||
        currentStep.value !== 0
      )
        return
      if (!canUseInitialProduct(product.id)) {
        // 仅撤销这次尚未完成的自动预选，手选和已开始编辑的草稿不受影响。
        selectProduct('')
        return
      }
      enterConfigurationStep()
    }
  })
  function onActiveSubmit() {
    if (props.allowed === false || activePrimaryBusy.value || activeSubmitDisabled.value) return
    if (isEditMode.value) {
      void onEditSubmit()
      return
    }
    if (currentStep.value === 0) {
      // 普通选择由此确认进入下一步；引导预选会由 watcher 自动进入，不会落回默认“确定”。
      if (selectedSource.value) enterConfigurationStep()
      return
    }
    if (creationExtension.value) {
      void submitExtension()
      return
    }
    void onSubmit()
  }
  async function submitExtension() {
    if (extensionSubmitting.value) return
    const owner = extensionSession
    extensionSubmitting.value = true
    try {
      await formRef.value?.validate?.()
      if (!props.open || props.allowed === false || owner !== extensionSession) return
      pendingBinding = bindingDraft()
      await creationExtensionRef.value?.submit?.()
    } catch {
      // 基础字段与媒体专属字段各自负责呈现校验错误。
    } finally {
      if (owner === extensionSession) extensionSubmitting.value = false
    }
  }
  function findCreationExtension(accessProvider?: string) {
    return moduleRegistry
      .getAllModuleIds()
      .flatMap((moduleId) =>
        Object.values(
          moduleRegistry.getResource(moduleId, 'deviceCreationExtensions') as Record<string, DeviceCreationExtension>,
        ),
      )
      .find((extension) => extension.matches(accessProvider))
  }
  async function handleExtensionCreated(payload: IotAddDeviceCreatedPayload) {
    if (!props.open || !pendingBinding || extensionBinding.value || !selectedProduct.value) return
    const owner = extensionSession
    extensionBinding.value = true
    try {
      const draft = pendingBinding
      pendingBinding = undefined
      await bindCreatedDevice(payload.deviceId, selectedProduct.value, draft)
      if (!props.open || owner !== extensionSession) return
      emit('created', payload)
      emit('update:open', false)
    } finally {
      if (owner === extensionSession) extensionBinding.value = false
    }
  }
  watch(
    [() => props.open, () => props.projectId, () => props.device, () => props.initialProductId, () => props.initialTemplateId],
    ([open]) => {
      extensionSession++
      pendingBinding = undefined
      extensionBinding.value = extensionSubmitting.value = false
      guidedProductAdvanceVersion++
      pendingInitialGuideAdvance.value = Boolean(open && !isEditMode.value && props.initialProductId)
      if (!open || isEditMode.value) return
      currentStep.value = 0
      creationExtension.value = undefined
      preserveFormOnSourceSelection.value = false
    },
  )
  onScopeDispose(() => {
    extensionSession++
    guidedProductAdvanceVersion++
    if (guidedAdvanceTimer) clearTimeout(guidedAdvanceTimer)
  })
  return {
    $t,
    isEditMode,
    currentStep,
    creationExtension,
    creationSource,
    creationMode,
    isLibraryAvailable,
    selectedProductKey,
    selectedProduct,
    selectedTemplateKey,
    selectedSource,
    productMessage,
    productLoading,
    productFilterTerms,
    libraryLoading,
    libraryTagLoading,
    initialTemplateLoading,
    busy,
    form,
    installProgressState,
    areaTreeData,
    groupTreeData,
    spaceAreaSupported,
    categoryTree,
    categoryLoading,
    categoryFailed,
    loadProductCategories,
    totalProductCount,
    unclassifiedProductCount,
    selectedCategoryId,
    productCandidates,
    productTotal,
    productPageIndex,
    productPageSize,
    libraryProducts,
    libraryTagGroups,
    libraryPageIndex,
    libraryPageSize,
    libraryTotal,
    selectSource,
    selectProductCategory,
    selectUnclassifiedProductCategory,
    loadProductCandidates,
    loadDeviceLibraryTemplates,
    onAreaChange,
    editSpaceAreaSupported,
    sourceOptions,
    activePrimaryBusy,
    optionsFailed,
    retryOptions,
    editOptionsLoading,
    activeSubmitDisabled,
    activeErrorMessage,
    activeForm,
    activeFormRules,
    activeAreaTreeData,
    activeGroupTreeData,
    activeOnAreaChange,
    isCreating,
    showInstallProgress,
    installRecovery,
    installUnconfirmed,
    creationExtensionRef,
    activeSubmitText,
    setActiveFormRef,
    onActiveClose,
    backToSource,
    handleProductSelect,
    handleTemplateSelect,
    onActiveSubmit,
    handleExtensionCreated,
  }
}
