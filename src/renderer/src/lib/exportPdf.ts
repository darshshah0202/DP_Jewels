import { toast } from 'sonner'
import { unwrap, ApiCallError } from './api'
import type { ApiResult } from '@shared/types'

export async function handlePdfExport(
  promise: Promise<ApiResult<{ savedPath: string | null; outsideDrive: boolean }>>
): Promise<void> {
  try {
    const result = await unwrap(promise)
    if (!result.savedPath) return // user cancelled the save dialog
    if (result.outsideDrive) {
      toast.warning('Saved outside the pen drive — this PDF is now on this computer.')
    } else {
      toast.success('PDF exported')
    }
  } catch (error) {
    toast.error(error instanceof ApiCallError ? error.message : 'Could not export PDF')
  }
}
