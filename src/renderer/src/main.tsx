import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { applyTheme, getStoredTheme } from './lib/theme'
import App from './App'
import './styles/globals.css'

// Apply the saved theme before first paint so there is no flash.
applyTheme(getStoredTheme())

// The ledgers read across every module, so any successful save refreshes them.
const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['ledger'] })
  })
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>
)
