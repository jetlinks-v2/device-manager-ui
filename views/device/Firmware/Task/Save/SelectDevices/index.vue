<template>
  <a-tooltip :title="$t('Firmware.device.selectDevices')">
    <a-button
      :type="selected ? 'link' : 'text'"
      :disabled="Boolean(data?.view)"
      :aria-label="$t('Firmware.device.selectDevices')"
      @click="onVisible"
    >
      <template #icon><AIcon type="EditOutlined" /></template>
    </a-button>
  </a-tooltip>
  <Modal
    v-if="visible"
    :data="modelValue"
    :productId="productId"
    :type="selectType"
    @close="visible = false"
    @save="handleOk"
  />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Modal from './Modal.vue'
import {
  useFirmwareSelectionField,
  type FirmwareSelectionFieldProps,
  type FirmwareSelectionFieldEvents,
} from './useFirmwareSelectionField'

defineOptions({ name: 'FirmwareSelectionField' })

const { t: $t } = useI18n()
const props = withDefaults(defineProps<FirmwareSelectionFieldProps>(), {
  data: () => ({}),
  productId: '',
})
const emit = defineEmits<FirmwareSelectionFieldEvents>()
const { selectType, visible, selected, handleOk, onVisible } = useFirmwareSelectionField(props, emit)
</script>
