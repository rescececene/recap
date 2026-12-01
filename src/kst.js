// KST (UTC+9, fixed offset) helpers. Only UTC getters on shifted time; never device-local time.
export const KST_OFFSET = 32400000;
export const DAY_MS = 86400000;

const shifted = (t) => new Date(t + KST_OFFSET);
const pad = (n) => String(n).padStart(2, '0');

/** KST day number (days since 1970-01-01 KST). */
export const dayNum = (t) => Math.floor((t + KST_OFFSET) / DAY_MS);
/** 'YYYY-MM-DD' for a KST day number. */
export const dayStr = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const dateStr = (t) => dayStr(dayNum(t));
export const monthStr = (t) => dateStr(t).slice(0, 7);
export const hourOf = (t) => shifted(t).getUTCHours();
export const weekdayOf = (t) => shifted(t).getUTCDay();
export const clockStr = (t) => `${pad(shifted(t).getUTCHours())}:${pad(shifted(t).getUTCMinutes())}`;
/** Milliseconds since KST midnight. */
export const msOfDay = (t) => (((t + KST_OFFSET) % DAY_MS) + DAY_MS) % DAY_MS;
/** ms UTC of KST midnight of the given KST 'YYYY-MM-DD'. */
export const dayStart = (ymd) => Date.parse(`${ymd}T00:00:00Z`) - KST_OFFSET;
/** KST day number of a 'YYYY-MM-DD' string. */
export const dayNumOfStr = (ymd) => Date.parse(`${ymd}T00:00:00Z`) / DAY_MS;
