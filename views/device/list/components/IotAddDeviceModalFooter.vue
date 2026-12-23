<template>
  <a-space>
	  <a-button v-if="showClose" :disabled="busy" @click="$emit('close')">{{ $t('IotDeviceList.action.cancel') }}</a-button>
	  <a-button v-if="showPrevious" :disabled="busy" @click="$emit('previous')">
		  {{ previousText || $t('IotDeviceList.add.prev') }}
	  </a-button>
	  <j-permission-button type="primary" :has-permission="allowed" :loading="busy" :disabled="submitDisabled" @click="$emit('submit')">
		  {{ submitText }}
	  </j-permission-button>
  </a-space>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps({
  allowed: { type: Boolean, default: true },
  showClose: { type: Boolean, default: true },
  showPrevious: { type: Boolean, default: false },
  previousText: { type: String, default: '' },
  busy: { type: Boolean, default: false },
  submitDisabled: { type: Boolean, default: false },
  submitText: { type: String, required: true },
})

defineEmits<{
  (e: 'close'): void
  (e: 'previous'): void
  (e: 'submit'): void
}>()

const { t: $t } = useI18n()
</script>
