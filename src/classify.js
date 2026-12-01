// RESCENE detection rules.

const RS = /rescene|리센느/i;

// RESCENE_CLUES: RESCENE song titles / fandom words that mark a title as RESCENE-related
// when only ONE member name appears. Chosen from the shorts-tracker backup DB
// (shorts-watch/data/backup/2026-12-01/data/shorts.db, read-only; table videos x judge1):
// 26,318 titles judged about_rescene vs 6,715 not. Counts below are (about_rescene / not):
//   안원잘부 233/0, 거제야호 69/0, 백화요란 860/5, 러브어택|Love Attack 444/5,
//   리마인 726/0, 까엉이 250/0, 리센느빵 240/1, 프리티걸 147/0
// Rejected as too generic: WITH(2058/39), NEON(20/33), Heart(78/53), 다이브(33/1), 거제 alone.
export const RESCENE_CLUES = /안원잘부|거제야호|백화요란|러브\s?어택|love\s?attack|리마인|까엉이|리센느빵|프리티걸/i;

const KO_NAMES = ['원이', '리브', '미나미', '메이', '제나'];
export const MEMBERS = KO_NAMES;
// No lookbehind (Safari before 16.4 cannot parse one): a hit that follows a Hangul letter is skipped in membersIn.
const KO_RE = /(원이|리브|미나미|메이|제나)(?=$|[^가-힣]|(?:이랑|랑|이가|가|의|는|은|를|을|와|과|도|만|한테|에게|님|씨)(?:$|[^가-힣]))/g;
const EN_RE = /\b(WONI|Woni|LIV|MINAMI|Minami|MAY|ZENA|Zena)\b/g;
const EN_TO_KO = { WONI: '원이', Woni: '원이', LIV: '리브', MINAMI: '미나미', Minami: '미나미', MAY: '메이', ZENA: '제나', Zena: '제나' };

/** Member names found in a title, in canonical order, unique. */
export function membersIn(title) {
  const s = String(title ?? '');
  const found = new Set();
  KO_RE.lastIndex = 0;
  for (let m; (m = KO_RE.exec(s));) {
    if (m.index > 0 && /[가-힣]/.test(s[m.index - 1])) { KO_RE.lastIndex = m.index + 1; continue; }
    found.add(m[1]);
  }
  for (const m of s.matchAll(EN_RE)) found.add(EN_TO_KO[m[1]]);
  return KO_NAMES.filter((n) => found.has(n));
}

export function isRescene(w, cat) {
  if (cat.byId.has(w.id) || cat.related.has(w.id)) return true;
  if (cat.channels.has(w.chId) || cat.fanChannels.has(w.chId)) return true;
  if (RS.test(w.title ?? '') || RS.test(w.ch ?? '')) return true;
  const m = membersIn(w.title);
  return m.length >= 2 || (m.length === 1 && RESCENE_CLUES.test(w.title));
}

/** Stats must skip non-featurable ids when picking anything shown by title (still counting them). */
export function canFeature(id, cat) {
  return !cat.noFeature.has(id);
}

export function isResceneMusic(w, cat) {
  return !!w.music && (cat.byId.has(w.id) || cat.topicIds.has(w.chId) || RS.test(w.ch ?? '') || RS.test(w.title ?? ''));
}

export function isFancam(title) {
  return /직캠|세로캠|페이스캠|개인캠|fan\s?cam|face\s?cam|\bfocus\b/i.test(title ?? '');
}

export function isResceneQuery(q) {
  return RS.test(q ?? '');
}
