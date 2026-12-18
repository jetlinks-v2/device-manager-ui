import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import type { AgentConversationMessage, LocalAgentConversation } from '@jetlinks-web-core/layout/components/AiChat/agentConversationContracts'
import { diagnosticQuestion, diagnosticReply, type DiagnosticSnapshot } from './deviceDiagnostics'

type Translate = (key: string, params?: Record<string, string>) => string

export function useDeviceDiagnostics(snapshot: DiagnosticSnapshot, t: Translate) {
  const messages = shallowRef<AgentConversationMessage[]>([])
  const waiting = ref(false)
  const subject = shallowRef(snapshot)
  const usedOutputs = ref<string[]>([])
  const quickQuestions = computed(() => (snapshot.relatedOutputs || [])
    .filter(output => !usedOutputs.value.includes(output.id)))
  let timer: ReturnType<typeof setTimeout> | undefined

  function append(type: 'user' | 'assistant', content: string) {
    messages.value = [...messages.value, {
      id: `diagnostic:${messages.value.length}`, type, content, headers: {}, createdAt: Date.now(),
    }]
  }

  function ask(question: string, context: DiagnosticSnapshot, followUp = false) {
    if (!question.trim() || waiting.value) return false
    waiting.value = true
    append('user', question)
    timer = setTimeout(() => {
      const { answer, next, reference } = diagnosticReply(context, question, t, followUp)
      append('assistant', `${answer}\n\n${next}\n\n> **${reference.title} · ${reference.section}**\n> ${reference.excerpt}`)
      waiting.value = false
    }, 1000)
    return true
  }

  function selectOutput(id?: string) {
    const output = quickQuestions.value.find(item => item.id === id)
    const next = id ? output?.snapshot : snapshot
    if (next && ask(diagnosticQuestion(next, t), next)) {
      subject.value = next
      if (id) usedOutputs.value.push(id)
    }
  }

  const conversation = computed<LocalAgentConversation>(() => ({
    messages: messages.value, waiting: waiting.value,
    send: question => ask(question, subject.value, true),
  }))
  onScopeDispose(() => clearTimeout(timer))
  ask(diagnosticQuestion(snapshot, t), snapshot)
  return { conversation, subject, quickQuestions, selectOutput }
}
