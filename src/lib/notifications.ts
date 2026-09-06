export type NotificationTone = 'info' | 'success' | 'error'

export type AppNotificationDetail = {
  message: string
  tone: NotificationTone
}

export function notify(message: string, tone: NotificationTone = 'info'): void {
  window.dispatchEvent(
    new CustomEvent<AppNotificationDetail>('luxbrain:notify', {
      detail: { message, tone },
    }),
  )
}
