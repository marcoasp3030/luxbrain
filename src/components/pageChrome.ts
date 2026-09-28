export function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'U'
  const first = parts[0] ?? ''
  if (parts.length === 1) return first.slice(0, 2).toUpperCase()
  const last = parts[parts.length - 1] ?? first
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase()
}

export function getInitialSidebarOpen(): boolean {
  return typeof window === 'undefined' || window.innerWidth > 980
}

export function useResponsiveSidebar() {
  const [isOpen, setIsOpen] = useState(getInitialSidebarOpen)

  useEffect(() => {
    function closeOnNavigation() {
      if (window.innerWidth <= 980) setIsOpen(false)
    }
    window.addEventListener('luxbrain:sidebar-close', closeOnNavigation)
    return () => window.removeEventListener('luxbrain:sidebar-close', closeOnNavigation)
  }, [])

  useEffect(() => {
    if (window.innerWidth > 980 || !isOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [isOpen])

  return [isOpen, setIsOpen] as const
}
import { useEffect, useState } from 'react'
