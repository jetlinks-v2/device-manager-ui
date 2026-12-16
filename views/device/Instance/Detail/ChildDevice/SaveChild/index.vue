<template>
    <div>
        <TitleComponent :data="$t('SaveChild.index.898555-0')">
            <template #extra>
                <a-button @click="comeBack" style="margin-left: 10px;">{{ $t('SaveChild.index.898555-1') }}</a-button>
            </template>
        </TitleComponent>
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
import { onMounted, reactive, ref } from 'vue'
import { addDevice, editDevice, getProductListNoPage, saveDeviceMapping } from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
const props = defineProps<{ childData?: { id?: string; name?: string; productId?: string } }>()
const emit = defineEmits<{ closeChildSave: [saved?: boolean] }>()
const store = useInstanceStore(), formRef = ref(), saving = ref(false)
const productList = ref<{ id: string; name: string }[]>([])
const form = reactive({ name: props.childData?.name || '', productId: props.childData?.productId || '' })
const createdId = ref('')
const comeBack = () => emit('closeChildSave')
onMounted(async () => {
    const response = await getProductListNoPage({ terms: [{ column: 'accessProvider', value: 'edge-child-device' }] })
    if (response.success) productList.value = response.result
})
async function save() {
    if (saving.value) return
    await formRef.value.validateFields()
    saving.value = true
    try {
        const parentId = store.current.id
        const payload = { ...form, parentId, productName: productList.value.find(p => p.id === form.productId)?.name }
        if (props.childData?.id) {
            if (!(await editDevice({ ...payload, id: props.childData.id })).success) return
        } else {
            if (!createdId.value) {
                const created = await addDevice(payload)
                if (!created.success) return
                createdId.value = created.result.id
            }
            // 子设备绑定仍需通知网关；不再读写任何点位映射。
            if (!(await saveDeviceMapping(parentId, { info: [{ deviceId: createdId.value, deviceName: form.name }] })).success) return
        }
        emit('closeChildSave', true)
    } finally { saving.value = false }
}
</script>
