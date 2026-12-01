// Takeout date text -> epoch ms (UTC). No device-local time APIs; KST is fixed UTC+9.
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const ZONES = { KST: 9, JST: 9, UTC: 0, GMT: 0, PST: -8, PDT: -7, EST: -5, EDT: -4, CET: 1, CEST: 2 };

const KO = /(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(오전|오후)\s*(\d{1,2}):(\d{2}):(\d{2})(?:\s*([A-Za-z][A-Za-z0-9+:\-]*))?/;
const EN = /([A-Za-z]{3,9})\.?\s+(\d{1,2}),\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)(?:\s*([A-Za-z][A-Za-z0-9+:\-]*))?/i;

/** Offset in minutes for a zone token, undefined for unknown, 540 when absent. */
function zoneMinutes(tz) {
  if (!tz) return 540;
  const up = tz.toUpperCase();
  if (up in ZONES) return ZONES[up] * 60;
  const m = /^(?:GMT|UTC)([+\-−])(\d{1,2})(?::?(\d{2}))?$/.exec(up);
  if (m) return (m[1] === '+' ? 1 : -1) * (Number(m[2]) * 60 + Number(m[3] || 0));
  return undefined;
}

export function parseTakeoutDate(s) {
  if (typeof s !== 'string') return null;
  s = s.replace(/[   ]/g, ' ').trim();
  let y, mo, d, h, mi, sec, tz;
  let m = KO.exec(s);
  if (m) {
    y = +m[1]; mo = +m[2] - 1; d = +m[3];
    h = (+m[5]) % 12 + (m[4] === '오후' ? 12 : 0);
    mi = +m[6]; sec = +m[7]; tz = m[8];
  } else if ((m = EN.exec(s))) {
    mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
    if (mo === undefined) return null;
    y = +m[3]; d = +m[2];
    h = (+m[4]) % 12 + (m[7].toUpperCase() === 'PM' ? 12 : 0);
    mi = +m[5]; sec = +m[6]; tz = m[8];
  } else return null;
  const off = zoneMinutes(tz);
  if (off === undefined || mo > 11 || d < 1 || d > 31 || mi > 59 || sec > 59) return null;
  return Date.UTC(y, mo, d, h, mi, sec) - off * 60000;
}
