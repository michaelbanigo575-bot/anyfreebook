'use client';

/** "Remind me": adds the class to the phone's calendar (an .ics file), with an alert 15 minutes before. */
export function RemindMe({ title, start, minutes, url }: { title: string; start: string; minutes: number; url: string }) {
  const add = () => {
    const t = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const from = new Date(start);
    const to = new Date(from.getTime() + minutes * 60_000);
    const clean = (x: string) => x.replace(/[\\,;]/g, m => `\\${m}`).replace(/\n/g, ' ');
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ANYFREEBOOK//Class//EN', 'BEGIN:VEVENT',
      `UID:${t(from)}-${Math.random().toString(36).slice(2)}@anyfreebook.com`, `DTSTAMP:${t(new Date())}`,
      `DTSTART:${t(from)}`, `DTEND:${t(to)}`, `SUMMARY:${clean(title)} (live class)`, `URL:${url}`, `DESCRIPTION:Join on ANYFREEBOOK: ${url}`,
      'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Class starts in 15 minutes', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = 'anyfreebook-class.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <button type="button" onClick={add} className="min-h-[36px] shrink-0 rounded-full accent-gradient px-4 text-xs font-bold">🔔 Remind me</button>
  );
}
