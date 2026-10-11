import { ipcMain } from 'electron'
import { ZodError } from 'zod'
import type { ApiError, ApiResult } from '@shared/types'

export class IpcError extends Error {
  code: ApiError['code']
  field?: string
  constructor(code: ApiError['code'], message: string, field?: string) {
    super(message)
    this.code = code
    this.field = field
  }
}

function toApiError(error: unknown): ApiError {
  if (error instanceof IpcError) {
    return { code: error.code, message: error.message, field: error.field }
  }
  if (error instanceof ZodError) {
    const first = error.issues[0]
    return {
      code: 'VALIDATION',
      message: first?.message ?? 'Invalid input',
      field: first?.path.join('.')
    }
  }
  const message = error instanceof Error ? error.message : 'Something went wrong'
  return { code: 'UNKNOWN', message }
}

export function handle<TPayload, TResult>(
  channel: string,
  fn: (payload: TPayload) => TResult | Promise<TResult>
): void {
  ipcMain.handle(channel, async (_event, payload: TPayload): Promise<ApiResult<TResult>> => {
    try {
      const data = await fn(payload)
      return { ok: true, data }
    } catch (error) {
      return { ok: false, error: toApiError(error) }
    }
  })
}
