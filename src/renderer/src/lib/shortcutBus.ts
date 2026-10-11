import { useEffect } from 'react'

/**
 * Ctrl+N and Ctrl+F are global shortcuts whose actual target (which form to open, which
 * input to focus) is owned by whichever page is currently mounted. Rather than lifting every
 * page's "primary action" and "search ref" into App.tsx, the shortcut handler dispatches a
 * plain DOM CustomEvent that the active page listens for.
 */
export const PRIMARY_ACTION_EVENT = 'app:primary-action'
export const FOCUS_SEARCH_EVENT = 'app:focus-search'

function useBusEvent(name: string, handler: () => void): void {
  useEffect(() => {
    const listener = (): void => handler()
    window.addEventListener(name, listener)
    return () => window.removeEventListener(name, listener)
  }, [name, handler])
}

export function usePrimaryActionShortcut(handler: () => void): void {
  useBusEvent(PRIMARY_ACTION_EVENT, handler)
}

export function useFocusSearchShortcut(handler: () => void): void {
  useBusEvent(FOCUS_SEARCH_EVENT, handler)
}
