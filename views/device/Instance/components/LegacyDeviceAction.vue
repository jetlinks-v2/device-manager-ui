<template>
  <j-permission-button :disabled="action.disabled" :pop-confirm="action.popConfirm" :tooltip="action.tooltip"
    :has-permission="action.key === 'view' ? true : 'device/Instance:' + action.key"
    :type="appearance === 'table' ? 'link' : undefined" :danger="appearance === 'table' && action.key === 'delete'"
    :style="appearance === 'table' ? { padding: '0 5px' } : undefined" @click="emit('execute',$event)">
    <template v-if="appearance === 'table'" #icon><AIcon :type="action.icon" /></template>
    <template #default><template v-if="appearance === 'card'"><AIcon v-if="action.key === 'delete'" type="DeleteOutlined" /><template v-else><AIcon :type="action.icon" /><span>{{ action.text }}</span></template></template></template>
  </j-permission-button>
</template>
<script setup lang="ts">
import type { ActionsType } from '../typings'
defineProps<{ action: ActionsType; appearance: 'table' | 'card' }>()
const emit = defineEmits<{ execute: [event: MouseEvent] }>()
</script>
