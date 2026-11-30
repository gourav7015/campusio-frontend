/**
 * The numbers behind the performance page, worked out from what the school has published. Nothing is predicted.
 *
 * Every screen that shows a student's performance (the student's own page, and the student pages of the School Admin and the teachers) hands its
 * data to one of the `from…` functions, which give the same shape:
 *   { tests:    [{ id, name, percentage, grade, classAverage, highest, rank, takers }],            one per published test, oldest first
 *     subjects: [{ key, subject, points: [{ examId, percentage, obtained, max, grade, classAverage, highest }] }],
 *     attendance: [{ month, percentage }] | null }
 * Class figures (classAverage, highest, rank, takers) are null when the section has nobody to compare with.
 */

export const round1 = (n) => Math.round(n * 10) / 10;
const mean = (xs) => { const v = xs.filter((x) => x != null); return v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null; };
const num = (v) => (v == null || Number.isNaN(Number(v)) ? null : Number(v));

/** The student's own performance page (`/api/student/performance`). */
export function fromStudentApi(d) {
  return {
    tests: (d.trend || []).map((t) => ({ id: String(t.examId), name: t.exam, percentage: num(t.percentage), grade: t.grade || null, classAverage: num(t.classAverage), highest: num(t.highest), rank: num(t.rank), takers: num(t.takers) })),
    subjects: (d.subjectSeries || []).map((s) => ({ key: s.key, subject: s.subject, points: s.points.map((p) => ({ examId: String(p.examId), percentage: num(p.percentage), obtained: num(p.obtained), max: num(p.max), grade: p.grade || null, classAverage: num(p.classAverage), highest: num(p.highest) })) })),
    attendance: (d.attendanceTrend || []).length ? d.attendanceTrend : null,
  };
}

/** A student's page in the School Admin and teacher portals: the same published exams, with the subjects of each. */
export function fromOverview(o) {
  const exams = o.exams || [];
  const by = new Map();
  for (const e of exams) for (const s of e.subjects || []) {
    if (s.percentage == null || s.absent) continue;
    if (!by.has(s.subject)) by.set(s.subject, { key: s.subject, subject: s.subject, points: [] });
    by.get(s.subject).points.push({ examId: String(e.id), percentage: num(s.percentage), obtained: num(s.obtained), max: num(s.max), grade: s.grade || null, classAverage: num(s.classAverage), highest: num(s.highest) });
  }
  return {
    tests: exams.map((e) => ({ id: String(e.id), name: e.exam, percentage: num(e.percentage), grade: e.grade || null, classAverage: num(e.classAverage), highest: num(e.highest), rank: num(e.rank), takers: num(e.outOf) })),
    subjects: [...by.values()],
    attendance: o.attendance?.byMonth?.length ? o.attendance.byMonth.filter((m) => m.percentage != null) : null,
  };
}

/** Grade-style bands used to colour the table of marks. */
export const band = (p) => (p == null ? 'none' : p >= 90 ? 'a' : p >= 80 ? 'b' : p >= 70 ? 'c' : p >= 60 ? 'd' : 'e');

/**
 * Everything the page shows, from one examination (`selected`: an exam id, or 'all' for the whole year, or '' for the latest test).
 * "Latest" below always means the chosen test; "change" is against the test before it (for 'all': the first test of the year).
 */
export function analyse(data, { selected = '', subject = '' } = {}) {
  const tests = data.tests || [];
  const at = selected && selected !== 'all' ? Math.max(0, tests.findIndex((t) => t.id === String(selected))) : tests.length - 1;
  const whole = selected === 'all' && tests.length > 1;
  const cur = tests[at] || null;
  const prev = whole ? tests[0] : tests[at - 1] || null;

  const rows = (data.subjects || []).map((s, i) => {
    const byExam = new Map(s.points.map((p) => [p.examId, p]));
    const aligned = tests.map((t) => byExam.get(t.id) || null);
    const values = aligned.map((p) => p?.percentage ?? null);
    const now = cur ? byExam.get(cur.id) || null : null;
    const before = whole ? aligned.find((p) => p) : (() => { for (let k = at - 1; k >= 0; k--) if (aligned[k]) return aligned[k]; return null; })();
    const have = values.filter((v) => v != null);
    return {
      key: s.key, subject: s.subject, colour: i, aligned, values, classValues: aligned.map((p) => p?.classAverage ?? null), now,
      latest: now?.percentage ?? null, change: now && before && before !== now ? round1(now.percentage - before.percentage) : null,
      average: mean(have), best: have.length ? Math.max(...have) : null, lowest: have.length ? Math.min(...have) : null,
      classAverage: now?.classAverage ?? null, classMean: mean(aligned.map((p) => p?.classAverage ?? null)), highest: now?.highest ?? null,
      // below the class average in every test that has a class figure, and there are at least two such tests
      alwaysBelow: aligned.filter((p) => p && p.classAverage != null).length >= 2 && aligned.filter((p) => p && p.classAverage != null).every((p) => p.percentage < p.classAverage),
      firstToLatest: have.length > 1 ? round1(have[have.length - 1] - have[0]) : null,
    };
  });
  const focus = subject ? rows.filter((r) => r.key === subject) : rows;
  const sat = rows.filter((r) => r.latest != null);
  const ranked = [...sat].sort((a, b) => b.latest - a.latest);

  const pcts = tests.map((t) => t.percentage).filter((v) => v != null);
  const classPcts = tests.map((t) => t.classAverage).filter((v) => v != null);
  const overall = {
    latest: cur?.percentage ?? null, grade: cur?.grade ?? null, change: cur && prev && cur.percentage != null && prev.percentage != null ? round1(cur.percentage - prev.percentage) : null,
    average: mean(pcts), classAverage: mean(classPcts), tests: pcts.length, rank: cur?.rank ?? null, takers: cur?.takers ?? null,
    rankChange: cur?.rank != null && prev?.rank != null ? prev.rank - cur.rank : null, // positive: moved up
  };
  return { tests, at, whole, cur, prev, rows, focus, ranked, strongest: ranked[0] || null, weakest: ranked.length > 1 ? ranked[ranked.length - 1] : null, overall };
}

