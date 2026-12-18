<template>
  <a-button type="default" size="small" class="shell-compact-action" :disabled="disabled">
    <AIcon type="SettingOutlined" />
    {{$t('Base.Base.640395-11')}}
  </a-button>
</template>

<script setup lang="ts">
defineOptions({ name: 'ModelButton' })
defineProps<{ disabled?: boolean }>()
</script>
