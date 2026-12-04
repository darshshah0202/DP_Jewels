import { useQuery } from '@tanstack/react-query'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog'
import { unwrap } from '../lib/api'

export function HelpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }): React.JSX.Element {
  const infoQuery = useQuery({ queryKey: ['app-info'], queryFn: () => unwrap(window.api.app.info()), enabled: open })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>Help</DialogTitle>
          <DialogDescription>How the two workflows and the formulas work.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-6 text-sm">
          <div>
            <h4 className="mb-2 font-semibold">Buying stock (Natural / Lab Grown)</h4>
            <ol className="list-inside list-decimal space-y-1.5 text-text-muted">
              <li><strong className="text-text">Add Stock</strong> — supplier, shape, size, colour, clarity, carats and rate.</li>
              <li><strong className="text-text">Send Approval</strong> — pick the lot, the buyer and carats sent.</li>
              <li><strong className="text-text">Record Result</strong> — approved carats become sold; returned carats go back to Available.</li>
              <li><strong className="text-text">Buyer Payment</strong> — records the full outstanding amount.</li>
            </ol>
          </div>
          <div>
            <h4 className="mb-2 font-semibold">Trading (consignment)</h4>
            <ol className="list-inside list-decimal space-y-1.5 text-text-muted">
              <li><strong className="text-text">Receive Stock</strong> — choose the diamond type, supplier and supplier rate.</li>
              <li><strong className="text-text">Send Inspection</strong> — batch, buyer and carats sent.</li>
              <li><strong className="text-text">Record Result</strong> — approved carats are sold; rejected carats are set aside.</li>
              <li><strong className="text-text">Return / Keep</strong> — for carats a buyer rejected or still in hand: Return to Supplier, or Keep (they move into Natural / Lab Grown stock and the supplier is paid for them).</li>
              <li><strong className="text-text">Supplier Payment</strong> — once nothing is left in hand or pending: sold carats × supplier rate.</li>
            </ol>
          </div>
        </div>

        <div className="mt-5">
          <h4 className="mb-2 font-semibold text-sm">Formulas</h4>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-border">
              {[
                ['Purchase amount', 'carats × rate per carat'],
                ['Available (owned)', 'bought − sent on approval + returned'],
                ['In hand (trading)', 'received − sent for inspection − kept/returned straight from hand'],
                ['Trading balance', 'received = in hand + in inspection + rejected pending + sold + kept + returned'],
                ['Kept (trading)', 'carats not returned to the supplier — added to Natural / Lab Grown stock as a lot'],
                ['Supplier payable', '(sold + kept carats) × supplier rate'],
                ['Buyer receivable', 'Σ (approved carats × final rate)'],
                ['Profit (trading)', 'buyer receivable − sold carats × supplier rate'],
                ['Profit (owned)', 'Σ (approved × final rate) − sold carats × purchase rate']
              ].map(([label, formula]) => (
                <tr key={label}>
                  <td className="py-1.5 pr-4 text-text-muted">{label}</td>
                  <td className="py-1.5 font-mono">{formula}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
          <strong>Before removing the pen drive:</strong> always close this app first, then use Windows "Safely Remove Hardware".
        </div>

        <p className="mt-3 text-xs text-text-muted">
          Your data lives at <span className="font-mono">{infoQuery.data?.dataDir ?? '…'}\data</span> — nothing is written to this
          computer's AppData, Documents or registry.
        </p>
      </DialogContent>
    </Dialog>
  )
}
