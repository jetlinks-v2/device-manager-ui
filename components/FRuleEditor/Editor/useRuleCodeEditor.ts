import { computed, inject, onActivated, onDeactivated, onMounted, onScopeDispose, reactive, ref, watch } from 'vue'
import * as monaco from 'monaco-editor'
import { queryTypescript, queryProductTs } from '../../../api/instance'
import { useInstanceStore } from '../../../store/instance'
import { useProductStore } from '../../../store/product'
import { ruleSymbols } from './symbols'
export interface RuleEditorSuggestion { label: string; kind: number; insertText: string; insertTextRules?: number }
export interface RuleCodeProps { mode?: 'advance' | 'simple'; id?: string; value?: string; tips?: RuleEditorSuggestion[] }
type EditorEmit = { (event: 'change', value: string): void; (event: 'update:value', value: string): void }

/** 编辑器代码、声明提示与挂载延迟分开持有，切换对象后忽略旧声明请求。 */
export function useRuleCodeEditor(props: RuleCodeProps, emit: EditorEmit) {
  const target = inject<'device' | 'product'>('target', 'product'), instance = useInstanceStore(), product = useProductStore()
  const editor = ref<{ insert(value: string): void }>(), loading = ref(false), error = ref('')
  const typescriptTip = reactive({ typescript: '' })
  const registrationTips = computed(() => ({ name: 'javascript', suggestions: [...(props.tips || []), {
    label: 'for (for loop)', kind: monaco.languages.CompletionItemKind.Snippet,
    insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
    insertText: 'for (let i = 0; i < ${1:len}; i++) {\n\t$0\n}',
  }] }))
  const _value = computed({ get: () => props.value || '', set: value => emit('update:value', value) })
  let generation = 0, active = true, disposed = false, mountTimer: ReturnType<typeof setTimeout> | undefined
  const queryCode = async () => {
    const version = ++generation, id = target === 'device' ? instance.current.id : product.current.id
    if (!id || !active) return
    error.value = ''
    try {
      const response = await (target === 'device' ? queryTypescript(id) : queryProductTs(id))
      if (disposed || !active || version !== generation) return
      if (response.status === 200) typescriptTip.typescript = response.result
    } catch (reason) { if (!disposed && active && version === generation) error.value = reason instanceof Error ? reason.message : 'ThingModelEditor.saveFailed' }
  }
  const editorInit = (_editor: unknown, implementation: typeof monaco) => {
    // 规则输入支持表达式片段，沿用原 Monaco 片段语义，不影响项目 TypeScript 检查。
    implementation.languages.typescript.javascriptDefaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: true })
    implementation.languages.typescript.javascriptDefaults.setCompilerOptions({ noLib: true, allowNonTsExtensions: true })
  }
  watch(() => [props.id, target === 'device' ? instance.current.id : product.current.id], () => { void queryCode() }, { immediate: true })
  onMounted(() => { mountTimer = setTimeout(() => { if (!disposed) loading.value = true }, 100) })
  onDeactivated(() => { active = false; generation++ })
  onActivated(() => { if (!active) { active = true; void queryCode() } })
  onScopeDispose(() => { disposed = true; generation++; if (mountTimer) clearTimeout(mountTimer) })
  return { editor, loading, error, typescriptTip, registrationTips, _value, symbolList: ruleSymbols, editorInit,
    getPopupContainer: (node: HTMLElement) => node,
    addOperatorValue: (value: string) => editor.value?.insert(value), fullscreenClick: () => { if (props.id) emit('change', 'advance') } }
}
