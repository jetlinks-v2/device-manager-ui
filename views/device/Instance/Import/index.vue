<template>
    <a-modal
        :maskClosable="false"
        width="800px"
        :open="true"
        :title="$t('Import.index.103541-0')"
        @cancel="handleCancel"
    >
        <div style="margin-top: 10px">
            <a-alert v-if="error" :message="error" type="error" show-icon>
                <template #action><a-button size="small" @click="reload">{{ $t('device.detail.actions.retry') }}</a-button></template>
            </a-alert>
            <a-form :layout="'vertical'">
                <a-row>
                    <a-col span="24">
                        <a-form-item :label="$t('Import.index.103541-1')" required>
                            <a-select
                                showSearch
                                :loading="loading"
                                v-model:value="modelRef.product"
                                :placeholder="$t('Import.index.103541-2')"
                            >
                                <a-select-option
                                    :value="item.id"
                                    v-for="item in productList"
                                    :key="item.id"
                                    :label="item.name"
                                    >{{ item.name }}</a-select-option
                                >
                            </a-select>
                        </a-form-item>
                    </a-col>
                    <a-col span="24">
                        <a-form-item :label="$t('Import.index.103541-3')" v-if="modelRef.product">
                            <FileFormat v-model="modelRef.file" />
                        </a-form-item>
                    </a-col>
                    <a-col span="12">
                        <a-form-item :label="$t('Import.index.103541-4')" v-if="modelRef.product">
                            <NormalUpload
                                :product="modelRef.product"
                                v-model="modelRef.upload"
                                :file="modelRef.file"
                            />
                        </a-form-item>
                    </a-col>
                </a-row>
            </a-form>
        </div>
        <template #footer>
            <a-button type="primary" @click="handleSave">{{ $t('Import.index.103541-5') }}</a-button>
        </template>
    </a-modal>
</template>

<script lang="ts" setup>
import { useLegacyDeviceImport } from './useLegacyDeviceImport'
const emit = defineEmits(['close', 'save'])
const { productList, modelRef, loading, error, reload, handleCancel, handleSave } = useLegacyDeviceImport(emit)
</script>
