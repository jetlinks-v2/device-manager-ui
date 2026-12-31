<template>
  <a-modal
    :open="true"
    width="min(720px, calc(100vw - 48px))"
    :mask-closable="false"
    destroy-on-close
    @cancel="handleCancel"
  >
    <template #title>
      <div class="protocol-save__title">
        <span class="protocol-save__title-icon" aria-hidden="true">
          <AIcon :type="protocolId ? 'EditOutlined' : 'PlusOutlined'" />
        </span>
        <span>
          {{ protocolId ? $t('Protocol.save.editTitle') : $t('Protocol.save.addTitle') }}
        </span>
      </div>
    </template>

    <div class="protocol-save__body">
      <a-alert
        v-if="detailError"
        class="protocol-save__alert"
        type="error"
        show-icon
        :message="$t('Protocol.save.detailLoadFailed')"
      >
        <template #action>
          <a-button size="small" @click="retryLoadDetail">
            {{ $t('Protocol.list.retry') }}
          </a-button>
        </template>
      </a-alert>

      <a-spin :spinning="detailLoading">
        <a-form
          ref="formRef"
          layout="vertical"
          :model="formData"
          :disabled="draftLocked"
          name="protocol-save-form"
          autocomplete="off"
        >
          <a-form-item
            :label="$t('Save.index.903552-2')"
            name="name"
            :rules="[
              { required: true, message: $t('Save.index.903552-3'), trigger: 'blur' },
              { max: 64, message: $t('Save.index.903552-4') },
            ]"
          >
            <I18nTextField
              v-model:value="formData.name"
              v-model:i18nMessages="formData.i18nMessages"
              :placeholder="$t('Save.index.903552-3')"
              field="name"
              :label="$t('Save.index.903552-2')"
              :i18n-max-length="64"
              :disabled="draftLocked"
            />
          </a-form-item>

          <a-form-item
            v-if="displayTypes.length > 1"
            :label="$t('Save.index.903552-5')"
            name="type"
            :rules="[
              { required: true, message: $t('Save.index.903552-6'), trigger: 'blur' },
            ]"
          >
            <div
              class="protocol-type-row"
              role="radiogroup"
              :aria-label="$t('Save.index.903552-5')"
            >
              <button
                v-for="t in displayTypes"
                :key="t"
                type="button"
                role="radio"
                class="protocol-type-row__item"
                :class="{ 'is-active': currentTypeId === t }"
                :aria-checked="currentTypeId === t"
                :disabled="Boolean(protocolId) || loading || draftLocked"
                :aria-disabled="Boolean(protocolId) || loading || draftLocked"
                @click="onTypeItemClick(t)"
              >
                <AIcon :type="protocolTypeFontIcon(t)" class="protocol-type-row__icon" />
                <span>{{ typeLabel(t) }}</span>
              </button>
            </div>
          </a-form-item>

          <a-form-item
            v-if="!isMarketplaceType"
            :label="$t('Save.index.903552-7')"
            :name="['configuration', 'location']"
            :rules="locationRules"
          >
            <p v-if="typeHint(currentTypeId)" class="protocol-type-hint">
              {{ typeHint(currentTypeId) }}
            </p>
            <a-input
              v-if="currentTypeId === 'local'"
              v-model:value="formData.configuration.location"
              :placeholder="$t('Save.index.903552-8')"
            />
            <FileUpload
              v-else-if="currentTypeId === 'jar'"
              v-model:modelValue="formData.configuration.location"
              :disabled="draftLocked"
              @loading-change="fileLoading = $event"
              @change="handleFileUploadChange"
            />
          </a-form-item>

          <a-form-item v-else class="protocol-marketplace-item">
            <div v-if="protocolId && hasMarketplacePackage" class="protocol-marketplace-panel">
              <div class="protocol-marketplace-panel__label">
                {{ $t('Save.index.marketplaceCurrentPackage') }}
              </div>
              <div class="protocol-marketplace-panel__value">
                <span class="protocol-marketplace-panel__name">{{ marketplacePackageName }}</span>
                <span v-if="marketplacePackageVersion" class="protocol-marketplace-panel__version">
                  {{ marketplacePackageVersion }}
                </span>
              </div>
            </div>
            <j-permission-button
              type="primary"
              :disabled="draftLocked || loading"
              :has-permission="writePermission"
              @click="openMarketplaceInstall"
            >
              {{ $t('Save.index.marketplaceInstallOpenBtn') }}
            </j-permission-button>
          </a-form-item>

          <a-form-item :label="$t('Save.index.903552-9')" name="description">
            <I18nTextField
              v-model:value="formData.description"
              v-model:i18nMessages="formData.i18nMessages"
              :placeholder="$t('Save.index.903552-10')"
              field="description"
              :label="$t('Save.index.903552-9')"
              textarea
              :maxlength="200"
              :rows="3"
              show-count
              :disabled="draftLocked"
            />
          </a-form-item>
        </a-form>
      </a-spin>
    </div>

    <template #footer>
      <div class="protocol-save__footer">
        <a-button @click="handleCancel">{{ $t('Save.index.903552-11') }}</a-button>
        <j-permission-button
          v-if="!isMarketplaceType || protocolId"
          type="primary"
          :loading="loading"
          :disabled="fileLoading || draftLocked"
          :has-permission="writePermission"
          @click="handleOk"
        >
          {{ $t('Save.index.903552-12') }}
        </j-permission-button>
      </div>
    </template>
  </a-modal>

  <MarketplaceProtocolInstallModal
    v-model:visible="marketplaceInstallVisible"
    :install-payload="installPayload"
    :protocol-edit-mode="Boolean(protocolId)"
    :default-keyword="marketplacePackageId"
    @success="onMarketplaceInstallSuccess"
  />
</template>

<script setup lang="ts">
import { toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { I18nTextField } from '@jetlinks-web-core/components'
import FileUpload from './FileUpload.vue'
import MarketplaceProtocolInstallModal from '../components/MarketplaceProtocolInstallModal.vue'
import { protocolTypeFontIcon } from '../protocolTypeAssets'
import { useProtocolSave } from './useProtocolSave'

defineOptions({ name: 'ProtocolSaveModal' })

const props = defineProps({
  data: {
    type: Object as () => Record<string, any>,
    default: () => ({}),
  },
})

const emit = defineEmits<{
  (e: 'change', saved: boolean): void
}>()

const { t: $t } = useI18n()

const {
  formRef,
  loading,
  fileLoading,
  detailLoading,
  detailError,
  draftLocked,
  protocolId,
  writePermission,
  formData,
  currentTypeId,
  isMarketplaceType,
  displayTypes,
  locationRules,
  marketplaceInstallVisible,
  marketplacePackageId,
  marketplacePackageName,
  marketplacePackageVersion,
  hasMarketplacePackage,
  installPayload,
  typeLabel,
  typeHint,
  retryLoadDetail,
  onTypeItemClick,
  handleFileUploadChange,
  openMarketplaceInstall,
  onMarketplaceInstallSuccess,
  handleOk,
  handleCancel,
} = useProtocolSave({
  data: toRef(props, 'data'),
  onDone: (saved) => emit('change', saved),
})
</script>

<style scoped lang="less" src="./protocolSave.less"></style>
