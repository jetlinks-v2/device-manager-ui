import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Modal, type FormInstance, type UploadFile, type UploadProps, type UploadChangeParam } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { queryNoPagingPost, getCodecs } from '../../../../../api/product'
import { useInstanceStore } from '../../../../../store/instance'
import { useProductStore } from '../../../../../store/product'
import { useMetadataStore } from '../../../../../store/metadata'
import { FileStaticPath } from '@jetlinks-web-core/api/comm'
import { getUploadHeaders } from '@jetlinks-web-core/utils'
import { onlyMessage } from '@jetlinks-web/utils'
import { parseImportedMetadata, prepareImportedMetadata } from './importDocument'
import { validateImportedMetadata } from './validateImport'
import { persistImportedMetadata } from './importService'

interface ImportProps { visible: boolean; type: 'device' | 'product' }
interface ImportForm { type: 'copy' | 'import'; metadata: string; metadataType: 'file' | 'script'; import?: string; copy?: string; upload?: string }
interface ProductOption { id: string; name: string; metadata?: string }
interface Codec { id: string; name: string }

/** 导入会话持有表单、请求与文件读取，关闭或切换对象后拒绝旧回执。 */
export function useMetadataImport(props: ImportProps, emit: (event: 'update:visible', value: boolean) => void) {
  const { t } = useI18n()
  const route = useRoute(), instance = useInstanceStore(), product = useProductStore(), metadataStore = useMetadataStore()
  const loading = ref(false), error = ref(''), optionsLoading = ref(false)
  const formModel = reactive<ImportForm>({ type: 'import', metadata: 'jetlinks', metadataType: 'script' })
  const fileList = ref<UploadFile[]>([]), formRef = ref<FormInstance>()
  const codecRows = ref<Codec[]>([]), productRows = ref<ProductOption[]>([])
  const codecs = computed(() => [{ id: 'jetlinks', name: t('Import.index.603910-60') }, ...codecRows.value])
  const productList = computed(() => productRows.value.filter(item => item.metadata).map(item => ({ label: item.name, value: item.id, key: item.id })))
  const id = computed(() => String((props.type === 'device' ? instance.current.id : product.current.id) || route.params.id || ''))
  const scope = computed(() => `${props.type}:${id.value}:${props.visible}`)
  const _visible = computed({ get: () => props.visible, set: value => emit('update:visible', value) })
  let generation = 0, disposed = false, reader: FileReader | undefined, noticeTimer: ReturnType<typeof setTimeout> | undefined
  const current = (version: number) => !disposed && generation === version && props.visible
  const close = () => { generation++; reader?.abort(); emit('update:visible', false) }
  async function loadOptions() {
    const version = generation
    optionsLoading.value = true
    try {
      const [products, formats] = await Promise.all([
        queryNoPagingPost({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ column: 'id$not', value: id.value }] }),
        getCodecs(),
      ])
      if (!current(version)) return
      if (products.status === 200) productRows.value = products.result
      if (formats.status === 200) codecRows.value = formats.result
    } catch (reason) { if (current(version)) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
    finally { if (current(version)) optionsLoading.value = false }
  }
  const beforeUpload: UploadProps['beforeUpload'] = file => {
    if (file.type !== 'application/json') { onlyMessage(t('Import.index.603910-54'), 'error'); return false }
    reader?.abort()
    const version = generation, activeReader = new FileReader()
    reader = activeReader
    activeReader.onload = async () => {
      try {
        const source = String(activeReader.result ?? '')
        const document = formModel.metadata === 'alink' ? JSON.parse(source) : parseImportedMetadata(source)
        if (formModel.metadata === 'jetlinks') await validateImportedMetadata(document, t)
        if (!current(version) || reader !== activeReader) return
        formModel.import = source
        onlyMessage(t('Import.index.603910-52'))
      } catch (reason) { if (current(version)) onlyMessage(reason instanceof Error ? reason.message : t('Import.index.603910-57'), 'error') }
    }
    activeReader.onerror = () => { if (current(version)) error.value = t('Import.index.603910-53') }
    activeReader.readAsText(file)
    // 文件读取生成本地导入草稿，保留原文件上传入口和认证上下文。
  }
  const fileChange = (info: UploadChangeParam) => {
    if (info.file.status === 'done' && info.file.response?.status === 200) formModel.upload = info.file.response.result
  }
  async function handleImport() {
    if (loading.value) return
    loading.value = true
    error.value = ''
    const version = generation, targetId = id.value, target = props.type
    try {
      await formRef.value?.validate()
      if (!current(version)) return
      const source = formModel.type === 'copy' ? productRows.value.find(item => item.id === formModel.copy)?.metadata : formModel.import
      const document = formModel.metadata === 'alink' && formModel.type !== 'copy'
        ? JSON.parse(source || '{}') : parseImportedMetadata(source || '{}')
      if (formModel.metadata === 'jetlinks' && formModel.type !== 'copy') await validateImportedMetadata(document, t)
      if (!current(version)) return
      const result = await persistImportedMetadata(target, targetId, prepareImportedMetadata(document, formModel.type === 'copy'), formModel.type === 'copy' ? 'jetlinks' : formModel.metadata)
      if (!current(version)) return
      if (!result.success) throw new Error(t('ThingModelEditor.saveFailed'))
      if (target === 'device') await instance.refresh(targetId)
      else await product.getDetail(targetId)
      if (!current(version)) return
      onlyMessage(t('Import.index.603910-55'))
      metadataStore.set('importMetadata', true)
      if (result.virtualRule) noticeTimer = setTimeout(() => {
        if (!disposed) Modal.info({ title: t('Import.index.603910-58'), okText: t('Import.index.603910-59') })
      }, 300)
      emit('update:visible', false)
    } catch (reason) {
      if (!current(version)) return
      if (reason && typeof reason === 'object' && 'errorFields' in reason) return
      error.value = reason instanceof Error ? reason.message : t('Import.index.603910-57')
    } finally { if (generation === version) loading.value = false }
  }
  watch(scope, () => { generation++; error.value = ''; loading.value = false; if (props.visible) void loadOptions() }, { immediate: true })
  onScopeDispose(() => { disposed = true; generation++; reader?.abort(); if (noticeTimer) clearTimeout(noticeTimer) })
  return { $t: t, _visible, close, loading, error, optionsLoading, formModel, fileList, formRef, codecs,
    productList, beforeUpload, fileChange, handleImport, FileStaticPath, getUploadHeaders, loadOptions }
}
