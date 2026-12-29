import { onMounted, onScopeDispose, reactive, ref, type SetupContext } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { addDevice, editDevice, getProductListNoPage, saveDeviceMapping } from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
export type DeviceChildEditorProps = { childData?: { id?: string; name?: string; productId?: string } }
export type DeviceChildEditorEvents = { closeChildSave: [saved?: boolean] }

/** 子设备编辑使用独立草稿，新增后绑定失败可复用已创建 ID 重试，避免重复创建。 */
export function useDeviceChildEditor(props: Readonly<DeviceChildEditorProps>, emit: SetupContext<DeviceChildEditorEvents>['emit']) {
  const store = useInstanceStore(), formRef = ref<FormInstance>(), saving = ref(false), failed = ref(false)
  const productList = ref<{ id: string; name: string }[]>([])
  const form = reactive({ name: props.childData?.name || '', productId: props.childData?.productId || '' }), createdId = ref('')
  let disposed = false, version = 0
  function comeBack() { version++; emit('closeChildSave') }
  async function loadProducts() {
    try {
      const response = await getProductListNoPage({ terms: [{ column: 'accessProvider', value: 'edge-child-device' }] })
      if (!disposed && response.success) productList.value = response.result || []
    } catch { if (!disposed) failed.value = true }
  }
  async function save() {
    if (saving.value) return
    const parentId = store.current.id, current = version, editingId = props.childData?.id
    if (!parentId) return
    saving.value = true; failed.value = false
    try {
      try { await formRef.value?.validateFields() } catch { return }
      if (disposed || current !== version || parentId !== store.current.id) return
      const payload = { ...form, parentId, productName: productList.value.find(product => product.id === form.productId)?.name }
      if (editingId) {
        if (!(await editDevice({ ...payload, id: editingId })).success) throw new Error('child-update')
      } else {
        if (!createdId.value) {
          const created = await addDevice(payload)
          if (disposed || current !== version || parentId !== store.current.id) return
          if (!created.success || !created.result?.id) throw new Error('child-create')
          createdId.value = created.result.id
        }
        if (!(await saveDeviceMapping(parentId, { info: [{ deviceId: createdId.value, deviceName: form.name }] })).success) throw new Error('child-mapping')
      }
      if (!disposed && current === version && parentId === store.current.id) emit('closeChildSave', true)
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) saving.value = false }
  }
  onMounted(() => { void loadProducts() })
  onScopeDispose(() => { disposed = true; version++ })
  return { formRef, saving, failed, productList, form, createdId, comeBack, save, loadProducts }
}
