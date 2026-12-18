<template>
    <PopoverModal
        v-model:visible="visible"
        :placement="placement"
        @ok="onOk"
        @cancel="onCancel"
    >
        <template #content>
            <div style="width: 560px">
                <a-form ref="formRef" layout="vertical" :model="formData">
                    <a-form-item
                        :label="$t('Array.index.399995-0')"
                        required
                        name="type"
                        :rules="rules"
                        :validate-first="true"
                    >
                        <ArrayTypeSelect
                            v-model:value="formData.type"
                            :data="formData"
                            :filter="level <= 2 ? [] : ['object', 'array']"
                            @changeFormData="TypeChange"
                        />
                    </a-form-item>
                    <ScaleItem
                        v-if="showDouble"
                        v-model:value="formData.scale"
                    />
                    <StringItem
                        v-else-if="showString"
                        v-model:value="formData.expands.maxLength"
                    />
                    <BooleanItem
                        v-else-if="showBoolean"
                        v-model:value="formData.boolean"
                        name="boolean"
                    />
                    <DateItem
                        v-else-if="showDate"
                        v-model:value="formData.format"
                    />
                    <EnumItem
                        ref="enumTableRef"
                        v-else-if="showEnum"
                        v-model:value="formData.enum.elements"
                    />
                    <ObjectItem
                      ref="tableRef"
                      v-else-if="showObject && level <= 2"
                      v-model:value="formData.properties"
                      :level="level + 1"
                    />
                    <a-form-item
                        v-else-if="showArray"
                        :label="$t('Array.index.399995-1')"
                        required
                        :name="['elementType', 'type']"
                        :rules="[
                            { required: true, message: $t('Array.index.399995-2') },
                        ]"
                    >
                        <TypeSelect
                            v-model:value="formData.elementType"
                            :filter="['array', 'object']"
                        />
                    </a-form-item>
                </a-form>
            </div>
        </template>
        <slot>
            <a-button type="link" :disabled="disabled" style="padding: 0">
                <template #icon>
                    <AIcon
                        type="EditOutlined"
                        :class="{ 'table-form-required-aicon': !value.type }"
                    />
                </template>
            </a-button>
        </slot>
    </PopoverModal>
</template>

<script setup lang="ts">
import PopoverModal from '../Popover/index.vue'
import TypeSelect from '../Type/index.vue'
import ArrayTypeSelect from './ArrayTypeSelect.vue'
import ScaleItem from '../Double/ScaleItem.vue'
import StringItem from '../String/Item.vue'
import BooleanItem from '../Boolean/Item.vue'
import DateItem from '../Date/Item.vue'
import EnumItem from '../Enum/Item.vue'
import { defineAsyncComponent } from 'vue'
// 数组只有选择对象类型并打开时才展开递归字段编辑器。
const ObjectItem = defineAsyncComponent(() => import('../Object/Item.vue'))
import { useArrayTypeDraft } from './useArrayTypeDraft'
import type { MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'
import type { PopoverProps } from 'ant-design-vue'
import type { PropType } from 'vue'

defineOptions({ name: 'MetadataArray' })
const emit = defineEmits<{
  'update:value': [value: MetadataValueType]
  confirm: [value: MetadataValueType]
  cancel: []
}>()
const props = defineProps({
  value: { type: Object as PropType<MetadataValueType>, default: () => ({}) },
  unitOptions: { type: [Array, Function], default: () => [] },
  placement: { type: String as PropType<PopoverProps['placement']>, default: 'top' },
  disabled: { type: Boolean, default: false },
  level: { type: Number, default: 1 },
})
const { $t, formRef, enumTableRef, tableRef, visible, formData, rules, showDouble, showString,
  showBoolean, showDate, showEnum, showArray, showObject, onOk, onCancel, TypeChange } = useArrayTypeDraft(props, emit)
</script>

<style scoped></style>
