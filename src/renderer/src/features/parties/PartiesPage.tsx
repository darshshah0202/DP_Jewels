import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { MoreHorizontal, Plus, Users } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState } from '../../components/EmptyState'
import { DataTable } from '../../components/DataTable'
import { Button } from '../../components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs'
import { StatusChip } from '../../components/StatusChip'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { PartyForm } from './PartyForm'
import { unwrap, ApiCallError } from '../../lib/api'
import type { DiamondType, Party } from '@shared/types'

function usePartiesQuery(diamondType: DiamondType) {
  return useQuery({
    queryKey: ['parties', diamondType, 'all'],
    queryFn: () => unwrap(window.api.parties.list({ diamond_type: diamondType, showInactive: true }))
  })
}

export function PartiesPage(): React.JSX.Element {
  const [diamondType, setDiamondType] = useState<DiamondType>('NATURAL')
  const [formOpen, setFormOpen] = useState(false)
  const [editingParty, setEditingParty] = useState<Party | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Party | null>(null)

  const queryClient = useQueryClient()
  const partiesQuery = usePartiesQuery(diamondType)

  const toggleActiveMutation = useMutation({
    mutationFn: (party: Party) => unwrap(window.api.parties.setActive({ id: party.id, isActive: !party.is_active })),
    onSuccess: (party) => {
      queryClient.invalidateQueries({ queryKey: ['parties'] })
      toast.success(party.is_active ? `${party.name} reactivated` : `${party.name} deactivated`)
    }
  })

  const deleteMutation = useMutation({
    mutationFn: (party: Party) => unwrap(window.api.parties.delete({ id: party.id })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parties'] })
      toast.success('Party deleted')
      setDeleteTarget(null)
    },
    onError: (error) => {
      toast.error(error instanceof ApiCallError ? error.message : 'Could not delete party')
    }
  })

  const columns: ColumnDef<Party, unknown>[] = [
    { accessorKey: 'name', header: 'Name', cell: (c) => <span className="font-medium">{c.row.original.name}</span> },
    {
      accessorKey: 'role',
      header: 'Role',
      cell: (c) => (
        <span className="capitalize text-text-muted">{c.row.original.role.toLowerCase().replace('_', ' ')}</span>
      )
    },
    { accessorKey: 'phone', header: 'Phone', cell: (c) => c.row.original.phone || <span className="text-text-muted">—</span> },
    { accessorKey: 'record_count', header: '# Records', cell: (c) => c.row.original.record_count },
    {
      accessorKey: 'is_active',
      header: 'Active',
      cell: (c) =>
        c.row.original.is_active ? (
          <StatusChip label="Active" tone="success" />
        ) : (
          <StatusChip label="Inactive" tone="muted" />
        )
    },
    {
      id: 'actions',
      header: '',
      cell: (c) => {
        const party = c.row.original
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                onClick={(e) => e.stopPropagation()}
                className="rounded p-1 text-text-muted hover:bg-surface-2 hover:text-text"
              >
                <MoreHorizontal size={16} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent onClick={(e) => e.stopPropagation()}>
              <DropdownMenuItem
                onSelect={() => {
                  setEditingParty(party)
                  setFormOpen(true)
                }}
              >
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => toggleActiveMutation.mutate(party)}>
                {party.is_active ? 'Deactivate' : 'Reactivate'}
              </DropdownMenuItem>
              <DropdownMenuItem destructive disabled={party.record_count > 0} onSelect={() => setDeleteTarget(party)}>
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )
      }
    }
  ]

  const parties = partiesQuery.data ?? []

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="Parties"
        subtitle="Suppliers and buyers, separately for Natural and Lab Grown."
        actions={
          <Button
            onClick={() => {
              setEditingParty(null)
              setFormOpen(true)
            }}
          >
            <Plus size={15} /> Add party
          </Button>
        }
      />

      <Tabs value={diamondType} onValueChange={(v) => setDiamondType(v as DiamondType)}>
        <TabsList>
          <TabsTrigger value="NATURAL">Natural</TabsTrigger>
          <TabsTrigger value="LAB_GROWN">Lab Grown</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="mt-4 flex-1">
        <DataTable
          columns={columns}
          data={parties}
          onRowClick={(party) => {
            setEditingParty(party)
            setFormOpen(true)
          }}
          emptyState={<EmptyState icon={<Users size={22} />} title="No parties yet" description="Add your first supplier or buyer." />}
        />
      </div>

      <PartyForm open={formOpen} onOpenChange={setFormOpen} diamondType={diamondType} party={editingParty} />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.name}?`}
        description="This can't be undone. Parties with existing records can only be deactivated."
        destructive
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
      />
    </div>
  )
}
