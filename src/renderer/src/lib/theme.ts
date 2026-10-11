export type ThemeSetting = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'diamond-inventory:theme'

export function getStoredTheme(): ThemeSetting {
  const value = localStorage.getItem(STORAGE_KEY)
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'
}

export function applyTheme(theme: ThemeSetting): void {
  const root = document.documentElement
  if (theme === 'system') {
    root.removeAttribute('data-theme')
  } else {
    root.setAttribute('data-theme', theme)
  }
  localStorage.setItem(STORAGE_KEY, theme)
}
