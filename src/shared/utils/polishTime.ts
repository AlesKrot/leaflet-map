const timeZone = 'Europe/Warsaw'

/** Current Polish date and time as values for date and time inputs. */
export function polishNow(): { date: string; time: string } {
  const [date, time] = new Date().toLocaleString('sv-SE', { timeZone }).split(' ')
  return { date, time: time.slice(0, 5) }
}

/** Turns a Polish wall-clock date and time into an instant, whatever the browser's time zone. */
export function fromPolishTime(date: string, time: string): Date {
  const utc = new Date(`${date}T${time}:00Z`)
  const shown = new Date(`${utc.toLocaleString('sv-SE', { timeZone }).replace(' ', 'T')}Z`)
  return new Date(utc.getTime() - (shown.getTime() - utc.getTime()))
}

export function formatPolishTime(date: Date): string {
  return date.toLocaleTimeString('pl-PL', { timeZone, hour: '2-digit', minute: '2-digit' })
}
