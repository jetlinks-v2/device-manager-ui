<template>
  <a-modal
    open
    width="min(720px, calc(100vw - 48px))"
    destroy-on-close
    :title="$t('Save.GeoJsonModal.692990-0')"
    :maskClosable="false"
    @ok="handleSave"
    @cancel="handleCancel"
  >
    <div>
      {{ $t('Save.GeoJsonModal.692990-1') }}
    </div>
    <monaco-editor
      language="json"
      class="geo-json-editor"
      v-model:modelValue="myValue"
    />
  </a-modal>
</template>

<script setup lang="ts">

import { onlyMessage } from '@jetlinks-web-core/utils'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

defineOptions({ name: 'GeoJsonModal' })

const props = defineProps<{ value?: Record<string, unknown> }>()
const { t } = useI18n()

const emit = defineEmits(['ok', 'cancel'])

const myValue = ref(props.value ? JSON.stringify(props.value) : undefined)

const handleSave = () => {
  try {
    emit('ok', myValue.value ? JSON.parse(myValue.value) : undefined)
  } catch (e) {
    onlyMessage(t('Region.weather.invalidJson'), 'error')
  }
}

const handleCancel = () => {
  emit('cancel')
}

</script>

<style scoped lang="less">
.geo-json-editor {
  height: min(25rem, calc(100dvh - 14rem));
}
</style>
