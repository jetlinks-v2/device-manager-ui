import type { SetupContext } from 'vue'
import { useDeviceRelationshipEditor } from '../../../DeviceRelationship/components/useDeviceRelationshipEditor'
export type DeviceInstanceRelationEditorEvents = ['close', 'save']

/** 旧关系抽屉保留命令名，复用设备关系编辑会话与已选用户回显。 */
export function useDeviceInstanceRelationEditor(emit: SetupContext<DeviceInstanceRelationEditorEvents>['emit']) {
  const editor = useDeviceRelationshipEditor(emit)
  return { ...editor, onClose: editor.handleCancel, saveBtn: editor.handleOk }
}
