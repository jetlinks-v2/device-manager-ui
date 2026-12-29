<template>
  <PopoverModal
    v-model:visible="visible"
    :placement="placement"
    @ok="onOk"
    @cancel="onCancel"
  >
    <template #content>
      <div style="width: 250px">
        <a-form ref="formRef" layout="vertical" :model="formData">
          <Item v-model:value="formData.value" />
        </a-form>
      </div>
    </template>
    <slot>
      <a-button type="link" :disabled="disabled" style="padding: 0">
        <template #icon>
          <AIcon type="EditOutlined" />
        </template>
      </a-button>
    </slot>
  </PopoverModal>
</template>

<script setup lang="ts">
import PopoverModal from '../Popover/index.vue'
import Item from './Item.vue'
import { useBooleanParameters } from './useBooleanParameters'
import type { PopoverProps } from 'ant-design-vue'
defineOptions({ name: 'MetadataBoolean' })
const props = withDefaults(defineProps<{
  trueText?: string; trueValue?: string | number | boolean; falseText?: string; falseValue?: string | number | boolean
  placement?: PopoverProps['placement']; disabled?: boolean
}>(), { placement: 'top', disabled: false })
const emit = defineEmits<{
  'update:trueText': [value: string]; 'update:falseText': [value: string]
  'update:trueValue': [value: string | number | boolean]; 'update:falseValue': [value: string | number | boolean]
  confirm: [value: { trueText: string; trueValue: string | number | boolean; falseText: string; falseValue: string | number | boolean }]
  cancel: []
}>()
const { formRef, visible, formData, onOk, onCancel } = useBooleanParameters(props, emit)
</script>

<style scoped>

</style>
