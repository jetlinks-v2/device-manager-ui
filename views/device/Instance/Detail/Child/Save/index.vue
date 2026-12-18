<template>
    <a-modal
        open
        :title="$t('Save.index.126289-0')"
        width="600px"
        @ok="onSave"
        @cancel="emits('close')"
        :confirmLoading="loading"
    >
        <a-alert v-if="failed" type="error" show-icon :message="$t('Save.index.912481-23')" />
        <a-form layout="vertical" :model="form" ref="formRef">
            <a-form-item
                :label="$t('Save.index.126289-1')"
                name="name"
                :rules="[
                    { required: true, message: $t('Save.index.126289-2') },
                    {
                        max: 64,
                        message: $t('Save.index.126289-3'),
                    },
                ]"
            >
                <a-input
                    v-model:value="form.name"
                    :placeholder="$t('Save.index.126289-2')"
                ></a-input>
            </a-form-item>

            <a-form-item
                :label="$t('Save.index.126289-4')"
                name="productId"
                :rules="{ required: true, message: $t('Save.index.126289-5') }"
            >
                <a-select
                    @change="selectChange"
                    v-model:value="form.productId"
                    :placeholder="$t('Save.index.126289-5')"
                >
                    <a-select-option
                        v-for="i in productList"
                        :key="i.id"
                        :value="i.id"
                    >
                        {{ i.name }}
                    </a-select-option>
                </a-select>
            </a-form-item>
        </a-form>
    </a-modal>
</template>

<script setup lang="ts">
import { useGatewayChildEditor } from './useGatewayChildEditor'
defineOptions({ name: 'Save' })
const emits = defineEmits<{ close: [] }>()
const { $t, form, formRef, loading, failed, productList, selectChange, onSave, loadProducts } = useGatewayChildEditor(() => emits('close'))
</script>

<style lang="less" scoped></style>
