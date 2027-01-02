<template>
  <a-modal
    :open="active && open"
    :width="isEditMode ? 640 : 960"
    :class="{ 'jl-modal--plain': isEditMode }"
    :mask-closable="false"
    :closable="!activePrimaryBusy"
    :keyboard="!activePrimaryBusy"
    :body-style="!isEditMode && currentStep === 0
      ? { maxHeight: 'calc(100dvh - 11rem)', overflowY: 'auto' }
      : undefined"
    centered
    @cancel="closeDrawer"
  >
    <template #title>
      <IotAddDeviceModalTitle :edit-mode="isEditMode" :title-text="isEditMode ? $t('IotDeviceDetail.header.deviceInfo') : ''" :current-step="currentStep" :creating="showInstallProgress" :creation-source="creationSource" />
    </template>
    <section class="add-device">
      <a-alert v-if="!isEditMode && currentStep === 0 && creationSource === 'product' && categoryFailed" type="warning" show-icon :message="$t('IotDeviceList.add.productLoadFailed')">
        <template #action><a-button size="small" @click="loadProductCategories">{{ $t('UnifiedDeviceList.retry') }}</a-button></template>
      </a-alert>
      <a-alert v-if="optionsFailed" type="error" show-icon :message="$t('UnifiedDeviceList.scopeLoadFailed')">
        <template #action><a-button size="small" @click="retryOptions">{{ $t('UnifiedDeviceList.retry') }}</a-button></template>
      </a-alert>
      <a-alert v-if="activeErrorMessage && !showInstallProgress" type="error" show-icon :message="activeErrorMessage" />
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
      <a-form v-else :ref="setActiveFormRef" class="add-device__form" layout="vertical" :disabled="activePrimaryBusy || (isEditMode && editOptionsLoading)" :model="activeForm" :rules="activeFormRules">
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
          <div
            class="add-device__step-zero"
            :class="{
              'is-library': creationSource === 'library',
              'has-source-switch': isLibraryAvailable,
            }"
          >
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
              :show-description="false"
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
          </div>
        </template>
        <template v-else-if="showInstallProgress">
          <IotAddDeviceInstallProgress :state="installProgressState" :device-name="form.name" :recovering="Boolean(installRecovery)" :unconfirmed="installUnconfirmed" />
        </template>
        <template v-else>
          <IotAddDeviceSelectedTemplate
            :template="selectedSource"
            :creation-source="creationSource"
            :image-source="creationSource === 'library' ? 'external' : 'platform'"
            @change="backToSource"
          />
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
          >
            <template #after-name>
              <div v-if="creationSource === 'product'" ref="nameConfirmation" class="add-device__name-confirmation" />
            </template>
          </IotDeviceBasicFields>
        </template>
      </a-form>
    </section>
    <template v-if="isEditMode || !isCreating || installProgressState.hasError" #footer>
      <IotAddDeviceModalFooter
        :show-close="isEditMode || showInstallProgress || currentStep === 0"
        :show-previous="!isEditMode && !showInstallProgress && currentStep > 0"
        :allowed="allowed"
        :busy="activePrimaryBusy"
        :submit-disabled="activeSubmitDisabled"
        :submit-text="activeSubmitText"
        @close="closeDrawer"
        @previous="backToSource"
        @submit="onActiveSubmit"
      />
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { onActivated, onDeactivated, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useDeviceCreationLeave } from '../../components/useDeviceCreationLeave'
import { useDeviceCreationFields } from '../../../../agentCapabilities/deviceGuidance/useDeviceCreationFields'
import { getIotDeviceListMenuCode } from '../hooks/useIotDeviceRouting'
import type { DeviceCreationSource } from '@device-manager-ui/api/device'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import IotAddDeviceProductStep from './IotAddDeviceProductStep.vue'
import IotAddDeviceLibraryStep from './IotAddDeviceLibraryStep.vue'
import IotAddDeviceModalFooter from './IotAddDeviceModalFooter.vue'
import IotAddDeviceModalTitle from './IotAddDeviceModalTitle.vue'
import IotAddDeviceInstallProgress from './IotAddDeviceInstallProgress.vue'
import IotAddDeviceSelectedTemplate from './IotAddDeviceSelectedTemplate.vue'
import IotDeviceBasicFields from './IotDeviceBasicFields.vue'
import { useIotDeviceCreationDialog, IotAddDeviceDrawerProps, type IotAddDeviceDrawerEvents } from './useIotDeviceCreationDialog'
const props = withDefaults(defineProps<IotAddDeviceDrawerProps>(), { device: null, allowed: true })
const emit = defineEmits<IotAddDeviceDrawerEvents>()
// KeepAlive 停用只隐藏挂在 body 下的弹窗，恢复时沿用当前步骤和草稿。
const active = ref(true)
onActivated(() => { active.value = true })
onDeactivated(() => { active.value = false })
const { $t, isEditMode, currentStep, creationExtension, creationSource, creationMode, isLibraryAvailable, selectedProductKey, selectedProduct, selectedTemplateKey, selectedSource, productMessage, productLoading, productFilterTerms, libraryLoading, libraryTagLoading, initialTemplateLoading, busy, form, installProgressState, areaTreeData, groupTreeData, spaceAreaSupported, categoryTree, categoryLoading, categoryFailed, loadProductCategories, totalProductCount, unclassifiedProductCount, selectedCategoryId, productCandidates, productTotal, productPageIndex, productPageSize, libraryProducts, libraryTagGroups, libraryPageIndex, libraryPageSize, libraryTotal, selectSource, selectProductCategory, selectUnclassifiedProductCategory, loadProductCandidates, loadDeviceLibraryTemplates, onAreaChange, editSpaceAreaSupported, sourceOptions, activePrimaryBusy, optionsFailed, retryOptions, editOptionsLoading, activeSubmitDisabled, activeErrorMessage, activeForm, activeFormRules, activeAreaTreeData, activeGroupTreeData, activeOnAreaChange, isCreating, showInstallProgress, installRecovery, installUnconfirmed, creationExtensionRef, activeSubmitText, setActiveFormRef, onActiveClose, backToSource, handleProductSelect, handleTemplateSelect, onActiveSubmit, handleExtensionCreated } = useIotDeviceCreationDialog(props, emit)
const route = useRoute()
const menuCode = getIotDeviceListMenuCode(route)
const confirmDiscard = useDeviceCreationLeave({
  open: () => props.open && !isEditMode.value && !props.parentId && creationSource.value === 'product'
    && !creationExtension.value && !showInstallProgress.value,
  editing: () => currentStep.value === 1,
  form,
  discard: () => emit('update:open', false),
})
async function closeDrawer() {
  if (!activePrimaryBusy.value && await confirmDiscard()) await onActiveClose()
}
const nameConfirmation = ref<HTMLElement>()
useDeviceCreationFields(menuCode, {
  confirmationTarget: () => nameConfirmation.value,
  open: () => props.open && !isEditMode.value,
  visible: () => active.value && props.allowed && !props.parentId
    && menuCode === getIotDeviceListMenuCode(route) && sourceOptions.value.some(item => item.value === 'product')
    && currentStep.value === 1 && creationSource.value === 'product' && !creationExtension.value
    && !initialTemplateLoading.value && !showInstallProgress.value
    && !!selectedProduct.value && selectedProduct.value.id === selectedProductKey.value,
  product: () => activeSubmitDisabled.value ? undefined : selectedProduct.value ?? undefined,
  mode: () => creationMode.value,
  form,
})
</script>

<style scoped src="./IotAddDeviceDrawer.css"></style>
<style scoped>
.add-device__name-confirmation:empty { display: none; }
</style>