/** Plain sentences worked out from the numbers above. Nothing is guessed about the future. */
export function insights(a) {
  const out = [];
  const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const up = a.rows.filter((r) => r.firstToLatest != null && r.firstToLatest >= 5).sort((x, y) => y.firstToLatest - x.firstToLatest).slice(0, 3);
  if (up.length) out.push({ tone: 'good', text: `${list(up.map((r) => r.subject))} ${up.length === 1 ? 'is' : 'are'} climbing: up ${list(up.map((r) => String(r.firstToLatest)))} points since the first test.` });
  const low = a.rows.filter((r) => r.alwaysBelow);
  if (low.length) out.push({ tone: 'watch', text: `${low.map((r) => r.subject).join(' and ')} ${low.length === 1 ? 'has' : 'have'} been below the class average in every test so far.` });
  const down = a.rows.filter((r) => r.change != null && r.change <= -5);
  if (down.length) out.push({ tone: 'watch', text: `${down.map((r) => `${r.subject} fell ${Math.abs(r.change)} points`).join('; ')} ${a.whole ? 'over the year' : `since ${a.prev?.name}`}.` });
  const o = a.overall;
  if (o.rank != null && o.takers && a.tests.length > 1) {
    const first = a.tests.find((t) => t.rank != null);
    if (first && first !== a.cur && first.rank !== o.rank) out.push({ tone: first.rank > o.rank ? 'good' : 'watch', text: `Position in the section: ${first.rank} in ${first.name}, ${o.rank} in ${a.cur.name}.` });
  }
  const steady = a.rows.filter((r) => r.values.filter((v) => v != null).length >= 3 && r.classMean != null && r.average >= r.classMean + 8 && r.lowest >= r.classMean).slice(0, 2);
  if (steady.length) out.push({ tone: 'steady', text: `${steady.map((r) => r.subject).join(' and ')} ${steady.length === 1 ? 'is' : 'are'} steady well above the class average, from ${steady[0].lowest}% to ${steady[0].best}% in ${steady[0].subject}.` });
  return out;
}

/** A class or section's averages, one per examination (School Admin: `exams` of the class analysis, each with its subjects' averages). Same shape, no per-student figures. */
export function fromClassExams(exams) {
  const by = new Map();
  for (const e of exams || []) for (const s of e.subjects || []) {
    if (s.average == null) continue;
    if (!by.has(s.subject)) by.set(s.subject, { key: s.subject, subject: s.subject, points: [] });
    by.get(s.subject).points.push({ examId: String(e.id), percentage: num(s.average), obtained: null, max: null, grade: null, classAverage: null, highest: null });
  }
  return { tests: (exams || []).filter((e) => e.average != null).map((e) => ({ id: String(e.id), name: e.name, percentage: num(e.average), grade: null, classAverage: null, highest: num(e.highest?.percentage ?? e.highest), rank: null, takers: null })), subjects: [...by.values()], attendance: null };
}

/** A teacher's own sections (`/teacher/performance`): the average of each examination and of each subject in it. */
export function fromTeacherAnalytics(d) {
  return {
    tests: (d.averageByExam || []).filter((e) => e.average != null).map((e) => ({ id: String(e.examId), name: e.exam, percentage: num(e.average), grade: null, classAverage: null, highest: null, rank: null, takers: null })),
    subjects: (d.subjectTrend || []).map((s) => ({ key: s.subject, subject: s.subject, points: s.points.map((p) => ({ examId: String(p.examId), percentage: num(p.average), obtained: null, max: null, grade: null, classAverage: null, highest: null })) })),
    attendance: null,
  };
}
