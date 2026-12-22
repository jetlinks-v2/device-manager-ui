<template>
  <InklingDevice :accessId="accessId" :multiple="true" :locked="locked" @change="change" />
</template>

<script setup lang='ts'>
import InklingDevice from '../../components/InklingDevice/index.vue'
import type { InklingDeviceOption } from '../../../../api/inklingDevice'

// 向导提供 accessId，选择器独占多选草稿；change 始终回传完整行数组，最终提交由向导确认。
defineOptions({ name: 'DeviceImportPlugin' })

type Emit = {
  (e: 'change', data: InklingDeviceOption[]): void
}

defineProps<{ accessId?: string; locked?: boolean }>()

const emit = defineEmits<Emit>()

const change = (options: InklingDeviceOption | InklingDeviceOption[]) => {
  emit('change', Array.isArray(options) ? options : [options])
}

</script>
