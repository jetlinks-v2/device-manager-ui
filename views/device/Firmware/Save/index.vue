<template>
    <a-modal
        :ok-text="$t('Save.index.978508-2')"
        :cancel-text="$t('Save.index.978508-3')"
        :open="true"
        centered
        wrap-class-name="firmware-save-modal"
        width="min(720px, calc(100vw - 48px))"
        :confirm-loading="loading"
        :ok-button-props="{ disabled: uploading }"
        :cancel-button-props="{ disabled: loading }"
        :closable="!loading"
        :keyboard="!loading"
        :mask-closable="false"
        destroy-on-close
        @cancel="handleCancel"
        @ok="handleOk"
    >
        <template #title>
            <header class="firmware-save__title">
                <span class="firmware-save__title-icon">
                    <AIcon :type="data.id ? 'EditOutlined' : 'PlusOutlined'" aria-hidden="true" />
                </span>
                <h3>{{ data.id ? $t('Save.index.978508-0') : $t('Save.index.978508-1') }}</h3>
            </header>
        </template>
        <div class="firmware-save__body">
            <a-form
                class="firmware-save__form"
                layout="vertical"
                :model="formData"
                :disabled="loading"
                name="basic"
                autocomplete="off"
            >
                <a-row :gutter="[24, 0]">
                    <a-col :span="24">
                        <a-form-item :label="$t('Application.index.385271-3')" v-bind="validateInfos.name">
                            <I18nTextField
                                :disabled="loading"
                                :placeholder="$t('Application.index.385271-4')"
                                v-model:value="formData.name"
                                v-model:i18nMessages="formData.i18nMessages"
                                field="name"
                                :label="$t('Application.index.385271-3')"
                                :i18n-max-length="64"
                                :maxlength="64"
                            />
                        </a-form-item>
                    </a-col>
                    <a-col :span="24">
                        <a-form-item
                            :label="$t('Save.index.978508-6')"
                            v-bind="validateInfos.productId"
                        >
                            <a-select
                                v-model:value="formData.productId"
                                :options="resolvedProductOptions"
                                :placeholder="$t('Save.index.978508-7')"
                                allow-clear
                                show-search
                                :filter-option="filterOption"
                            />
                        </a-form-item>
                    </a-col>
                    <a-col :span="12">
                        <a-form-item
                            :label="$t('Save.index.978508-8')"
                            v-bind="validateInfos.version"
                        >
                            <a-input
                                :placeholder="$t('Save.index.978508-9')"
                                v-model:value="formData.version"
                            />
                        </a-form-item>
                    </a-col>
                    <a-col :span="12">
                        <a-form-item
                            :label="$t('Save.index.978508-10')"
                            v-bind="validateInfos.versionOrder"
                        >
                            <a-input-number
                                :placeholder="$t('Save.index.978508-11')"
                                style="width: 100%"
                                :min="1"
                                :max="99999"
                                v-model:value="formData.versionOrder"
                            />
                        </a-form-item>
                    </a-col>
                    <a-col :span="12">
                        <a-form-item
                            :label="$t('Save.index.978508-12')"
                            v-bind="validateInfos.signMethod"
                        >
                            <a-select
                                v-model:value="formData.signMethod"
                                :options="[
                                    { label: 'MD5', value: 'md5' },
                                    { label: 'SHA256', value: 'sha256' },
                                ]"
                                :placeholder="$t('Save.index.978508-13')"
                                allow-clear
                                show-search
                                :filter-option="filterOption"
                                @change="changeSignMethod"
                            />
                        </a-form-item>
                    </a-col>
                    <a-col :span="12">
                        <a-form-item v-bind="validateInfos.sign">
                            <template #label>
                                {{ $t('Save.index.978508-14') }}
                                <a-tooltip :title="$t('Save.index.978508-15')">
                                    <AIcon
                                        type="QuestionCircleOutlined"
                                        class="firmware-save__hint-icon"
                                    />
                                </a-tooltip>
                            </template>
                            <a-input
                                :placeholder="$t('Save.index.978508-16')"
                                v-model:value="formData.sign"
                            />
                        </a-form-item>
                    </a-col>
                    <a-col :span="24">
                        <a-form-item
                            :label="$t('Save.index.978508-17')"
                            v-bind="validateInfos.url"
                        >
                            <FileUpload
                                :disabled="loading"
                                v-model:modelValue="formData.url"
                                v-model:extraValue="extraValue"
                                v-model:uploading="uploading"
                            />
                        </a-form-item>
                    </a-col>
                    <a-col :span="24">
                        <a-form-item :label="$t('Save.index.978508-35')" v-bind="validateInfos.size">
                            <a-input-number
                                style="width: 100%"
                                v-model:value="formData.size"
                                :placeholder="$t('Save.index.978508-34')"
                                :min="0"
                                addon-after="Byte"
                            />
                        </a-form-item>
                    </a-col>
                    <a-col :span="24">
                        <a-form-item
                            :label="$t('Save.index.978508-18')"
                            v-bind="validateInfos.properties"
                        >
                            <a-form
                                :class="{ 'firmware-save__properties': dynamicValidateForm.properties.length > 0 }"
                                layout="vertical"
                                ref="formRef"
                                name="dynamic_form_nest_item"
                                :model="dynamicValidateForm"
                                :disabled="loading"
                            >
                                <div
                                    class="firmware-save__property-row"
                                    v-for="(property, index) in dynamicValidateForm.properties"
                                    :key="property.keyid"
                                >
                                    <a-form-item
                                        :label="index === 0 ? 'Key' : undefined"
                                        class="firmware-save__property-field"
                                        :name="['properties', index, 'id']"
                                        :rules="{
                                            required: true,
                                            message: $t('Save.index.978508-19'),
                                        }"
                                    >
                                        <a-input
                                            v-model:value="property.id"
                                            :placeholder="$t('Save.index.978508-19')"
                                        />
                                    </a-form-item>
                                    <a-form-item
                                        :label="index === 0 ? 'Value' : undefined"
                                        class="firmware-save__property-field"
                                        :name="['properties', index, 'value']"
                                        :rules="{
                                            required: true,
                                            message: $t('Save.index.978508-20'),
                                        }"
                                    >
                                        <a-input
                                            v-model:value="property.value"
                                            :placeholder="$t('Save.index.978508-20')"
                                        />
                                    </a-form-item>
                                    <a-form-item
                                        :label="index === 0 ? $t('Save.index.978508-21') : undefined"
                                        class="firmware-save__property-action"
                                    >
                                        <a-popconfirm
                                            :disabled="loading"
                                            :title="$t('Save.index.978508-22')"
                                            @confirm="removeList(property)"
                                        >
                                            <a-tooltip :title="$t('Firmware.task.deleteRow')">
                                                <a-button
                                                    :disabled="loading"
                                                    type="text"
                                                    danger
                                                    :aria-label="$t('Firmware.task.deleteRow')"
                                                >
                                                    <template #icon><AIcon type="DeleteOutlined" /></template>
                                                </a-button>
                                            </a-tooltip>
                                        </a-popconfirm>
                                    </a-form-item>
                                </div>
                                <a-form-item class="firmware-save__property-add">
                                    <a-button type="dashed" block :disabled="loading" @click="addList">
                                        <AIcon type="PlusOutlined" />
                                        {{ $t('Save.index.978508-23') }}
                                    </a-button>
                                </a-form-item>
                            </a-form>
                        </a-form-item>
                    </a-col>
                    <a-col :span="24">
                        <a-form-item
                            :label="$t('Save.index.978508-24')"
                            v-bind="validateInfos.description"
                        >
                            <I18nTextField
                                :disabled="loading"
                                :placeholder="$t('Save.index.978508-25')"
                                v-model:value="formData.description"
                                v-model:i18nMessages="formData.i18nMessages"
                                field="description"
                                :label="$t('Save.index.978508-24')"
                                textarea
                                :maxlength="200"
                                :rows="3"
                                show-count
                            />
                        </a-form-item>
                    </a-col>
                </a-row>
            </a-form>
        </div>
    </a-modal>
