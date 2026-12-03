/** "4:02 PM" today, "Yesterday", or "Mon 1 Dec". */
export function notificationTime(createdAt: string, now: Date = new Date()) {
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return ''
  const startOf = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000)
  if (days <= 0) return new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(date).replace(/\s?([ap])m$/i, (_m, letter: string) => ` ${letter.toUpperCase()}M`)
  if (days === 1) return 'Yesterday'
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(date).replace(',', '')
}
