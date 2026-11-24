import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs'
import { Input } from '../../components/ui/input'
import { Button } from '../../components/ui/button'
import { StatusChip } from '../../components/StatusChip'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { unwrap, ApiCallError } from '../../lib/api'
import type { MasterCategory, MasterOption } from '@shared/types'

const CATEGORIES: { value: MasterCategory; label: string }[] = [
  { value: 'SHAPE', label: 'Shape' },
  { value: 'SIZE', label: 'Size' },
  { value: 'COLOUR', label: 'Colour' },
  { value: 'CLARITY', label: 'Clarity' },
  { value: 'STONE_TYPE', label: 'Stone Type' },
  { value: 'REMARK', label: 'Remarks' }
]

export function MasterListsSettings(): React.JSX.Element {
  const [category, setCategory] = useState<MasterCategory>('SHAPE')
  const [newValue, setNewValue] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [alsoUpdateRecords, setAlsoUpdateRecords] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<MasterOption | null>(null)

  const queryClient = useQueryClient()
  const optionsQuery = useQuery({
    queryKey: ['masters', category],
    queryFn: () => unwrap(window.api.masters.list({ category }))
  })
  const options = optionsQuery.data ?? []

  function invalidate(): void {
    queryClient.invalidateQueries({ queryKey: ['masters', category] })
  }

  const createMutation = useMutation({
    mutationFn: () => unwrap(window.api.masters.create({ category, value: newValue.trim() })),
    onSuccess: () => {
      setNewValue('')
      invalidate()
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not add value')
  })

  const renameMutation = useMutation({
    mutationFn: () =>
      unwrap(window.api.masters.rename({ id: editingId!, value: editingValue.trim(), alsoUpdateRecords })),
    onSuccess: () => {
      setEditingId(null)
      setAlsoUpdateRecords(false)
      invalidate()
      toast.success('Renamed')
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not rename')
  })

  const setActiveMutation = useMutation({
    mutationFn: (option: MasterOption) => unwrap(window.api.masters.setActive({ id: option.id, isActive: !option.is_active })),
    onSuccess: invalidate
  })

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: number[]) => unwrap(window.api.masters.reorder({ category, orderedIds })),
    onSuccess: invalidate
  })

  const deleteMutation = useMutation({
    mutationFn: (option: MasterOption) => unwrap(window.api.masters.delete({ id: option.id })),
    onSuccess: () => {
      invalidate()
      setDeleteTarget(null)
      toast.success('Deleted')
    },
    onError: (error) => toast.error(error instanceof ApiCallError ? error.message : 'Could not delete')
  })

  function move(index: number, direction: -1 | 1): void {
    const target = index + direction
    if (target < 0 || target >= options.length) return
    const reordered = [...options]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    reorderMutation.mutate(reordered.map((o) => o.id))
  }

  return (
    <div className="max-w-2xl space-y-5">
      <h3 className="text-base font-semibold">Master Lists</h3>
      <Tabs value={category} onValueChange={(v) => setCategory(v as MasterCategory)}>
        <TabsList>
          {CATEGORIES.map((c) => (
            <TabsTrigger key={c.value} value={c.value}>
              {c.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex gap-2">
        <Input
          placeholder={`Add a new ${category === 'REMARK' ? 'remark' : CATEGORIES.find((c) => c.value === category)?.label.toLowerCase()}…`}
          value={newValue}
          onChange={(e) => setNewValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && newValue.trim()) createMutation.mutate()
          }}
        />
        <Button disabled={!newValue.trim() || createMutation.isPending} onClick={() => createMutation.mutate()}>
          <Plus size={15} /> Add
        </Button>
      </div>

      <div className="divide-y divide-border rounded-xl border border-border">
        {options.length === 0 && <p className="p-4 text-sm text-text-muted">No values yet.</p>}
        {options.map((option, index) => (
          <div key={option.id} className="flex items-center gap-2 px-3 py-2">
            <div className="flex flex-col">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => move(index, -1)}
                className="text-text-muted hover:text-text disabled:opacity-30"
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                disabled={index === options.length - 1}
                onClick={() => move(index, 1)}
                className="text-text-muted hover:text-text disabled:opacity-30"
              >
                <ArrowDown size={13} />
              </button>
            </div>

            {editingId === option.id ? (
              <div className="flex flex-1 items-center gap-2">
                <Input value={editingValue} onChange={(e) => setEditingValue(e.target.value)} autoFocus className="h-8" />
                <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-text-muted">
                  <input
                    type="checkbox"
                    checked={alsoUpdateRecords}
                    onChange={(e) => setAlsoUpdateRecords(e.target.checked)}
                  />
                  Also update existing records
                </label>
                <button
                  type="button"
                  onClick={() => renameMutation.mutate()}
                  className="rounded p-1 text-success hover:bg-surface-2"
                >
                  <Check size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="rounded p-1 text-text-muted hover:bg-surface-2"
                >
                  <X size={15} />
                </button>
              </div>
            ) : (
              <>
                <span className={'flex-1 text-sm ' + (option.is_active ? '' : 'text-text-muted line-through')}>
                  {option.value}
                </span>
                {!option.is_active && <StatusChip label="Hidden" tone="muted" />}
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(option.id)
                    setEditingValue(option.value)
                  }}
                  className="rounded p-1 text-text-muted hover:bg-surface-2 hover:text-text"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMutation.mutate(option)}
                  className="whitespace-nowrap rounded px-1.5 py-0.5 text-xs text-text-muted hover:bg-surface-2 hover:text-text"
                >
                  {option.is_active ? 'Hide' : 'Unhide'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(option)}
                  className="rounded p-1 text-text-muted hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.value}"?`}
        description={
          category === 'REMARK'
            ? 'It will no longer appear in the Remarks dropdown. Items that already use this remark keep it unchanged.'
            : "This can't be undone. Values used by existing records can't be deleted — hide them instead."
        }
        destructive
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
      />
    </div>
  )
}
