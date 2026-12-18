<template>
  <div style=''>
    <InklingDevice
      :accessId='accessId'
      :multiple='true'
      @change='change'
    />
  </div>
</template>

<script setup lang='ts'>
import InklingDevice from '../../components/InklingDevice'
import type { InklingDeviceOption } from '../../../../api/inklingDevice'

defineOptions({ name: 'DeviceImportPlugin' })

type Emit = {
  (e: 'change', data: InklingDeviceOption[]): void
}

const props = defineProps({
  accessId: {
    type: String,
    default: undefined
  }
})

const emit = defineEmits<Emit>()

const change = (options: InklingDeviceOption | InklingDeviceOption[]) => {
  emit('change', Array.isArray(options) ? options : [options])
}

</script>

<style scoped lang='less'>
:deep(.device-import-product) {
  margin-bottom: 0;
  padding-right: 0px;
  padding-left: 0px;
  padding-top: 6px;
}
</style>
