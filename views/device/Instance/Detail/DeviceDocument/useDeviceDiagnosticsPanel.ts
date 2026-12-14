import { useLocalAgentChat } from '@jetlinks-web-core/layout/components/AiChat/useLocalAgentChat'
import type { DiagnosticSnapshot } from './deviceDiagnostics'
import DeviceDiagnosticsConversation from './DeviceDiagnosticsConversation.vue'

export function useDeviceDiagnosticsPanel() {
  const { openLocalChat } = useLocalAgentChat()
  return { open: (snapshot: DiagnosticSnapshot) => openLocalChat(DeviceDiagnosticsConversation, { snapshot }) }
}
