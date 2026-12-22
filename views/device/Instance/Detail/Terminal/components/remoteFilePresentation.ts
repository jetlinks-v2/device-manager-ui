import dayjs from 'dayjs'
import type { useI18n } from 'vue-i18n'
import type { RemoteSystemFileInfo } from '../../../../../../api/instance'
/** 远程文件路径、类型和权限的无副作用展示转换。 */
export function createRemoteFilePresentation($t: ReturnType<typeof useI18n>['t']) {
  const MAX_TEXT_PREVIEW_SIZE = 1024 * 1024
  const MAX_IMAGE_PREVIEW_SIZE = 5 * 1024 * 1024
  const textCollator = new Intl.Collator('zh-Hans-CN', {
    numeric: true,
    sensitivity: 'base',
  })
  const trimPath = (path: string) => {
    if (!path) return ''
    if (path === '/' || path === '\\') return path
    if (/^[A-Za-z]:[\\/]?$/.test(path)) return path.replace('/', '\\')
    return path.replace(/[\\/]+$/, '')
  }
  const joinPath = (base: string, name: string) => {
    const root = trimPath(base)
    if (!root) return name
    if (root === '/' || root === '\\') return `${root}${name}`
    if (/^[A-Za-z]:\\?$/.test(root)) return `${root}${root.endsWith('\\') ? '' : '\\'}${name}`
    const separator = root.includes('\\') && !root.includes('/') ? '\\' : '/'
    return `${root}${separator}${name}`
  }
  const getParentPath = (path: string) => {
    const current = trimPath(path)
    if (!current || current === '/' || current === '\\') return current
    if (/^[A-Za-z]:\\?$/.test(current)) return current
    const index = Math.max(current.lastIndexOf('/'), current.lastIndexOf('\\'))
    if (index < 0) return current
    const parent = current.slice(0, index)
    if (!parent) {
      return current.includes('\\') ? '\\' : '/'
    }
    if (/^[A-Za-z]:$/.test(parent)) {
      return `${parent}\\`
    }
    return parent
  }
  const getPathSegments = (path: string) => {
    const current = trimPath(path)
    if (!current) return []

    const segments: Array<{ label: string; path: string }> = []
    const windowsDrive = current.match(/^[A-Za-z]:/)
    const separator = current.includes('\\') && !current.includes('/') ? '\\' : '/'
    let cursor = ''
    let rest = current

    if (windowsDrive) {
      cursor = `${windowsDrive[0]}\\`
      rest = current.slice(windowsDrive[0].length).replace(/^[\\/]+/, '')
      segments.push({ label: cursor, path: cursor })
    } else if (current.startsWith('/') || current.startsWith('\\')) {
      cursor = current.startsWith('\\') ? '\\' : '/'
      rest = current.slice(1)
      segments.push({ label: cursor, path: cursor })
    }

    rest
      .split(/[\\/]+/)
      .filter(Boolean)
      .forEach((part) => {
        if (!cursor) {
          cursor = part
        } else if (cursor === '/' || cursor === '\\') {
          cursor = `${cursor}${part}`
        } else if (/^[A-Za-z]:\\?$/.test(cursor)) {
          cursor = `${cursor}${cursor.endsWith('\\') ? '' : '\\'}${part}`
        } else {
          cursor = `${cursor}${separator}${part}`
        }
        segments.push({ label: part, path: cursor })
      })

    return segments
  }
  const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const ensureSuccess = (resp: any) => {
    if (resp?.success === false) {
      throw new Error(resp?.message || resp?.result || '')
    }
    if (resp?.status && resp.status !== 200) {
      throw new Error(resp?.message || `${resp.status}`)
    }
    return resp?.result
  }
  const formatBytes = (value?: number | string) => {
    const num = Number(value)
    if (!Number.isFinite(num) || num < 0) return '-'
    if (num < 1024) return `${Math.round(num)} B`
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(2)} KB`
    if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`
    return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }
  const formatTime = (value?: number) => {
    if (!value) return '-'
    return dayjs(value).format('YYYY-MM-DD HH:mm:ss')
  }
  const getMediaTypeValue = (record: RemoteSystemFileInfo) => {
    if (typeof record.mediaType === 'string') {
      return record.mediaType
    }
    if (record.mediaType && typeof record.mediaType !== 'string' && record.mediaType.type && record.mediaType.subtype) {
      return `${record.mediaType.type}/${record.mediaType.subtype}`
    }
    return ''
  }
  const getFileExtension = (record: RemoteSystemFileInfo) => record.name.split('.').pop()?.toLowerCase() || ''
  const getFileKind = (record: RemoteSystemFileInfo) => {
    if (record.directory) {
      return $t('Terminal.index.remote-115')
    }
    return getMediaTypeValue(record) || ($t('Terminal.index.remote-116') as string)
  }
  const isImagePreviewable = (record: RemoteSystemFileInfo) => getMediaTypeValue(record).startsWith('image/')
  const isTextPreviewable = (record: RemoteSystemFileInfo) => {
    const mediaType = getMediaTypeValue(record)
    if (
      mediaType.startsWith('text/') ||
      mediaType.includes('json') ||
      mediaType.includes('xml') ||
      mediaType.includes('yaml') ||
      mediaType.includes('javascript')
    ) {
      return true
    }

    return [
      'txt',
      'log',
      'md',
      'json',
      'xml',
      'yml',
      'yaml',
      'html',
      'htm',
      'css',
      'js',
      'ts',
      'java',
      'sql',
      'csv',
      'properties',
      'conf',
      'ini',
      'sh',
      'svg',
    ].includes(getFileExtension(record))
  }
  const getPreviewMode = (record: RemoteSystemFileInfo): 'image' | 'text' | '' => {
    if (record.directory) return ''

    const size = Number(record.size) || 0
    if (isImagePreviewable(record) && size <= MAX_IMAGE_PREVIEW_SIZE) {
      return 'image'
    }
    if (isTextPreviewable(record) && size <= MAX_TEXT_PREVIEW_SIZE) {
      return 'text'
    }
    return ''
  }
  const isPreviewable = (record: RemoteSystemFileInfo) => !!getPreviewMode(record)
  const getPermissionSet = (record: RemoteSystemFileInfo) =>
    new Set((Array.isArray(record.permission) ? record.permission : []).map((item) => String(item)))
  const formatPermissionTriplet = (record: RemoteSystemFileInfo) => {
    const permissionSet = getPermissionSet(record)
    if (!permissionSet.size) {
      return record.canWrite ? ($t('Terminal.index.remote-160') as string) : ($t('Terminal.index.remote-137') as string)
    }

    const formatGroup = (prefix: 'OWNER' | 'GROUP' | 'OTHERS') =>
      `${permissionSet.has(`${prefix}_READ`) ? 'r' : '-'}${permissionSet.has(`${prefix}_WRITE`) ? 'w' : '-'}${permissionSet.has(`${prefix}_EXECUTE`) ? 'x' : '-'}`

    return `${formatGroup('OWNER')} ${formatGroup('GROUP')} ${formatGroup('OTHERS')}`
  }
  const getPermissionTooltip = (record: RemoteSystemFileInfo) => {
    const permissions = Array.from(getPermissionSet(record))
    return permissions.length ? permissions.join(', ') : ($t('Terminal.index.remote-161') as string)
  }
  const compareText = (left?: string, right?: string) => textCollator.compare(left || '', right || '')
  const compareNumber = (left?: number, right?: number) => (Number(left) || 0) - (Number(right) || 0)
  const compareDirectory = (left: RemoteSystemFileInfo, right: RemoteSystemFileInfo) =>
    Number(right.directory) - Number(left.directory)
  const compareRecord = (
    left: RemoteSystemFileInfo,
    right: RemoteSystemFileInfo,
    field: 'name' | 'kind' | 'modifyTime' | 'size',
  ) => {
    switch (field) {
      case 'kind':
        return compareText(getFileKind(left), getFileKind(right))
      case 'modifyTime':
        return compareNumber(left.modifyTime, right.modifyTime)
      case 'size':
        return compareNumber(left.size, right.size)
      case 'name':
      default:
        return compareText(left.name, right.name)
    }
  }
  return {
    trimPath,
    joinPath,
    getParentPath,
    getPathSegments,
    escapeRegExp,
    ensureSuccess,
    formatBytes,
    formatTime,
    getFileKind,
    isImagePreviewable,
    isTextPreviewable,
    getPreviewMode,
    isPreviewable,
    formatPermissionTriplet,
    getPermissionTooltip,
    compareDirectory,
    compareRecord,
  }
}
