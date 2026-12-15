// The opening hours and the map link sections (step 21, T044): how the site shows them. Plain
// functions shared by the site view (`site-view.ts`) and the Step 6 editor.
import type { HoursDay, HoursRange } from './plan.js';

/** The days of `HoursContent.days`, Monday first, in French. */
export const WEEK_DAYS = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
] as const;

/** Their short form, for the footer's grouped lines (« Lun – Sam »). */
export const WEEK_DAYS_SHORT = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

/** The site's time zone: the businesses are French. */
export const SITE_TIME_ZONE = 'Europe/Paris';

/** `09:00` → `9 h`, `12:30` → `12 h 30` (the French way of writing a time on a shop door). */
export function frenchTime(time: string): string {
  const [hours = '0', minutes = '00'] = time.split(':');
  const h = String(Number(hours));
  return minutes === '00' ? `${h} h` : `${h} h ${minutes}`;
}

/** `9 h – 12 h 30`. */
export function frenchRange(range: HoursRange): string {
  return `${frenchTime(range.open)} – ${frenchTime(range.close)}`;
}

/** A day is closed when it says so, or when it has no range. */
export function isClosedDay(day: HoursDay): boolean {
  return day.closed || day.ranges.length === 0;
}

/** The day's hours as text: `9 h – 12 h 30, 14 h – 19 h`, or `Fermé`. */
export function dayHoursText(day: HoursDay): string {
  return isClosedDay(day) ? 'Fermé' : day.ranges.map(frenchRange).join(', ');
}

/** The `datetime` value of a range for `<time>`: `09:00`. */
export function machineRange(range: HoursRange): { open: string; close: string } {
  return { open: range.open, close: range.close };
}

/**
 * Today's index in `WEEK_DAYS` (Monday 0) in the site's time zone, for highlighting today's line.
 */
export function todayIndex(now: Date = new Date()): number {
  const name = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: SITE_TIME_ZONE })
    .format(now)
    .slice(0, 3);
  const index = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(name);
  return index === -1 ? 0 : index;
}

/**
 * The week grouped for the footer: consecutive days with the same hours on one line,
 * e.g. `[{ days: 'Lun – Sam', hours: '9 h – 12 h 30, 14 h – 19 h' }, { days: 'Dim', hours: 'Fermé' }]`.
 */
export function groupedWeek(days: readonly HoursDay[]): { days: string; hours: string }[] {
  const lines: { from: number; to: number; hours: string }[] = [];
  days.forEach((day, index) => {
    const hours = dayHoursText(day);
    const last = lines[lines.length - 1];
    if (last && last.hours === hours && last.to === index - 1) last.to = index;
    else lines.push({ from: index, to: index, hours });
  });
  return lines.map((line) => ({
    days:
      line.from === line.to
        ? WEEK_DAYS_SHORT[line.from]
        : `${WEEK_DAYS_SHORT[line.from]} – ${WEEK_DAYS_SHORT[line.to]}`,
    hours: line.hours,
  }));
}

/** True when the week has at least one open day: otherwise the site shows no hours. */
export function hasOpenDay(days: readonly HoursDay[]): boolean {
  return days.some((day) => !isClosedDay(day));
}

/**
 * The map links of an address (decision `map-link`): OpenStreetMap and Google Maps, opened in a new
 * tab. No embedded map, so no third-party request from the site itself.
 */
export function mapLinks(address: string): { osm: string; google: string } {
  const query = encodeURIComponent(address.trim());
  return {
    osm: `https://www.openstreetmap.org/search?query=${query}`,
    google: `https://www.google.com/maps/search/?api=1&query=${query}`,
  };
}
