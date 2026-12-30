<template>
  <div class="alarm-processes" :inert="disabled || undefined">
    <ProcessEditor v-for="{ phase, editor } in editors" :key="phase"
      :prefix="t('DeviceAlarm.scope.' + phase)" :editor="editor" />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ProcessEditor, useProcessEditor } from '@jetlinks-web-core/components/ProcessEditor'
import { targetReader, type Reading } from '@jetlinks-web-core/components/ProcessEditor/model'
import { phases, type ScopeActions } from '../scopeProcesses'

const actions = defineModel<ScopeActions>()
const props = defineProps<{ targetType: 'device' | 'space'; reading?: Reading; disabled?: boolean }>()
const { t } = useI18n()
const target = computed(() => ({ type: props.targetType, name: t('DeviceAlarm.column.target'), subjectKey: 'targetId' }))

const hostReliable = ref(true)
const editors = phases.map(phase => {
  const editor = useProcessEditor({
    target, hostReliable, templateId: 'alarm-' + phase,
    reading: phase === 'onTrigger' ? computed(() => props.reading) : undefined,
    current: computed(() => actions.value?.[phase]),
    update(value) {
      const next = { ...actions.value }
      if (value) next[phase] = value
      else delete next[phase]
      actions.value = next.onTrigger || next.onRelieve ? next : undefined
    },
  })
  return { phase, editor }
})

async function prepare() {
  const read = targetReader(target.value)
  for (const { editor } of editors) {
    if (!editor.finishEditing()) return false
    await nextTick()
    if (!await editor.validate(read)) return false
  }
  return true
}
defineExpose({ prepare })
</script>

<style scoped>
.alarm-processes { display: grid; gap: var(--space-3); min-width: 0; }
</style>
