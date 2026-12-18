<template>
  <a-modal
    :open="open"
    :width="isEditMode ? 640 : 960"
    :class="{ 'jl-modal--plain': isEditMode }"
    :mask-closable="false"
    :body-style="!isEditMode && currentStep === 0 && creationSource === 'library'
      ? { maxHeight: 'calc(100dvh - 11rem)', overflowY: 'auto' }
      : undefined"
    centered
    @cancel="onActiveClose"
  >
    <template #title>
      <IotAddDeviceModalTitle :edit-mode="isEditMode" :title-text="isEditMode ? $t('IotDeviceDetail.header.deviceInfo') : ''" :current-step="currentStep" :creating="isCreating" :creation-source="creationSource" />
    </template>
    <section class="add-device">
      <a-alert v-if="activeErrorMessage && !isCreating" type="error" show-icon :message="activeErrorMessage" />
      <a-skeleton v-if="initialTemplateLoading" active :paragraph="{ rows: 3 }" />
      <template v-else-if="creationExtension && selectedProduct">
        <IotAddDeviceSelectedTemplate :template="selectedProduct" @change="backToSource" />
        <component
          ref="creationExtensionRef"
          :is="creationExtension.component"
          embedded
          :product="selectedProduct"
          :device-form="form"
          @created="handleExtensionCreated"
        >
          <template #identity-icon>
            <IotDeviceBasicFields
              :form="form"
              :area-tree-data="areaTreeData"
              :group-tree-data="groupTreeData"
              stack-fields
              show-icon
              :show-name="false"
              :show-id="false"
              :show-area="false"
              :show-group="false"
              :show-description="false"
              :on-area-change="onAreaChange"
            />
          </template>
          <template #identity-name>
            <IotDeviceBasicFields
              :form="form"
              :area-tree-data="areaTreeData"
              :group-tree-data="groupTreeData"
              stack-fields
              :show-icon="false"
              :show-id="false"
              :show-area="false"
              :show-group="false"
              :show-description="false"
              :on-area-change="onAreaChange"
            />
          </template>
          <template #after-configuration>
            <IotDeviceBasicFields
              :form="form"
              :area-tree-data="areaTreeData"
              :group-tree-data="groupTreeData"
              stack-fields
              :show-name="false"
              :show-id="false"
              :show-area="spaceAreaSupported !== false"
              :show-group="true"
              group-multiple
              :show-description="true"
              :on-area-change="onAreaChange"
            />
          </template>
        </component>
      </template>
      <a-form v-else :ref="setActiveFormRef" class="add-device__form" layout="vertical" :model="activeForm" :rules="activeFormRules">
        <IotDeviceBasicFields
          v-if="isEditMode"
          class="add-device__edit-fields"
          :form="activeForm"
          :area-tree-data="activeAreaTreeData"
          :group-tree-data="activeGroupTreeData"
          :group-multiple="true"
          show-icon
          :show-area="editSpaceAreaSupported !== false"
          :on-area-change="activeOnAreaChange"
        />
        <template v-else-if="currentStep === 0">
          <a-segmented
            v-if="isLibraryAvailable"
            :value="creationSource"
            class="add-device__source-switch"
            :options="sourceOptions"
            @change="selectSource($event as DeviceCreationSource)"
          >
            <template #label="{ value, title }">
              {{ title }}
              <span v-if="value === 'library'" @click.capture.prevent @click.stop>
                <DocumentHelp code="iot-user-device-list" help-key="onboarding.libraryTemplate" />
              </span>
            </template>
          </a-segmented>
          <IotAddDeviceLibraryStep
            v-if="creationSource === 'library'"
            :templates="libraryProducts"
            :selected-template-key="selectedTemplateKey"
            :selectable-device-type="props.deviceType"
            :tag-filter-groups="libraryTagGroups"
            :total="libraryTotal"
            :page-index="libraryPageIndex"
            :page-size="libraryPageSize"
            :loading="libraryLoading"
            :tag-loading="libraryTagLoading"
            @select-template="handleTemplateSelect"
            @query-change="loadDeviceLibraryTemplates(true, $event)"
          />
          <IotAddDeviceProductStep
            v-else
            :category-tree="categoryTree"
            :category-loading="categoryLoading"
            :total-product-count="totalProductCount"
            :unclassified-product-count="unclassifiedProductCount"
            :selected-category-id="selectedCategoryId"
            :products="productCandidates"
            :selected-product-key="selectedProductKey"
            :filter-terms="productFilterTerms"
            :total="productTotal"
            :page-index="productPageIndex"
            :page-size="productPageSize"
            :loading="productLoading"
            :message="productMessage"
            @select-product="handleProductSelect"
            @select-category="selectProductCategory"
            @select-unclassified="selectUnclassifiedProductCategory"
            @query-change="loadProductCandidates(true, $event)"
          />
        </template>
        <template v-else-if="isCreating">
          <IotAddDeviceInstallProgress :state="installProgressState" :device-name="form.name" />
        </template>
        <template v-else>
          <IotAddDeviceSelectedTemplate :template="selectedSource as any" @change="backToSource" />
          <RegistryComponent
            v-if="creationSource === 'product'"
            page-code="device/Instance"
            code="instanceSave"
            v-model:value="creationMode"
            :type="creationMode"
            :productId="selectedProduct?.id"
            :masterProductId="selectedProduct?.masterProductId"
            :disabled="busy"
          />
          <IotDeviceBasicFields
            :form="form"
            :area-tree-data="areaTreeData"
            :group-tree-data="groupTreeData"
            stack-fields
            group-multiple
            :on-area-change="onAreaChange"
            show-icon
            :show-area="spaceAreaSupported !== false"
          />
        </template>
      </a-form>
    </section>
    <template v-if="isEditMode || !isCreating || installProgressState.hasError" #footer>
      <IotAddDeviceModalFooter
        :show-close="isEditMode || isCreating || currentStep === 0"
        :show-previous="!isEditMode && !isCreating && currentStep > 0"
        :busy="activePrimaryBusy"
        :submit-disabled="activeSubmitDisabled"
        :submit-text="activeSubmitText"
        @close="onActiveClose"
        @previous="backToSource"
        @submit="onActiveSubmit"
      />
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { computed, ref, watch, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import type { DeviceCreationSource } from '@device-manager-ui/api/device'
import IotAddDeviceProductStep from './IotAddDeviceProductStep.vue'
import IotAddDeviceLibraryStep from './IotAddDeviceLibraryStep.vue'
import IotAddDeviceModalFooter from './IotAddDeviceModalFooter.vue'
import IotAddDeviceModalTitle from './IotAddDeviceModalTitle.vue'
import IotAddDeviceInstallProgress from './IotAddDeviceInstallProgress.vue'
import IotAddDeviceSelectedTemplate from './IotAddDeviceSelectedTemplate.vue'
import IotDeviceBasicFields from './IotDeviceBasicFields.vue'
import { useIotAddDeviceDrawer, type IotAddDeviceCreatedPayload } from '../hooks/useIotAddDeviceDrawer'
import { useIotEditDeviceDrawer } from '../hooks/useIotEditDeviceDrawer'
import type { IotDevice } from '../types'
import type { DeviceCreationExtension } from '@device-manager-ui/deviceCreationExtension'
import type { DeviceCreateDrawerOptions } from '@device-manager-ui/deviceListProvider'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'

const props = withDefaults(defineProps<{
  open: boolean
  projectId: string
  deviceType?: string
  parentId?: string
  device?: IotDevice | null
  initialProductId?: string
  initialTemplateId?: string
  productFilter?: DeviceCreateDrawerOptions
}>(), { device: null })
const emit = defineEmits<{
  (event: 'update:open', value: boolean): void
  (event: 'created', payload: IotAddDeviceCreatedPayload): void
  (event: 'saved', deviceId: string): void
}>()

const { t: $t } = useI18n()
const isEditMode = computed(() => Boolean(props.device))
const currentStep = ref(0)
const creationExtension = ref<DeviceCreationExtension>()
const preserveFormOnSourceSelection = ref(false)
const pendingInitialGuideAdvance = ref(false)
let guidedProductAdvanceVersion = 0
const addDrawerProps = {
  get open() { return props.open && !isEditMode.value },
  get projectId() { return props.projectId },
  get deviceType() { return props.deviceType },
  get parentId() { return props.parentId },
  get initialProductId() { return props.initialProductId },
  get initialTemplateId() { return props.initialTemplateId },
  get productFilter() { return props.productFilter },
}
const editDrawerProps = {
  get open() { return props.open && isEditMode.value },
  get projectId() { return props.projectId },
  get device() { return props.device },
}
const {
  creationSource, creationMode, isLibraryAvailable, selectedProductKey, selectedProduct, selectedTemplateKey, selectedSource,
  productMenuAvailable,
  productMessage, productLoading, productFilterTerms, libraryLoading, libraryTagLoading, initialTemplateLoading, libraryMessage, busy, submitAction, errorMessage,
  formRef, form, formRules, installProgressState,
  areaTreeData, groupTreeData, spaceAreaSupported, configOptionsLoading,
  categoryTree, categoryLoading, totalProductCount, unclassifiedProductCount, selectedCategoryId, productCandidates, productTotal, productPageIndex, productPageSize,
  libraryProducts, libraryTagGroups, libraryPageIndex, libraryPageSize, libraryTotal,
  selectSource, selectProduct, selectTemplate, selectProductCategory, selectUnclassifiedProductCategory,
  loadProductCandidates, loadDeviceLibraryTemplates, browseTemplates, loadConfigOptions, onClose, onSubmit, bindCreatedDevice,
  onAreaChange,
} = useIotAddDeviceDrawer(addDrawerProps, {
  updateOpen: (value) => emit('update:open', value),
  created: (payload) => emit('created', payload),
  templateReady: enterConfigurationStep,
})
const {
  busy: editBusy, errorMessage: editErrorMessage,
  formRef: editFormRef, form: editForm, formRules: editFormRules, areaTreeData: editAreaTreeData, groupTreeData: editGroupTreeData,
  spaceAreaSupported: editSpaceAreaSupported,
  onAreaChange: onEditAreaChange,
  onUpdateOpen: onEditUpdateOpen, onSubmit: onEditSubmit,
} = useIotEditDeviceDrawer(editDrawerProps, {
  updateOpen: (value) => emit('update:open', value),
  saved: (deviceId) => emit('saved', deviceId),
})

const sourceOptions = computed(() => [
  { value: 'library', title: $t('IotDeviceList.add.librarySource') },
  ...(productMenuAvailable.value ? [{ value: 'product', title: $t('IotDeviceList.add.productSource') }] : []),
])
const activePrimaryBusy = computed(() => isEditMode.value ? editBusy.value : busy.value)
const activeSubmitDisabled = computed(() => isEditMode.value
  ? !props.device
  : busy.value || initialTemplateLoading.value || configOptionsLoading.value || (currentStep.value === 0 && !selectedSource.value) || Boolean(creationExtension.value && !selectedProduct.value),
)
const activeErrorMessage = computed(() => isEditMode.value
  ? editErrorMessage.value
  : errorMessage.value || (creationSource.value === 'library' && currentStep.value === 0 ? libraryMessage.value : ''))
const activeForm = computed(() => isEditMode.value ? editForm : form)
const activeFormRules = computed(() => isEditMode.value ? editFormRules : formRules)
const activeAreaTreeData = computed(() => isEditMode.value ? editAreaTreeData.value : areaTreeData.value)
const activeGroupTreeData = computed(() => isEditMode.value ? editGroupTreeData.value : groupTreeData.value)
const activeOnAreaChange = computed(() => isEditMode.value ? onEditAreaChange : onAreaChange)
const isCreating = computed(() => !isEditMode.value && busy.value && submitAction.value === 'install')
type CreationExtensionExpose = { submit?: () => Promise<void> | void }
const creationExtensionRef = ref<CreationExtensionExpose | null>(null)
const activeSubmitText = computed(() => {
  if (isEditMode.value) return editBusy.value ? $t('IotDeviceList.add.saving') : $t('IotDeviceList.add.save')
  if (currentStep.value === 0) return $t('IotDeviceList.add.next')
  return busy.value ? $t('IotDeviceList.add.creating') : $t('IotDeviceList.add.confirm')
})

type FormExpose = { validate?: () => Promise<unknown>; clearValidate?: () => void }
function setActiveFormRef(value: Element | ComponentPublicInstance | null) {
  if (isEditMode.value) editFormRef.value = value as FormExpose | null
  else formRef.value = value as FormExpose | null
}
function onActiveClose() {
  if (isEditMode.value) onEditUpdateOpen(false)
  else onClose()
}

// 返回选择来源不清空本次新增已填内容，避免更换设备后重复录入。
function backToSource() {
  guidedProductAdvanceVersion++
  creationExtension.value = undefined
  currentStep.value = 0
  preserveFormOnSourceSelection.value = true
  if (creationSource.value === 'library') browseTemplates()
  // 返回后保留选中的产品/模板，用户可看见当前选择并手动确认“下一步”。
  pendingInitialGuideAdvance.value = false
}

/** 确认来源后进入设备基础信息，并按产品接入方式启用专属创建表单。 */
function enterConfigurationStep() {
  const product = selectedProduct.value
  creationExtension.value = creationSource.value === 'product' && product
    ? findCreationExtension(product.accessProvider)
    : undefined
  currentStep.value = 1
  void loadConfigOptions()
}

function handleProductSelect(productId: string) {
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
    props.open
    && !isEditMode.value
    && pendingInitialGuideAdvance.value
    && creationSource.value === 'product'
    && product?.id === props.initialProductId
    && currentStep.value === 0
  ) {
    pendingInitialGuideAdvance.value = false
    const advanceVersion = ++guidedProductAdvanceVersion
    // 预选状态需先可见，再进入基础信息，避免用户误以为产品选择被跳过。
    await new Promise<void>((resolve) => window.setTimeout(resolve, 450))
    if (
      advanceVersion !== guidedProductAdvanceVersion
      || !props.open
      || selectedProduct.value?.id !== product.id
      || currentStep.value !== 0
    ) return
    enterConfigurationStep()
  }
})

