import { TriangleAlert } from 'lucide-react'
import { Button } from './ui/button'

export function StorageLostOverlay(): React.JSX.Element {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/90 px-6 text-center text-white">
      <TriangleAlert size={40} className="text-warning" />
      <h2 className="text-xl font-semibold">Pen drive disconnected</h2>
      <p className="max-w-md text-sm text-white/80">
        Your data is not on this computer. Reconnect the drive and start the app again.
      </p>
      <Button variant="destructive" onClick={() => window.close()}>
        Quit
      </Button>
    </div>
  )
}
