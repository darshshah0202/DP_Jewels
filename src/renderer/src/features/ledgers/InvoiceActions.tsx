import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FilePlus } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { Input } from '../../components/ui/input'
import { Label } from '../../components/ui/label'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { StatusChip } from '../../components/StatusChip'
import { unwrap, ApiCallError } from '../../lib/api'

export type InvoiceTarget = {
  kind: 'LOT' | 'BATCH' | 'APPROVAL' | 'INSPECTION'
  id: number
  docNo: string
  invoiceNo: string | null
  voided: boolean
}

async function saveInvoiceNo({ kind, id }: InvoiceTarget, invoice_no: string): Promise<void> {
  if (kind === 'LOT') await unwrap(window.api.lots.update({ id, invoice_no }))
  else if (kind === 'BATCH') await unwrap(window.api.batches.update({ id, invoice_no }))
  else if (kind === 'APPROVAL') await unwrap(window.api.approvals.update({ id, invoice_no }))
  else await unwrap(window.api.inspections.update({ id, invoice_no }))
}

/** Another active document of the same party with this invoice number, if any. */
async function findDuplicate(target: InvoiceTarget, invoiceNo: string): Promise<string | null> {
  const [supplier, party] = await Promise.all([
    unwrap(window.api.ledgers.supplier({})),
    unwrap(window.api.ledgers.party({}))
  ])
  const docs = [
    ...supplier.invoices.map((i) => ({ docNo: i.batch_no, partyId: i.supplier_id, invoiceNo: i.invoice_no })),
    ...supplier.purchases.map((p) => ({ docNo: p.lot_no, partyId: p.supplier_id, invoiceNo: p.invoice_no })),
    ...party.rows.map((r) => ({ docNo: r.doc_no, partyId: r.party_id, invoiceNo: r.invoice_no }))
  ]
  const partyId = docs.find((d) => d.docNo === target.docNo)?.partyId
  const wanted = invoiceNo.toLowerCase()
  return (
    docs.find((d) => d.partyId === partyId && d.docNo !== target.docNo && d.invoiceNo?.toLowerCase() === wanted)?.docNo ?? null
  )
}

/** Add / edit / remove the invoice number of one ledger document. A reference only: no billing. */
export function InvoiceActions({ target }: { target: InvoiceTarget }): React.JSX.Element {
  const queryClient = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [draft, setDraft] = useState('')

  const mutation = useMutation({
    mutationFn: async (invoiceNo: string) => {
      await saveInvoiceNo(target, invoiceNo)
      // The number is already saved; a failed duplicate check must not look like a failed save.
      return invoiceNo ? findDuplicate(target, invoiceNo).catch(() => null) : null
    },
    onSuccess: (duplicate, invoiceNo) => {
      for (const key of ['ledger', 'lots', 'lot', 'batches', 'batch', 'approvals', 'inspections']) {
        queryClient.invalidateQueries({ queryKey: [key] })
      }
      toast.success(!invoiceNo ? 'Invoice removed' : target.invoiceNo ? 'Invoice updated' : 'Invoice added')
      if (duplicate) toast.warning(`Invoice ${invoiceNo} is already used on ${duplicate} for the same party`)
      setEditOpen(false)
      setRemoveOpen(false)
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not save')
  })

  function openEdit(): void {
    setDraft(target.invoiceNo ?? '')
    setEditOpen(true)
  }

  const canSave = draft.trim().length > 0 && !mutation.isPending
  function save(): void {
    if (canSave) mutation.mutate(draft.trim())
  }

  return (
    <>
      {target.invoiceNo ? (
        <div className="flex items-center gap-2 rounded-[10px] border border-border p-3 text-sm">
          <span className="text-text-muted">Invoice</span>
          <span className="min-w-0 truncate font-medium" title={target.invoiceNo}>
            {target.invoiceNo}
          </span>
          <span className="shrink-0">
            <StatusChip label="In invoice" tone="success" />
          </span>
          <div className="ml-auto flex shrink-0 gap-2">
            <Button variant="secondary" size="sm" disabled={target.voided} onClick={openEdit}>
              Edit
            </Button>
            <Button variant="destructive" size="sm" disabled={target.voided} onClick={() => setRemoveOpen(true)}>
              Remove Invoice
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" className="w-full" disabled={target.voided} onClick={openEdit}>
          <FilePlus size={14} /> Add Invoice
        </Button>
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {target.invoiceNo ? 'Edit' : 'Add'} invoice — {target.docNo}
            </DialogTitle>
            <DialogDescription>For reference in the ledgers only.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="invoice-number">Invoice number *</Label>
            <Input
              id="invoice-number"
              autoFocus
              maxLength={100}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!canSave} onClick={save}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={`Remove invoice ${target.invoiceNo ?? ''} from ${target.docNo}?`}
        destructive
        confirmLabel="Remove Invoice"
        loading={mutation.isPending}
        onConfirm={() => mutation.mutate('')}
      />
    </>
  )
}
