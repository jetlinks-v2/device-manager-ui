<template>
    <div>
        <TitleComponent :data="$t('SaveChild.index.898555-0')">
            <template #extra>
                <a-button @click="comeBack" style="margin-left: 10px;">{{ $t('SaveChild.index.898555-1') }}</a-button>
            </template>
        </TitleComponent>
        <a-alert v-if="failed" type="error" show-icon :message="$t('Save.index.912481-23')" />
    <a-form layout="vertical" :disabled="saving" :model="form" ref="formRef">
            <a-row :gutter="24">
                <a-col :span="12">
                    <a-form-item
                        :label="$t('SaveChild.index.898555-2')"
                        name="name"
                        :rules="{ required: true, message: $t('SaveChild.index.898555-3') }"
                    >
                        <a-input v-model:value="form.name" :disabled="!!createdId" />
                    </a-form-item>
                </a-col>
                <a-col :span="12">
                    <a-form-item
                        :label="$t('SaveChild.index.898555-4')"
                        name="productId"
                        :rules="{ required: true, message: $t('SaveChild.index.898555-5') }"
                    >
                        <a-select
                            :disabled="!!props.childData?.id || !!createdId"
                            v-model:value="form.productId"
                        >
                            <a-select-option
                                v-for="i in productList"
                                :key="i.id"
                                :value="i.id"
                                >{{ i.name }}</a-select-option
                            >
                        </a-select>
                    </a-form-item>
                </a-col>
            </a-row>
            <j-permission-button type="primary" hasPermission="device/Instance:update" :loading="saving" @click="save">{{ $t('Child.index.135369-2') }}</j-permission-button>
        </a-form>
    </div>
</template>
<script setup lang="ts">

import { useDeviceChildEditor, DeviceChildEditorProps, type DeviceChildEditorEvents } from './useDeviceChildEditor'
const props = defineProps<DeviceChildEditorProps>()
const emit = defineEmits<DeviceChildEditorEvents>()
const { failed, loadProducts, formRef, saving, productList, form, createdId, comeBack, save } = useDeviceChildEditor(props, emit)

</script>
