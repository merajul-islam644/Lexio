/**
 * Browser-run test suite for core flows. Uses the in-memory adapter — it
 * never touches the app's real localStorage data.
 */
import { setAdapter, createMemoryAdapter } from '../js/store/storage.js';
import {
  clearCache, createProfile, addLanguage, setActiveLanguage, getActiveLanguage,
  createWord, getWord, updateWord, deleteWord, createReview, latestReviews,
  findDuplicate, overviewStats, countsByLetter, ensureDailyNotifications,
  getSettings, updateSettings, listNotifications,
} from '../js/store/db.js';
import {
  addDays, diffDays, todayInTZ, dateInTZ, computeStreak, isValidTimeZone, isValidDateStr,
} from '../js/utils/dates.js';
import { nextReview, queueReason, SRS_DEFAULTS } from '../js/utils/srs.js';
import { getLanguage, isValidLetter, isCefrLevel } from '../js/data/languages.js';
import { parseHash } from '../js/router.js';

const resultsEl = document.getElementById('results');
let passed = 0;
let failed = 0;
let out = [];

function group(name) {
  out.push(`<div class="group">— ${name}</div>`);
}
function ok(cond, label) {
  if (cond) { passed += 1; out.push(`<div class="pass">  ✓ ${label}</div>`); }
  else { failed += 1; out.push(`<div class="fail">  ✗ ${label}</div>`); }
}
function eq(a, b, label) {
  const pass = JSON.stringify(a) === JSON.stringify(b);
  if (!pass) {
    failed += 1;
    out.push(`<div class="fail">  ✗ ${label} — expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}</div>`);
  } else ok(true, label);
}

// Install the memory adapter BEFORE anything touches data.
setAdapter(createMemoryAdapter());