function onActiveSubmit() {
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
  try {
    await formRef.value?.validate?.()
    await creationExtensionRef.value?.submit?.()
  } catch {
    // 基础字段与媒体专属字段各自负责呈现校验错误。
  }
}

/** 业务模块按产品接入方式接管专属创建，不让通用抽屉知晓领域接口或配置字段。 */
function findCreationExtension(accessProvider?: string) {
  return moduleRegistry
    .getAllModuleIds()
    .flatMap((moduleId) => Object.values(
      moduleRegistry.getResource(moduleId, 'deviceCreationExtensions') as Record<string, DeviceCreationExtension>,
    ))
    .find((extension) => extension.matches(accessProvider))
}

async function handleExtensionCreated(payload: IotAddDeviceCreatedPayload) {
  if (selectedProduct.value) await bindCreatedDevice(payload.deviceId, selectedProduct.value)
  emit('created', payload)
  emit('update:open', false)
}

watch(() => props.initialTemplateId, () => {
  if (props.open && !isEditMode.value) currentStep.value = 0
})

watch(() => props.open, (open) => {
  guidedProductAdvanceVersion++
  pendingInitialGuideAdvance.value = Boolean(open && !isEditMode.value && props.initialProductId)
  if (!open || isEditMode.value) return
  currentStep.value = 0
  creationExtension.value = undefined
  preserveFormOnSourceSelection.value = false
})
</script>

<style scoped src="./IotAddDeviceDrawer.css"></style>
