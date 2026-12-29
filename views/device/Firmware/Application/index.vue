<template>
    <a-modal
        :open="true"
        :title="$t('Application.index.385271-0')"
        :ok-text="$t('Application.index.385271-1')"
        :cancel-text="$t('Application.index.385271-2')"
        :confirm-loading="submitting"
        :ok-button-props="{ disabled: okDisabled }"
        :cancel-button-props="{ disabled: submitting }"
        :closable="!submitting"
        :keyboard="!submitting"
        :mask-closable="false"
        destroy-on-close
        width="min(720px, calc(100vw - 48px))"
        @ok="handleOk"
        @cancel="handleCancel"
    >
        <div class="firmware-application__body">
            <a-form layout="vertical" :model="formData" :disabled="submitting">
                <a-form-item
                    :label="$t('Application.index.385271-3')"
                    v-bind="validateInfos.name"
                >
                    <I18nTextField
                        :disabled="submitting"
                        v-model:value="formData.name"
                        v-model:i18nMessages="formData.i18nMessages"
                        field="name"
                        :label="$t('Application.index.385271-3')"
                        :i18n-max-length="64"
                        :maxlength="64"
                        :placeholder="$t('Application.index.385271-4')"
                    />
                </a-form-item>
                <a-form-item
                    :label="$t('Application.index.385271-5')"
                    v-bind="validateInfos.productId"
                >
                    <a-select
                        v-model:value="formData.productId"
                        :options="props.productOptions"
                        :placeholder="$t('Application.index.385271-6')"
                        allow-clear
                        show-search
                        :filter-option="filterOption"
                        @change="handleProductChange"
                    />
                </a-form-item>
                <a-form-item
                    :label="$t('Application.index.385271-7')"
                    :extra="
                        formData.productId
                            ? $t('Application.index.385271-8')
                            : $t('Application.index.385271-9')
                    "
                >
                    <FileUpload
                        :disabled="!formData.productId || submitting"
                        v-model:uploading="uploading"
                        @change="handleFileChange"
                    />
                </a-form-item>
                <a-form-item :label="$t('Application.index.385271-10')">
                    <a-spin v-if="parsing" :tip="$t('Application.index.385271-11')" />
                    <a-descriptions
                        v-else-if="preview"
                        bordered
                        size="small"
                        :column="2"
                    >
                        <a-descriptions-item :label="$t('Firmware.index.858355-2')">
                            {{ preview.version }}
                        </a-descriptions-item>
                        <a-descriptions-item :label="$t('Application.index.385271-13')">
                            {{ preview.metadata.application.buildVersion }}
                        </a-descriptions-item>
                        <a-descriptions-item :label="$t('Application.index.385271-14')">
                            {{ preview.metadata.application.requiredJavaVersion }}
                        </a-descriptions-item>
                        <a-descriptions-item :label="$t('Application.index.385271-15')">
                            <a-space wrap>
                                <a-tag
                                    v-for="version in preview.metadata.application.upgradeToVersions"
                                    :key="version"
                                >
                                    {{ version }}
                                </a-tag>
                            </a-space>
                        </a-descriptions-item>
                    </a-descriptions>
                    <a-alert
                        v-else
                        type="info"
                        show-icon
                        :message="$t('Application.index.385271-16')"
                    />
                </a-form-item>
                <a-form-item
                    :label="$t('Application.index.385271-17')"
                    v-bind="validateInfos.description"
                >
                    <I18nTextField
                        :disabled="submitting"
                        v-model:value="formData.description"
                        v-model:i18nMessages="formData.i18nMessages"
                        field="description"
                        :label="$t('Application.index.385271-17')"
                        textarea
                        :maxlength="200"
                        :rows="3"
                        show-count
                        :placeholder="$t('Application.index.385271-18')"
                    />
                </a-form-item>
            </a-form>
        </div>
    </a-modal>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';
import { I18nTextField } from '@jetlinks-web-core/components';
import FileUpload from './FileUpload.vue';
import { useApplicationFirmwareSave } from './useApplicationFirmwareSave';
import type { FirmwareProductOption, FormDataType } from '../type';

defineOptions({ name: 'ApplicationFirmwareSave' });

const props = defineProps({
    productOptions: {
        type: Array as PropType<FirmwareProductOption[]>,
        default: () => [],
    },
});

const emit = defineEmits<{
    (event: 'change', saved: boolean): void;
    (event: 'fallback', data: Partial<FormDataType>): void;
}>();

const {
    $t,
    formData,
    preview,
    uploading,
    parsing,
    submitting,
    validateInfos,
    okDisabled,
    filterOption,
    handleProductChange,
    handleFileChange,
    handleOk,
    handleCancel,
} = useApplicationFirmwareSave(emit);
</script>

<style lang="less" scoped>
.firmware-application__body {
    max-height: min(68vh, 640px);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-right: var(--space-1);
}
</style>
