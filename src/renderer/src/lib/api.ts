import type { ApiResult } from '@shared/types'

export class ApiCallError extends Error {
  code: string
  field?: string
  constructor(error: { code: string; message: string; field?: string }) {
    super(error.message)
    this.code = error.code
    this.field = error.field
  }
}

export async function unwrap<T>(promise: Promise<ApiResult<T>>): Promise<T> {
  const result = await promise
  if (!result.ok) throw new ApiCallError(result.error)
  return result.data
}
