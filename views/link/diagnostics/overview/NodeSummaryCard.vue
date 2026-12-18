<template>
  <section class="node-runtime-summary" :class="{ 'summary-selected': selected, 'summary-alert': attention }" :aria-label="heading">
    <header>
      <h3 :title="headingTitle">{{ heading }}</h3>
      <slot name="status" />
    </header>
    <div class="summary-main"><strong :title="reading">{{ reading }}</strong><span v-if="unit">{{ unit }}</span></div>
    <div v-if="$slots.default" class="summary-details"><slot /></div>
    <button v-if="selected !== undefined" type="button" class="summary-filter" :aria-pressed="selected"
      :aria-label="[heading, reading, unit].filter(Boolean).join(' ')" @click="emit('select')" />
  </section>
</template>
<script setup lang="ts">
withDefaults(defineProps<{
  heading: string; headingTitle?: string; reading: string; unit?: string; selected?: boolean; attention?: boolean
}>(), { selected: undefined })
const emit = defineEmits<{ select: [] }>()
</script>
<style scoped>
.node-runtime-summary { position:relative; display:flex; flex-direction:column; box-sizing:border-box; height:100%; min-width:0; padding:24px 14px 12px; border:1px solid var(--line); border-radius:var(--radius-sm,4px); background:var(--ant-color-bg-container,transparent); container:node-summary / inline-size; font-variant-numeric:tabular-nums; }
header { display:flex; align-items:center; gap:6px; min-height:18px; }
h3 { flex:1; min-width:0; margin:0; color:var(--ink-2); font-size:12px; font-weight:500; line-height:18px; }
.summary-main { display:flex; flex:1; align-items:baseline; gap:6px; padding-block:4px; min-width:0; }
.summary-main strong { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--ink-1); font-size:32px; font-weight:600; line-height:1.2; letter-spacing:-.5px; }
.summary-main > span { flex:none; color:var(--ink-3); font-size:12px; }
.summary-details { margin-top:auto; }
.summary-details > :deep(.ant-progress) { display:block; margin:0 0 8px; line-height:3px; }
.summary-filter { position:absolute; inset:0; width:100%; border:0; border-radius:inherit; background:transparent; cursor:pointer; }
.summary-filter:hover, .summary-filter:focus-visible { outline:2px solid var(--ant-color-primary,var(--jet-theme-primary)); outline-offset:-2px; }
.summary-selected { border-color:var(--ant-color-primary,var(--jet-theme-primary)); background:var(--ant-color-primary-bg,var(--jet-theme-primary-soft)); }
.summary-alert strong { color:var(--ant-color-error-text,#bf3636); }
@container node-summary (width < 180px) { .summary-main strong { font-size:28px; } }
</style>
