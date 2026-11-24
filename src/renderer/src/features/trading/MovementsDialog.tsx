import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { ArrowLeftRight, FileDown } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { DataTable } from '../../components/DataTable'
import { EmptyState } from '../../components/EmptyState'
import { Button } from '../../components/ui/button'
import { unwrap } from '../../lib/api'
import { handlePdfExport } from '../../lib/exportPdf'
import { formatCarats, formatDate, formatINR } from '@shared/format'
import type { DiamondType, MovementRow } from '@shared/types'

const OWNED_TITLE: Record<DiamondType, string> = {
  NATURAL: 'Natural Lots',
  LAB_GROWN: 'Lab Grown Lots'
}

/**
 * Trading movements (all batches, or one `batchId`), or — when `diamondType` is given —
 * owned-stock movements for that type's lots.
 */
export function MovementsDialog({
  open,
  onOpenChange,
  batchId,
  diamondType
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  batchId?: number
  diamondType?: DiamondType
}): React.JSX.Element {
  const payload = diamondType ? { diamondType } : batchId ? { batchId } : undefined
  const movementsQuery = useQuery({
    queryKey: ['movements', batchId, diamondType],
    queryFn: () => unwrap(window.api.events.movements(payload)),
    enabled: open
  })
  const rows = movementsQuery.data ?? []

  const columns: ColumnDef<MovementRow, unknown>[] = [
    { accessorKey: 'date', header: 'Date', cell: (c) => formatDate(c.row.original.date) },
    {
      accessorKey: 'batchNo',
      header: diamondType ? 'Lot No' : 'Batch No',
      cell: (c) => <span className="font-medium">{c.row.original.batchNo}</span>
    },
    { accessorKey: 'movement', header: 'Movement' },
    { accessorKey: 'from', header: 'From' },
    { accessorKey: 'to', header: 'To' },
    {
      id: 'carats',
      header: 'Carats',
      cell: (c) => <span className="tabular">{c.row.original.carats_mct !== null ? formatCarats(c.row.original.carats_mct) : '—'}</span>
    },
    {
      id: 'rate',
      header: 'Rate',
      cell: (c) => <span className="tabular">{c.row.original.rate_paise !== null ? formatINR(c.row.original.rate_paise) : '—'}</span>
    },
    {
      id: 'amount',
      header: 'Amount',
      cell: (c) => <span className="tabular">{c.row.original.amount_paise !== null ? formatINR(c.row.original.amount_paise) : '—'}</span>
    }
  ]

  const title = diamondType ? `Movements — ${OWNED_TITLE[diamondType]}` : `Movements${batchId ? '' : ' — All Batches'}`
  const description = diamondType
    ? 'Every stock and money movement for lots you own.'
    : 'Every stock and money movement across Trading.'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <DialogHeader>
          <div className="flex items-start justify-between pr-8">
            <div>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </div>
            <Button variant="secondary" size="sm" onClick={() => handlePdfExport(window.api.pdf.movementsReport(payload))}>
              <FileDown size={14} /> Export PDF
            </Button>
          </div>
        </DialogHeader>
        <DataTable
          columns={columns}
          data={rows}
          emptyState={<EmptyState icon={<ArrowLeftRight size={22} />} title="No movements yet" />}
        />
      </DialogContent>
    </Dialog>
  )
}