async function run() {
  // ---------------------------------------------------------------- dates
  group('date utilities');
  eq(addDays('2026-12-19', 1), '2026-12-20', 'addDays +1');
  eq(addDays('2026-12-31', 1), '2027-01-01', 'addDays crosses year');
  eq(addDays('2026-03-01', -1), '2026-02-28', 'addDays across Feb (non-leap)');
  eq(diffDays('2026-12-19', '2026-12-22'), 3, 'diffDays b - a');
  eq(diffDays('2026-12-22', '2026-12-19'), -3, 'diffDays negative');
  ok(isValidDateStr('2026-02-29') === false, 'rejects non-leap Feb 29');
  ok(isValidDateStr('2024-02-29') === true, 'accepts leap Feb 29');
  ok(isValidTimeZone('Asia/Dhaka'), 'accepts IANA zone');
  ok(!isValidTimeZone('Not/AZone'), 'rejects fake zone');
  // Asia/Dhaka is UTC+6: 18:30 UTC on Jan 1 is already Jan 2 there.
  eq(dateInTZ(new Date('2026-01-01T18:30:00Z'), 'Asia/Dhaka'), '2026-01-02', 'dateInTZ respects +6:00 offset');
  eq(dateInTZ(new Date('2026-01-01T17:29:00Z'), 'Asia/Dhaka'), '2026-01-01', 'dateInTZ before Dhaka midnight (17:29 UTC = 23:29 +6)');
  eq(dateInTZ(new Date('2026-01-01T23:30:00Z'), 'UTC'), '2026-01-01', 'dateInTZ UTC sanity');

  group('streak computation');
  const today = '2026-12-19';
  eq(computeStreak(new Set([today, '2026-12-18', '2026-12-17']), today), 3, 'counts consecutive back from today');
  eq(computeStreak(new Set(['2026-12-18']), today), 1, 'yesterday-only streak survives');
  eq(computeStreak(new Set(['2026-12-15']), today), 0, 'broken streak is zero');
  eq(computeStreak(new Set(), today), 0, 'empty set is zero');

  // ------------------------------------------------------------------ srs
  group('spaced repetition');
  eq(nextReview('again', 3).intervalDays, 0, 'again → due today');
  eq(nextReview('again', 3).streak, 0, 'again resets streak');
  eq(nextReview('good', 0).intervalDays, 3, 'good base interval');
  const grown = nextReview('good', 2);
  eq(grown.intervalDays, Math.round(3 * Math.pow(1.7, 2)), 'good grows by multiplier');
  ok(nextReview('hard', 0).intervalDays >= 1, 'hard never below 1 day');
  ok(nextReview('easy', 9).intervalDays <= SRS_DEFAULTS.maxInterval, 'intervals capped');

  const word = {
    id: 'w1', difficulty: 'medium', learningStatus: 'not_learned',
    isFrequentlyForgotten: false, learningDate: addDays(today, -1),
  };
  eq(queueReason(word, null, today), 'new', 'unreviewed recent word is "new"');
  eq(queueReason({ ...word, isFrequentlyForgotten: true }, null, today), 'forgotten', 'forgotten flag wins');
  eq(queueReason({ ...word, difficulty: 'hard' }, null, today), 'hard', 'hard words queued');
  eq(queueReason({ ...word, learningStatus: 'learned' }, null, today), null, 'learned words leave queue');
  eq(queueReason(word, { nextReviewAt: '2026-12-18' }, today), 'due', 'overdue review is "due"');
  eq(queueReason(word, { nextReviewAt: '2026-12-25' }, today), null, 'word already scheduled in future is not queued');
  eq(queueReason({ ...word, learningDate: addDays(today, -30) }, { nextReviewAt: '2027-03-01' }, today), null, 'old scheduled word not queued');

  // ------------------------------------------------------- language config
  group('language configuration');
  const de = getLanguage('de');
  ok(de && de.alphabet.length === 30, 'German has 30 letters (A–Z + Ä Ö Ü ß)');
  eq(de.alphabet[26].key, 'Ä', 'Ä follows Z in configured order');
  ok(isValidLetter(de, 'ß'), 'ß is a valid German letter');
  ok(!isValidLetter(de, 'Ñ'), 'Ñ invalid for German');
  const es = getLanguage('es');
  eq(es.alphabet[14].key, 'Ñ', 'Spanish Ñ after N');
  const bn = getLanguage('bn');
  ok(bn.alphabet.length > 40 && bn.alphabet[0].key === 'অ', 'Bengali script alphabet, not A–Z');
  ok(isCefrLevel('A1') && !isCefrLevel('A3'), 'CEFR validation');

  // ----------------------------------------------------------- hash router
  group('hash router');
  eq(parseHash('#/overview').path, '/overview', 'plain path');
  eq(parseHash('#/language/de/A1/%C3%84').path, '/language/de/A1/Ä', 'percent-encoded letter decodes');
  eq(parseHash('#/language/de/A1/%C3%84').params instanceof Array ? null : parseHash('#/x?w=abc&x=1').query.w, 'abc', 'query params parse');
  eq(parseHash('').path, '/', 'empty hash → root');

  // ---------------------------------------------------------------- db e2e
  group('db end-to-end (memory adapter)');
  const profile = await createProfile({ displayName: 'Test Learner', supportLanguage: 'bn', timeZone: 'Asia/Dhaka' });
  ok(profile && profile.timeZone === 'Asia/Dhaka', 'profile created with tz');
  await addLanguage('de');
  const active = await getActiveLanguage();
  eq(active?.languageCode, 'de', 'first language becomes active');

  const todayStr = todayInTZ('Asia/Dhaka');
  const w1 = await createWord({
    languageCode: 'de', cefrLevel: 'A1', letterKey: 'A',
    word: 'der Apfel', meaning: 'apple / আপেল', exampleSentence: 'Ich esse einen Apfel.',
    difficulty: 'easy', learningStatus: 'not_learned', learningDate: todayStr,
  });
  ok(w1.id && w1.learningDate === todayStr, 'word created on requested date');
  ok(Boolean(await getWord(w1.id)), 'getWord finds it');

  const dup = await findDuplicate({ languageCode: 'de', cefrLevel: 'A1', letterKey: 'A', word: 'der Apfel' });
  ok(dup && dup.id === w1.id, 'duplicate detection');
  ok((await findDuplicate({ languageCode: 'de', cefrLevel: 'A1', letterKey: 'B', word: 'der Apfel' })) === null, 'different letter is not duplicate');

  const badLetter = createWord({
    languageCode: 'de', cefrLevel: 'A1', letterKey: 'Ñ', word: 'x', meaning: 'y',
  });
  let threw = false;
  try { await badLetter; } catch { threw = true; }
  ok(threw, 'invalid letter rejected');

  const { word: updated } = await updateWord(w1.id, { learningStatus: 'learned', word: 'der Apfel' });
  eq(updated.learningStatus, 'learned', 'updateWord patches status');
  eq(updated.learningDate, todayStr, 'edit never moves learning date');

  const { review } = await createReview({ wordId: w1.id, rating: 'good' });
  eq(review.nextReviewAt, addDays(todayStr, 3), 'good schedules +3 days');
  const latest = await latestReviews();
  eq(latest.get(w1.id)?.rating, 'good', 'latestReviews map');
  eq((await getWord(w1.id)).srsStreak, 1, 'review bumps srs streak');

  const w2 = await createWord({
    languageCode: 'de', cefrLevel: 'A1', letterKey: 'A', word: 'die Arbeit',
    meaning: 'work', difficulty: 'hard', isFrequentlyForgotten: true, learningDate: todayStr,
  });
  eq((await countsByLetter('de', 'A1')).A, 2, 'countsByLetter');

  const stats = await overviewStats('de', todayStr);
  eq(stats.totalWords, 2, 'overview totalWords');
  eq(stats.wordsToday, 2, 'overview wordsToday');
  ok(stats.queue.some((q) => q.word.id === w2.id), 'forgotten+hard word queued');
  eq(stats.streak, 1, 'streak from today\'s adds');

  await updateSettings({ dailyGoal: 7 });
  eq((await getSettings()).dailyGoal, 7, 'settings roundtrip');

  await ensureDailyNotifications('de', todayStr);
  const notifs = await listNotifications();
  ok(notifs.some((n) => n.type === 'review_reminder'), 'due reminder generated');
  const beforeCount = notifs.length;
  await ensureDailyNotifications('de', todayStr);
  eq((await listNotifications()).length, beforeCount, 'notification keys dedupe per day');

  await deleteWord(w2.id);
  ok((await getWord(w2.id)) === null, 'deleteWord removes it');
  const reviewsAfter = await latestReviews();
  ok(!reviewsAfter.has(w2.id), 'reviews cascade-deleted');

  // restore clean state for anyone peeking afterwards
  clearCache();

  // --------------------------------------------------------------- summary
  out.push(`<div class="summary ${failed === 0 ? 'pass' : 'fail'}">${passed} passed, ${failed} failed</div>`);
  resultsEl.innerHTML = out.join('');
}

run().catch((err) => {
  out.push(`<div class="fail">Suite crashed: ${err.message}</div>`);
  out.push(`<pre>${err.stack}</pre>`);
  resultsEl.innerHTML = out.join('');
});
