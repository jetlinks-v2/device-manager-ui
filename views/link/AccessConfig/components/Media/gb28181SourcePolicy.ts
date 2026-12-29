/** 与后端 Boolean.parseBoolean 保持一致；旧网关未配置时采用兼容模式。 */
export function normalizeGb28181StrictSource(value: unknown): boolean {
  return String(value).toLowerCase() === 'true'
}

export function gb28181SourceModeKey(value: unknown): string {
  return normalizeGb28181StrictSource(value) ? 'Media.GB28181.sourceStrict' : 'Media.GB28181.sourceCompatible'
}
