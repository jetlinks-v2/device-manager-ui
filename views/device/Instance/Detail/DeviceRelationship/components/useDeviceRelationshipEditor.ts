import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { queryUserListNoPaging } from '@jetlinks-web-core/api/system/user'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { saveRelations } from '@device-manager-ui/api/instance'
import { onlyMessage } from '@jetlinks-web/utils'

interface RelationUser { id: string; name: string; label?: string; value?: string; extra?: boolean }
interface DeviceRelation { relation: string; relationName?: string; objectId?: string; related?: RelationUser[] }
export type DeviceRelationshipEditorEvents = { (event: 'close'): void; (event: 'save'): void }

/** 关系编辑在独立草稿中保留已选用户回显，提交锁覆盖表单校验与接口。 */
export function useDeviceRelationshipEditor(emit: DeviceRelationshipEditorEvents) {
  const { t: $t } = useI18n(), instanceStore = useInstanceStore()
  const dataSource = ref<DeviceRelation[]>([]), allData = ref<RelationUser[]>([]), userList = ref<RelationUser[]>([])
  const modelRef = reactive<Record<string, string[]>>({}), loading = ref(false), failed = ref(false), formRef = ref<FormInstance>()
  let version = 0, disposed = false
  const _userList = computed(() => [...userList.value, ...allData.value.filter(item => !userList.value.some(user => user.id === item.id))])
  async function loadUsers() {
    const current = version
    try {
      const response = await queryUserListNoPaging()
      if (disposed || current !== version) return
      if (response.status !== 200) throw new Error('users')
      userList.value = (response.result || []).map((item: RelationUser) => ({ ...item, label: item.name, value: JSON.stringify({ id: item.id, name: item.name }) }))
    } catch { if (!disposed && current === version) failed.value = true }
  }
  function handleCancel() { version++; emit('close') }
  async function handleOk() {
    if (loading.value) return
    const id = instanceStore.current?.id, current = version
    if (!id) return
    loading.value = true; failed.value = false
    try {
      try { await formRef.value?.validate() } catch { return }
      if (disposed || current !== version) return
      const payload = dataSource.value.filter(item => item.relation in modelRef).map(item => ({
        relatedType: 'user', relation: item.relation, description: '', related: modelRef[item.relation].map(value => JSON.parse(value)),
      }))
      if (!payload.length) return
      const response = await saveRelations(id, payload)
      if (disposed || current !== version || instanceStore.current?.id !== id) return
      if (response.status !== 200) throw new Error('relations')
      onlyMessage($t('Product.index.660348-18')); emit('save'); formRef.value?.resetFields()
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  watch(() => instanceStore.current?.relations, source => {
    Object.keys(modelRef).forEach(key => delete modelRef[key])
    allData.value = []
    dataSource.value = source || []
    dataSource.value.forEach(item => {
      modelRef[item.relation] = (item.related || []).map(user => JSON.stringify(user))
      for (const user of item.related || []) if (!allData.value.some(existing => existing.id === user.id)) allData.value.push({ ...user, label: user.name, value: JSON.stringify(user), extra: true })
    })
  }, { immediate: true, deep: true })
  void loadUsers()
  onScopeDispose(() => { disposed = true; version++ })
  return { $t, dataSource, modelRef, _userList, loading, failed, formRef, handleCancel, handleOk, loadUsers }
}
