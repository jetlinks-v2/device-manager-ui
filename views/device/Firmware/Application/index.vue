<template>
    <a-modal
        :open="true"
        centered
        wrap-class-name="firmware-application-modal"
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
        <template #title>
            <header class="firmware-application__title">
                <span class="firmware-application__title-icon">
                    <AIcon type="PlusOutlined" aria-hidden="true" />
                </span>
                <h3>{{ $t('Application.index.385271-0') }}</h3>
            </header>
        </template>
        <div class="firmware-application__body">
            <a-form class="firmware-application__form" layout="vertical" :model="formData" :disabled="submitting">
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
:global(.firmware-application-modal .ant-modal) {
    max-width: calc(100vw - 48px);
    padding-bottom: 0;
}

:global(.firmware-application-modal .ant-modal-content) {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 48px);
    overflow: hidden;
}

:global(.firmware-application-modal .ant-modal-header),
:global(.firmware-application-modal .ant-modal-footer) {
    flex: none;
}

:global(.firmware-application-modal .ant-modal-body) {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
}

.firmware-application {
    &__title {
        display: flex;
        align-items: center;
        gap: var(--space-3);

        h3 {
            margin: 0;
            color: var(--text-color);
            font-size: var(--fs-h3);
            font-weight: 700;
        }
    }

    &__title-icon {
        display: inline-grid;
        place-items: center;
        width: 2rem;
        height: 2rem;
        border-radius: var(--r-5);
        background: var(--primary-color-soft);
        color: var(--primary-color);

        :deep(svg) {
            width: 1rem;
            height: 1rem;
        }
    }

    &__form {
        :deep(.ant-form-item) {
            margin-bottom: var(--space-4);
        }

        :deep(.ant-form-item:last-child) {
            margin-bottom: 0;
            padding-bottom: var(--space-1);
        }

        :deep(.ant-upload-drag .ant-upload-btn) {
            padding: var(--space-3) var(--space-4);
        }

        :deep(.ant-upload-drag .ant-upload-drag-icon) {
            margin-bottom: var(--space-2);
        }

        :deep(.ant-upload-drag .ant-upload-hint) {
            margin-bottom: 0;
        }
    }
}
</style>
