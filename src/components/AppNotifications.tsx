import { useEffect, useState } from 'react'
import type { AppNotificationDetail } from '../lib/notifications'
import './AppNotifications.css'

type VisibleNotification = AppNotificationDetail & { id: number }

export default function AppNotifications() {
  const [items, setItems] = useState<VisibleNotification[]>([])

  useEffect(() => {
    function handleNotification(event: Event) {
      const detail = (event as CustomEvent<AppNotificationDetail>).detail
      const id = Date.now() + Math.random()
      setItems((current) => [...current.slice(-2), { ...detail, id }])
      window.setTimeout(() => {
        setItems((current) => current.filter((item) => item.id !== id))
      }, 4500)
    }

    window.addEventListener('luxbrain:notify', handleNotification)
    return () => window.removeEventListener('luxbrain:notify', handleNotification)
  }, [])

  return (
    <div className="app-notifications" aria-live="polite" aria-atomic="false">
      {items.map((item) => (
        <div className={`app-notification app-notification-${item.tone}`} key={item.id} role={item.tone === 'error' ? 'alert' : 'status'}>
          <span>{item.message}</span>
          <button type="button" onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))} aria-label="Fechar notificação">×</button>
        </div>
      ))}
    </div>
  )
}
