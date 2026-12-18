import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import { getOrgList, getBindOrgAuthList } from '@device-manager-ui/api/instance'
import { useI18n } from 'vue-i18n'
import { useMenuStore } from '@jetlinks-web-core/store'
import { organizationNodes, useDeviceOrganizationDirectory, type DeviceOrganization, type DeviceOrganizationAuthorization } from './organizationDirectory'

/** 关系、组织与授权各有单一数据源，切换设备后拒绝旧设备的绑定查询。 */
export function useDeviceRelationships() {
  const { t: $t } = useI18n(), instanceStore = useInstanceStore(), menuStore = useMenuStore()
  const directory = useDeviceOrganizationDirectory()
  const showRelationshipModal = ref(false), showOrganizationModal = ref(false), showGroupModal = ref(false)
  const loading = reactive({ relations: false, organizations: false, groups: false })
  const bindOrgList = ref<DeviceOrganization[]>([]), bindOrgAuthList = ref<DeviceOrganizationAuthorization[]>([])
  const failed = ref(false)
  let version = 0, disposed = false
  const permissionMap = computed<Record<string, string>>(() => ({ read: $t('DeviceRelationship.index.710824-8'), save: $t('DeviceRelationship.index.710824-9'), delete: $t('DeviceRelationship.index.710824-10'), share: $t('DeviceRelationship.index.710824-11') }))
  const isRelation = computed(() => menuStore.hasMenu('system/Relationship'))
  const bindOrgListWithAuth = computed(() => bindOrgList.value.map(item => ({ ...item, actions: bindOrgAuthList.value.find(auth => auth.targetId === item.id)?.grantedPermissions || [] })))
  const organizationTreeData = directory.nodes, loadingOrganization = directory.loading
  const relationshipData = computed(() => instanceStore.current?.relations || [])
  const relationCount = computed(() => relationshipData.value.reduce((count, item) => count + (item.related ? 1 : 0), 0))
  function relatedNames(value: unknown) {
    return Array.isArray(value) ? value.map(item => item?.name || '').join('、') : ''
  }
  function organizationPermissions(item: { id?: unknown; key?: unknown }) {
    const id = String(item.id ?? item.key ?? '')
    return bindOrgAuthList.value.find(auth => auth.targetId === id)?.grantedPermissions || []
  }
  function permissionLabel(value: unknown) { return permissionMap.value[String(value)] || '' }
  async function loadBindings() {
    const id = instanceStore.current?.id, current = ++version
    bindOrgList.value = []; bindOrgAuthList.value = []; failed.value = false
    if (!id) return
    loading.organizations = true
    try {
      const [organizations, authorizations] = await Promise.all([
        getOrgList({ terms: [{ column: 'id', termType: 'assets-dim', value: { assetType: 'device', assetIds: [id], dimensionType: 'org' } }] }),
        getBindOrgAuthList('device', id, 'org'),
      ])
      if (disposed || current !== version) return
      if (organizations.status !== 200 || authorizations.status !== 200) throw new Error('organization-bindings')
      bindOrgList.value = organizationNodes(organizations.result)
      bindOrgAuthList.value = authorizations.result || []
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.organizations = false }
  }
  const handleEditRelationship = () => { showRelationshipModal.value = true }
  const handleEditOrganization = () => { showOrganizationModal.value = true }
  const handleEditGroup = () => { showGroupModal.value = true }
  const handleOrganizationViewChange = (_view: 'tree' | 'flat') => {}
  const handleGroupViewChange = (_view: 'tree' | 'flat') => {}
  async function handleSaveRelationship() { showRelationshipModal.value = false; await instanceStore.refresh(instanceStore.current.id) }
  async function handleSaveOrganization() { showOrganizationModal.value = false; await Promise.all([directory.reload(), loadBindings()]) }
  const handleSaveGroup = () => { showGroupModal.value = false }
  watch(() => instanceStore.current?.id, () => { void loadBindings() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++ })
  return { $t, showRelationshipModal, showOrganizationModal, showGroupModal, loading, permissionMap, isRelation, loadingOrganization,
    bindOrgAuthList, bindOrgList, bindOrgListWithAuth, organizationTreeData, relationshipData, relationCount,
    relatedNames, organizationPermissions, permissionLabel, failed, directoryFailed: directory.failed, reloadOrganizations: handleSaveOrganization,
    handleOrganizationViewChange, handleGroupViewChange, handleEditRelationship, handleEditOrganization, handleEditGroup,
    handleSaveRelationship, handleSaveOrganization, handleSaveGroup }
}
