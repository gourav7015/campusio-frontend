import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PerformanceView from '../components/PerformanceView.jsx';
import { analyse, insights, fromStudentApi, fromOverview, fromClassExams, fromTeacherAnalytics, band } from '../components/performanceData.js';

// charts measure their box; a test page has none, so give them one
beforeAll(() => {
  globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
});

/** The API answer for a student with four published tests and three subjects. */
const api = {
  trend: [
    { exam: 'Unit Test 1', examId: 'e1', percentage: 72, grade: 'B+', classAverage: 70, highest: 90, rank: 9, takers: 38 },
    { exam: 'Unit Test 2', examId: 'e2', percentage: 74, grade: 'B+', classAverage: 70, highest: 91, rank: 8, takers: 38 },
    { exam: 'Half-Yearly', examId: 'e3', percentage: 75, grade: 'B+', classAverage: 70, highest: 92, rank: 8, takers: 38 },
    { exam: 'Unit Test 3', examId: 'e4', percentage: 81, grade: 'A', classAverage: 72, highest: 93, rank: 6, takers: 38 },
  ],
  subjectSeries: [
    { key: 'MAT', subject: 'Maths', points: [80, 78, 84, 91].map((p, i) => ({ exam: `t${i}`, examId: `e${i + 1}`, percentage: p, obtained: p / 4, max: 25, grade: 'A', classAverage: 72 + i, highest: 96 })) },
    { key: 'HIN', subject: 'Hindi', points: [58, 55, 60, 62].map((p, i) => ({ exam: `t${i}`, examId: `e${i + 1}`, percentage: p, obtained: p / 4, max: 25, grade: 'B', classAverage: [64, 63, 65, 66][i], highest: 91 })) },
    { key: 'SCI', subject: 'Science', points: [70, 74, 79, 83].map((p, i) => ({ exam: `t${i}`, examId: `e${i + 1}`, percentage: p, obtained: p / 4, max: 25, grade: 'A', classAverage: 68 + i, highest: 94 })) },
  ],
  attendanceTrend: [{ month: '2026-09', percentage: 94 }, { month: '2026-10', percentage: 96 }, { month: '2026-11', percentage: 97 }],
};

describe('performance numbers', () => {
  it('turns the student answer into one shape, with the class figures beside every point', () => {
    const d = fromStudentApi(api);
    expect(d.tests.map((t) => t.name)).toEqual(['Unit Test 1', 'Unit Test 2', 'Half-Yearly', 'Unit Test 3']);
    expect(d.tests[3]).toMatchObject({ id: 'e4', percentage: 81, classAverage: 72, rank: 6, takers: 38 });
    expect(d.subjects[0].points[3]).toMatchObject({ examId: 'e4', percentage: 91, classAverage: 75 });
    expect(d.attendance).toHaveLength(3);
  });

  it('works out the latest test, the change since the one before, the strongest and the weakest subject', () => {
    const a = analyse(fromStudentApi(api));
    expect(a.cur.name).toBe('Unit Test 3');
    expect(a.overall).toMatchObject({ latest: 81, grade: 'A', change: 6, rank: 6, takers: 38, rankChange: 2 });
    expect(a.overall.average).toBe(75.5);
    expect(a.strongest.subject).toBe('Maths');
    expect(a.weakest.subject).toBe('Hindi');
    const maths = a.rows.find((r) => r.key === 'MAT');
    expect(maths).toMatchObject({ latest: 91, change: 7, best: 91, lowest: 78, classAverage: 75 });
    expect(maths.values).toEqual([80, 78, 84, 91]);
  });

  it('an earlier test is compared with the test before it; the first test has nothing to compare with; "all" compares first with last', () => {
    const d = fromStudentApi(api);
    expect(analyse(d, { selected: 'e3' }).rows.find((r) => r.key === 'MAT').change).toBe(6); // 84 against 78
    expect(analyse(d, { selected: 'e1' }).rows.find((r) => r.key === 'MAT').change).toBeNull();
    const all = analyse(d, { selected: 'all' });
    expect(all.whole).toBe(true);
    expect(all.rows.find((r) => r.key === 'MAT').change).toBe(11); // 91 against 80
    expect(all.overall.change).toBe(9); // 81 against 72
  });

  it('a subject the student missed in a test leaves a gap, not a zero', () => {
    const d = fromStudentApi({ ...api, subjectSeries: [{ key: 'MAT', subject: 'Maths', points: [{ examId: 'e1', percentage: 80 }, { examId: 'e3', percentage: 84 }] }] });
    const r = analyse(d).rows[0];
    expect(r.values).toEqual([80, null, 84, null]);
    expect(r.average).toBe(82);
  });

  it('says only what the numbers say: climbing, always below the class, a change in position', () => {
    const text = insights(analyse(fromStudentApi(api))).map((x) => x.text).join(' | ');
    expect(text).toMatch(/Science and Maths are climbing: up 13 and 11 points since the first test/);
    expect(text).toMatch(/Hindi has been below the class average in every test so far/);
    expect(text).toMatch(/Position in the section: 9 in Unit Test 1, 6 in Unit Test 3/);
    expect(text).not.toMatch(/will|predict/i);
  });

  it('works without any class figures (a section of one)', () => {
    const bare = { ...api, trend: api.trend.map((t) => ({ ...t, classAverage: null, highest: null, rank: null, takers: null })), subjectSeries: api.subjectSeries.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p, classAverage: null, highest: null })) })) };
    const a = analyse(fromStudentApi(bare));
    expect(a.overall).toMatchObject({ classAverage: null, rank: null, rankChange: null });
    expect(insights(a).some((x) => /class average|Position/.test(x.text))).toBe(false);
  });

  it('reads a student page of the School Admin or a teacher (exams with their subjects) the same way', () => {
    const d = fromOverview({
      exams: [
        { id: 'a', exam: 'UT1', percentage: 60, grade: 'B', rank: 4, outOf: 30, classAverage: 58, subjects: [{ subject: 'Maths', percentage: 60, obtained: 15, max: 25, grade: 'B', classAverage: 55 }, { subject: 'Art', absent: true }] },
        { id: 'b', exam: 'UT2', percentage: 70, grade: 'B+', rank: 3, outOf: 30, classAverage: 60, subjects: [{ subject: 'Maths', percentage: 70, obtained: 17.5, max: 25, grade: 'B+', classAverage: 58 }] },
      ],
      attendance: { byMonth: [{ month: '2026-10', percentage: 90 }, { month: '2026-11', percentage: null }] },
    });
    expect(d.tests[1]).toMatchObject({ id: 'b', rank: 3, takers: 30, classAverage: 60 });
    expect(d.subjects.map((s) => s.subject)).toEqual(['Maths']); // an absent paper is not a score
    expect(d.attendance).toEqual([{ month: '2026-10', percentage: 90 }]); // an unrecorded month is not 0%
  });

  it('reads a class and a teacher\'s sections, which have averages and no per-student figures', () => {
    const c = fromClassExams([{ id: 'x', name: 'UT1', average: 61.5, highest: { percentage: 88 }, subjects: [{ subject: 'Maths', average: 60 }] }, { id: 'y', name: 'UT2', average: null, subjects: [] }]);
    expect(c.tests).toHaveLength(1); expect(c.tests[0]).toMatchObject({ id: 'x', percentage: 61.5, highest: 88 });
    const t = fromTeacherAnalytics({ averageByExam: [{ examId: 'p', exam: 'UT1', average: 55 }], subjectTrend: [{ subject: 'English', points: [{ examId: 'p', exam: 'UT1', average: 55 }] }] });
    expect(t.subjects[0].points[0]).toMatchObject({ examId: 'p', percentage: 55 });
  });

  it('shades by band', () => {
    expect([95, 85, 75, 65, 40, null].map(band)).toEqual(['a', 'b', 'c', 'd', 'e', 'none']);
  });
});

