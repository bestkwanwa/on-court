interface LocalNotificationOptions {
  body: string
  tag: string
  url?: string
}

export async function showLocalNotification(title: string, options: LocalNotificationOptions): Promise<boolean> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false

  const notificationOptions = {
    body: options.body,
    tag: options.tag,
    icon: '/icons/icon-192.png',
    data: { url: options.url || '/' },
  }

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration()
      if (registration?.active) {
        await registration.showNotification(title, notificationOptions)
        return true
      }
    }
    new Notification(title, notificationOptions)
    return true
  } catch {
    return false
  }
}
