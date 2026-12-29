<template>
    <a-modal
        :mask-closable="false"
        :title="$t('Import.index.603910-0')"
        destroy-on-close
        v-model:open="_visible"
        @cancel="close"
        @ok="handleImport"
        :confirm-loading="loading"
    >
        <div class="import-content">
            <p class="import-tip">
                <AIcon
                    type="ExclamationCircleOutlined"
                    style="margin-right: 5px"
                />
                <template v-if="type === 'product'">
                    {{ $t('Import.index.603910-1') }}
                </template>
                <template v-else>
                    {{ $t('Import.index.603910-2') }}
                </template>
            </p>
        </div>
        <a-alert v-if="error" :message="error" type="error" show-icon closable @close="error = ''" />
        <a-form layout="vertical" ref="formRef" :model="formModel">
            <a-form-item
                v-if="type === 'product'"
                :label="$t('Import.index.603910-3')"
                name="type"
                :rules="[
                    {
                        required: true,
                        message: $t('Import.index.603910-4'),
                    },
                ]"
            >
                <a-select v-model:value="formModel.type">
                    <a-select-option value="copy">{{ $t('Import.index.603910-5') }}</a-select-option>
                    <a-select-option value="import">{{ $t('Import.index.603910-0') }}</a-select-option>
                </a-select>
            </a-form-item>
            <a-form-item
                :label="$t('Import.index.603910-6')"
                :rules="[
                    {
                        required: true,
                        message: $t('Import.index.603910-7'),
                    },
                ]"
                name="copy"
                v-if="formModel.type === 'copy'"
            >
                <a-select
                    :options="productList"
                    :loading="optionsLoading"
                    v-model:value="formModel.copy"
                    option-filter-prop="label"
                    :placeholder="$t('Import.index.603910-7')"
                    showSearch
                ></a-select>
            </a-form-item>
            <a-form-item
                :label="$t('Import.index.603910-8')"
                :rules="[
                    {
                        required: true,
                        message: $t('Import.index.603910-9'),
                    },
                ]"
                name="metadata"
                v-if="type === 'device' || formModel.type === 'import'"
            >
                <a-select v-model:value="formModel.metadata">
                    <a-select-option v-for="i in codecs" :value="i.id">{{
                        i.name
                    }}</a-select-option>
                </a-select>
            </a-form-item>
            <a-form-item
                :label="$t('Import.index.603910-10')"
                :rules="[
                    {
                        required: true,
                        message: $t('Import.index.603910-11'),
                    },
                ]"
                name="metadataType"
                v-if="type === 'device' || formModel.type === 'import'"
            >
                <a-select
                    v-model:value="formModel.metadataType"
                    @change="formModel.import = undefined"
                >
                    <a-select-option value="file">{{ $t('Import.index.603910-12') }}</a-select-option>
                    <a-select-option value="script">{{ $t('Import.index.603910-13') }}</a-select-option>
                </a-select>
            </a-form-item>
            <a-form-item
                v-if="
                    formModel.type === 'import' &&
                    formModel.metadataType === 'file'
                "
                :label="$t('Import.index.603910-12')"
                name="import"
                :rules="[
                    {
                        required: true,
                        message: $t('Import.index.603910-14'),
                    },
                ]"
            >
                <a-upload
                    v-model:file-list="fileList"
                    :before-upload="beforeUpload"
                    accept=".json"
                    :show-upload-list="false"
                    :action="FileStaticPath()"
                    :headers="getUploadHeaders()"
                    @change="fileChange"
                >
                    <a-button>
                        <template #icon
                            ><AIcon type="UploadOutlined"
                        /></template>
                        {{ $t('Import.index.603910-15') }}
                    </a-button>
                </a-upload>
                <div style="margin-left: 10px; color: rgba(0, 0, 0, 0.6)">
                    {{ $t('Import.index.603910-16') }}
                </div>
            </a-form-item>
            <a-form-item
                :rules="[
                    {
                        required: true,
                        message: $t('Import.index.603910-17'),
                    },
                ]"
                name="import"
                v-if="
                    (type === 'device' || formModel.type === 'import') &&
                    formModel.metadataType === 'script'
                "
            >
                <template #label>
                    <a-space>
                        {{ $t('Import.index.603910-18') }}
                        <DocumentHelp code="device/Product" help-key="metadata.importScript" />
                    </a-space>
                </template>
                <MonacoEditor
                    v-model:modelValue="formModel.import"
                    theme="vs"
                    style="height: 300px"
                    lang="json"
                ></MonacoEditor>
            </a-form-item>
        </a-form>
    </a-modal>
</template>
<script setup lang="ts">
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { useMetadataImport } from './useMetadataImport'
defineOptions({ name: 'Import' })
const props = defineProps<{ visible: boolean; type: 'device' | 'product' }>()
const emit = defineEmits<{ 'update:visible': [value: boolean]; submit: [value: object] }>()
const { $t, _visible, close, loading, error, optionsLoading, formModel, fileList, formRef, codecs,
  productList, beforeUpload, fileChange, handleImport, FileStaticPath, getUploadHeaders, loadOptions } = useMetadataImport(props, emit)
</script>
<style scoped lang="less">
.import-content {
    background: rgb(236, 237, 238);

    .import-tip {
        padding: 10px;
    }
}

.upload-button {
    width: 37px;
    height: 30px;
    line-height: 30px;
    margin: 0 -11px;
}
</style>
