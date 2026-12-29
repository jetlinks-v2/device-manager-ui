export type DeviceRuleType = 'javascript' | 'modbus'

function editorFor(provider: string): DeviceRuleType | undefined {
  if (provider === 'jsr223') return 'javascript'
  if (provider === 'modbus') return 'modbus'
}

type SupportsResponse = { status?: number; success?: boolean; result?: { id: string }[] }

/** 仅旧服务缺少能力接口时沿用内置选项。空列表表示没有可用的解析器。 */
export async function loadDeviceCodecTypes(request: () => Promise<SupportsResponse>): Promise<DeviceRuleType[]> {
  const response: SupportsResponse = await request().catch(error => {
    const status = error?.response?.status ?? error?.status
    if (status === 404 || status === 405) return { status }
    throw error
  })
  if (response.status === 404 || response.status === 405) return ['javascript', 'modbus']
  if (response.status !== 200 || response.success === false || !Array.isArray(response.result)) {
    throw new Error('Failed to load codec providers')
  }
  return response.result.map(item => editorFor(item?.id)).filter((type): type is DeviceRuleType => !!type)
}

/** 已保存的设备或产品规则必须匹配原提供商，只有新规则才默认选择可用编辑器。 */
export function selectDeviceCodecType(provider: string | undefined, types: DeviceRuleType[]) {
  if (!provider) return types.includes('javascript') ? 'javascript' : types[0]
  const type = editorFor(provider)
  return type && types.includes(type) ? type : undefined
}
