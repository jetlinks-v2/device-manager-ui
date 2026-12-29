/** @jsxImportSource vue */
import DiagnosticHint from './DiagnosticHint'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import i18n from '@jetlinks-web-core/locales'

export function renderUnhealthyNetwork({ startChannel }: { startChannel: () => unknown }) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-4')}
          <PermissionButton
            type="link"
            style={{ padding: 0 }}
            hasPermission="link/Type:action"
            popConfirm={{
              title: i18n.global.t('Status.index.565893-5'),
              onConfirm: startChannel,
            }}
          >
            {i18n.global.t('Status.index.565893-7')}
          </PermissionButton>
        </span>
      </DiagnosticHint>
    </div>
  )
}
export function renderUnavailableNetwork({}: {}) {
  return (
    <div>
      <DiagnosticHint>{i18n.global.t('Status.index.565893-8')}</DiagnosticHint>
      <DiagnosticHint>{i18n.global.t('Status.index.565893-9')}</DiagnosticHint>
    </div>
  )
}
