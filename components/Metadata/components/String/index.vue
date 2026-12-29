<template>
  <PopoverModal
    v-model:visible="visible"
    :placement="placement"
    @ok="onOk"
    @cancel="onCancel"
  >
    <template #content>
      <div style="width: 200px">
        <a-form ref="formRef" layout="vertical" :model="formData">
          <Item v-model:value="formData.maxLength"/>
        </a-form>
      </div>
    </template>
    <slot>
      <a-button type="link" :disabled="disabled" style="padding: 0">
        <template #icon>
          <AIcon type="EditOutlined"/>
        </template>
      </a-button>
    </slot>
  </PopoverModal>
</template>

<script setup lang="ts">
import PopoverModal from '../Popover/index.vue'
import Item from './Item.vue'
import { useStringParameters } from './useStringParameters'
import type { MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'
import type { PopoverProps } from 'ant-design-vue'
defineOptions({ name: 'MetadataString' })
const props = withDefaults(defineProps<{ value?: MetadataValueType; placement?: PopoverProps['placement']; disabled?: boolean }>(), { value: () => ({}), placement: 'top', disabled: false })
const emit = defineEmits<{ 'update:value': [value: MetadataValueType]; confirm: [value: MetadataValueType]; cancel: [] }>()
const { formRef, visible, formData, onOk, onCancel } = useStringParameters(props, emit)
</script>

<style scoped>

</style>
