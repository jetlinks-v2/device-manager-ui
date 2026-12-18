import type { ModbusDecodeView } from '../useModbusMapping'

type DecodePresentationModel = Pick<ModbusDecodeView, 'decodePayload' | 'decoding' | 'decodeInputNormalized' | 'decodeFrameAnalysis' | 'decodeResult' | 'decodeVisualPayload'>
type ResultState = 'idle' | 'invalid' | 'incomplete' | 'loading' | 'error' | 'values' | 'empty' | 'pending'

export function getDecodePresentation(model: DecodePresentationModel): { state: ResultState; count: number } {
  if (!model.decodePayload.trim()) return { state: 'idle', count: 0 }
  if (model.decodeInputNormalized.parseError) return { state: 'invalid', count: 0 }
  const frame = model.decodeFrameAnalysis
  if (!frame) return { state: 'incomplete', count: 0 }
  if (frame.isException || frame.crcOk === false) return { state: 'error', count: 0 }
  if (model.decoding) return { state: 'loading', count: 0 }
  if (model.decodeResult?.success === false) return { state: 'error', count: 0 }
  const payload = model.decodeVisualPayload
  const count = payload?.kind === 'grid' ? payload.segments.length : payload?.kind === 'fallback' ? Object.keys(payload.props).length : 0
  if (model.decodeResult?.success && count) return { state: 'values', count }
  return { state: model.decodeResult?.success ? 'empty' : 'pending', count: 0 }
}