describe('performance page', () => {
  it('shows the numbers first, then a graph for every subject and a table of every mark', () => {
    render(<PerformanceView data={fromStudentApi(api)} who="student" />);
    expect(screen.getByText('Overall, Unit Test 3').parentElement).toHaveTextContent('81%');
    expect(screen.getByText('Position in section').parentElement).toHaveTextContent('6 of 38');
    expect(screen.getByText('Strongest subject').parentElement).toHaveTextContent('Maths');
    expect(screen.getByText('Needs most attention').parentElement).toHaveTextContent('Hindi');
    expect(screen.getByText('Attendance').parentElement).toHaveTextContent('97%');
    expect(screen.getByRole('group', { name: 'Subjects on the graph' })).toBeInTheDocument();
    // one small graph for each of the three subjects, and a row for each in the table
    expect(screen.getByText('One graph for each subject')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 3 + 1); // header, three subjects, all subjects
    expect(within(table).getAllByText('91%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Results appear here only after the school publishes them/)).toBeInTheDocument();
  });

  it('a subject name on the graph hides and shows its line', () => {
    render(<PerformanceView data={fromStudentApi(api)} who="student" />);
    const chip = within(screen.getByRole('group', { name: 'Subjects on the graph' })).getByRole('button', { name: /Hindi/ });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'false');
  });

  it('choosing one subject narrows the page to it', () => {
    render(<PerformanceView data={fromStudentApi(api)} who="student" />);
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'HIN' } });
    expect(screen.getByText('Hindi, test by test')).toBeInTheDocument();
    expect(screen.queryByText('One graph for each subject')).toBeNull();
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(1 + 1 + 1);
  });

  it('choosing an earlier examination moves the figures to it', () => {
    render(<PerformanceView data={fromStudentApi(api)} who="student" />);
    fireEvent.change(screen.getByLabelText('Examination'), { target: { value: 'e1' } });
    expect(screen.getByText('Overall, Unit Test 1').parentElement).toHaveTextContent('72%');
    expect(screen.getByText(/This is the first test of the year/)).toBeInTheDocument();
  });

  it('with one published test there is nothing to compare with, and says so', () => {
    const one = { trend: [api.trend[0]], subjectSeries: api.subjectSeries.map((s) => ({ ...s, points: [s.points[0]] })), attendanceTrend: [] };
    render(<PerformanceView data={fromStudentApi(one)} who="student" />);
    expect(screen.getByText(/This is the first published test, so there is nothing to compare it with yet/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Examination')).toBeNull(); // one test: nothing to choose
  });

  it('without results it shows the empty state, not blank charts', () => {
    render(<PerformanceView data={fromStudentApi({ trend: [], subjectSeries: [], attendanceTrend: [] })} who="student" />);
    expect(screen.getByText(/Performance charts will appear here/)).toBeInTheDocument();
  });

  it('in the staff portals the wording is neutral and the rank says what it is among', () => {
    render(<PerformanceView data={fromStudentApi(api)} who="staff" rankScope="class" />);
    expect(screen.getByText('Rank in class')).toBeInTheDocument();
    expect(screen.queryByText(/\byou\b/i)).toBeNull();
  });
});
