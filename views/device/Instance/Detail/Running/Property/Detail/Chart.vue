<template>
    <Echarts :option="options" @error="emit('error', $event)" />
</template>
<script setup lang="ts">
import Echarts from '@jetlinks-web-core/components/Echarts'
import type { EchartsProps } from '@jetlinks-web-core/hooks/Echarts/useEcharts'
withDefaults(defineProps<{ options?: EchartsProps['option'] }>(), { options: () => ({}) })
const emit = defineEmits<{ error: [reason: unknown] }>()
</script>