</template>

<script lang="ts" setup>
import { I18nTextField } from '@jetlinks-web-core/components';
import FileUpload from './FileUpload.vue';
import { FirmwareSaveProps, useFirmwareSave } from './useFirmwareSave';

defineOptions({ name: 'FirmwareSaveModal' });

const props = defineProps(FirmwareSaveProps);
const emit = defineEmits<{ (event: 'change', saved: boolean): void }>();

const {
    $t,
    formRef,
    dynamicValidateForm,
    loading,
    uploading,
    formData,
    extraValue,
    resolvedProductOptions,
    validateInfos,
    removeList,
    addList,
    filterOption,
    handleOk,
    handleCancel,
    changeSignMethod,
} = useFirmwareSave(props, emit);
</script>

<style lang="less" scoped>
:global(.firmware-save-modal .ant-modal) {
    max-width: calc(100vw - 48px);
    padding-bottom: 0;
}

:global(.firmware-save-modal .ant-modal-content) {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 48px);
    overflow: hidden;
}

:global(.firmware-save-modal .ant-modal-header),
:global(.firmware-save-modal .ant-modal-footer) {
    flex: none;
}

:global(.firmware-save-modal .ant-modal-body) {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
}

.firmware-save__title {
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

.firmware-save__title-icon {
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

.firmware-save__form {
    > :deep(.ant-row > .ant-col > .ant-form-item) {
        margin-bottom: var(--space-4);
    }

    > :deep(.ant-row > .ant-col:last-child > .ant-form-item) {
        margin-bottom: 0;
        padding-bottom: var(--space-1);
    }
}

.firmware-save__hint-icon {
    margin-left: var(--space-1);
}

.firmware-save__properties {
    border: 1px dashed var(--line-strong);
    border-radius: var(--r-3);
    padding: var(--space-3);
}

.firmware-save__property-row {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    margin-bottom: var(--space-3);

    :deep(.ant-form-item) {
        margin-bottom: 0;
    }
}

.firmware-save__property-field {
    flex: 1 1 0;
    min-width: 0;
}

.firmware-save__property-action {
    flex: none;
}

.firmware-save__property-add {
    margin-bottom: 0;
}
</style>
