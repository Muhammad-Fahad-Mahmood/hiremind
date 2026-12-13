// A minimal iCalendar (RFC 5545) invite, accepted by Google Calendar, Outlook and Apple Calendar.
const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s = '') => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
// Lines longer than 75 octets are folded (continuation lines start with a space).
const fold = (line) => line.match(/.{1,73}/g).join('\r\n ');

export function interviewIcs({ uid, startsAt, duration, summary, description, location, organizer, attendees = [], method = 'REQUEST', sequence = 0, cancelled = false }) {
  const end = new Date(startsAt.getTime() + duration * 60000);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HireMind AI//Interviews//EN', 'CALSCALE:GREGORIAN', `METHOD:${cancelled ? 'CANCEL' : method}`,
    'BEGIN:VEVENT', `UID:${uid}@hiremind`, `SEQUENCE:${sequence}`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(startsAt)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(summary)}`, `DESCRIPTION:${esc(description)}`, ...(location ? [`LOCATION:${esc(location)}`] : []),
    ...(organizer ? [`ORGANIZER;CN=${esc(organizer.name)}:mailto:${organizer.email}`] : []),
    ...attendees.map((a) => `ATTENDEE;CN=${esc(a.name)};ROLE=REQ-PARTICIPANT:mailto:${a.email}`),
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`, 'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:Interview reminder', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
