<template>
    <a-modal
        :maskClosable="false"
        :open="true"
        :title="$t('Product.index.660348-13')"
        @ok="handleSave"
        @cancel="handleCancel"
        :confirmLoading="loading"
    >
        <a-alert v-if="error" :message="error" type="error" show-icon />
        <a-alert
            :message="$t('Property.Save.639194-0')"
            type="warning"
            showIcon
        />
        <a-form
            :rules="rules"
            layout="vertical"
            ref="formRef"
            :model="modelRef"
            style="margin-top: 20px"
        >
            <a-form-item
                name="propertyValue"
                :label="data?.name || $t('Detail.Table.181708-0')"
            >
                <j-value-item
                    v-model:modelValue="modelRef.propertyValue"
                    :itemType="data?.valueType?.type || data?.dataType"
                    :options="options"
                />
            </a-form-item>
        </a-form>
    </a-modal>
</template>

<script lang="ts" setup>
import { usePropertyWrite } from './usePropertyWrite'
import type { HistoryProperty } from './Detail/propertyHistoryModel'
const props = withDefaults(defineProps<{ data?: HistoryProperty }>(), { data: () => ({}) })
const emit = defineEmits(['close'])
const { formRef, loading, error, modelRef, options, rules, handleSave, handleCancel } = usePropertyWrite(props, () => emit('close'))
</script>
