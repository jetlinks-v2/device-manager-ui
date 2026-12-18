/** @jsxImportSource vue */
import DiagnosticHint from './DiagnosticHint'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import i18n from '@jetlinks-web-core/locales'

export function renderInactiveDevice({ activateDevice }: { activateDevice: () => unknown }) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-36')}
          <PermissionButton
            hasPermission="device/Instance:action"
            type="link"
            style={{ padding: 0 }}
            popConfirm={{
              title: i18n.global.t('Status.index.565893-5'),
              onConfirm: activateDevice,
            }}
          >
            {i18n.global.t('Status.index.565893-7')}
          </PermissionButton>
          {i18n.global.t('Status.index.565893-38')}
        </span>
      </DiagnosticHint>
    </div>
  )
}
