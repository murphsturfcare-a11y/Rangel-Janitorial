type Receipt = {
  id?: string
  locationId?: string
  calendarId?: string
  contactId?: string
  status?: string
  appointmentStatus?: string
  startTime?: string
  endTime?: string
}
type Read = (path: string, version: string) => Promise<{event?: Receipt, events?: Receipt[]}>

// Only read the saved appointment. Never infer a cancellation from absence,
// e.g. if HighLevel omits past events or limits calendar read access.
export async function readAppointment(read: Read, path: string, location: string, calendar: string) {
  const match = /^\/calendars\/events\/appointments\/([a-zA-Z0-9_-]{5,90})(?:\?contactId=([a-zA-Z0-9_-]{5,90}))?$/.exec(path)
  if (!match) return
  const [, id, contact] = match
  const route = '/calendars/events/appointments/' + id
  let {event} = await read(route, 'v4')
  if (!event) ({event} = await read(route, '2021-07-28'))
  if (!event && contact) {
    // The contact route can omit locationId/contactId. Its contact is bound
    // by the URL and its calendar must belong to our verified location.
    const {events} = await read('/contacts/' + contact + '/appointments', 'v3')
    const rows = events?.filter(row => row.id === id)
    if (rows?.length !== 1) return
    const row = rows[0]
    event = {...row, contactId: row.contactId ?? contact, locationId: row.locationId ?? location}
  }
  if (!event || event.id !== id || event.calendarId !== calendar || event.locationId !== location ||
      !event.contactId || (contact && event.contactId !== contact)) return
  const status = (event.appointmentStatus || event.status || '').trim().toLowerCase()
  const cancelled = status === 'cancelled' || status === 'canceled'
  if (!cancelled && (!status || !event.startTime || !event.endTime ||
      !Number.isFinite(Date.parse(event.startTime)) || !Number.isFinite(Date.parse(event.endTime)))) return
  return {...event, appointmentStatus: cancelled ? 'cancelled' : status}
}
