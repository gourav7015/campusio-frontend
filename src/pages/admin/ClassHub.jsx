import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApi } from '../../hooks/useApi.js';
import { useLookups } from '../../hooks/useLookups.js';
import { post, put } from '../../api/client.js';
import { Async, Badge, Button, Card, ConfirmButton, DataTable, Empty, Input, PageHeader, Select, Spinner, Stat, Tabs, useAction, fmtDate, label } from '../../components/ui.jsx';
import FormModal from '../../components/FormModal.jsx';
import { ClassTests } from '../../components/ClassTests.jsx';
import ExamAnalysis from '../../components/ExamAnalysis.jsx';
import ClassBorrowers from '../../components/ClassBorrowers.jsx';
import { ClassBoard as Structure } from './ClassBoard.jsx';
import { RegisterModal } from './Operations.jsx';
import { DayGrid, DateStep } from '../../components/PeriodAttendance.jsx';
import { ClassAttendanceTabs } from '../../components/ClassPeriodSummary.jsx';
import { useOffice } from '../../context/ClassOffice.jsx';

const today = () => new Date().toLocaleDateString('en-CA');
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA');
const shiftDay = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const mondayOf = (d) => shiftDay(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
const validDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= '2000-01-01' && d <= today(); // a half-typed date (year 0002…) is ignored

/** Classes and sections: the structure of classes and sections, and the homework of a day. (Subjects and teachers have their own page; attendance is under Academics.) */
export function ClassHub() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'structure';
  if (tab === 'subjects') return <Navigate to="/admin/class-structure" replace />; // subjects and their teachers have their own page (Academics)
  if (tab === 'attendance') return <Navigate to="/admin/attendance" replace />; // attendance of students and staff is one page now, under Administration
  return (
    <div className="stack">
      <Tabs tabs={[['structure', 'Classes and sections'], ['homework', 'Homework by day']]} value={tab} onChange={(t) => setSp(t === 'structure' ? {} : { tab: t })} />
      {tab === 'structure' && <Structure />}{tab === 'homework' && <HomeworkByDay />}
    </div>
  );
}

// ───────────── homework of a day ─────────────
function HomeworkByDay() {
  const L = useLookups();
  const [classId, setClassId] = useState(''); const [sectionId, setSectionId] = useState('');
  // the page opens on a real section (the first class, its first section) so there is always something to read; the two lists change it
  const cId = classId || L.classOptions[0]?.value || '';
  const sections = L.sections.filter((s) => s.classId === cId && s.yearId === L.currentYear?._id && s.status === 'active');
  const sId = sections.some((s) => s._id === sectionId) ? sectionId : sections[0]?._id || '';
  return (
    <div className="stack">
      <PageHeader title="Homework by day" subtitle="What every subject set on a day. It opens on the first class; change the class or section to look at another." actions={<>
        <Select aria-label="Class" value={cId} onChange={(e) => { setClassId(e.target.value); setSectionId(''); }} placeholder="Choose a class" options={L.classOptions} />
        <Select aria-label="Section" value={sId} onChange={(e) => setSectionId(e.target.value)} placeholder="Choose a section" options={sections.map((s) => ({ value: s._id, label: s.name }))} disabled={!cId} /></>} />
      {!L.ready ? <Spinner kind="datatable" /> : sId ? <HomeworkDay key={sId} sectionId={sId} /> : <Empty title="No sections yet" />}
    </div>
  );
}

/** Homework of one day with a week strip. The office reads a section's by `sectionId`; a student's own page passes `url` (their own section). */
export function HomeworkDay({ sectionId, url }) {
  const { api } = useOffice();
  const [date, setDate] = useState(today());
  const [weekStart, setWeekStart] = useState(mondayOf(today()));
  const q = useApi(url || `${api}/sections/${sectionId}/homework`, { date, weekStart });
  const pick = (d) => { if (!validDay(d)) return; setDate(d); setWeekStart(mondayOf(d)); };
  const moveWeek = (n) => { const w = shiftDay(weekStart, 7 * n); setWeekStart(w); setDate((cur) => { const d = shiftDay(cur, 7 * n); return d > today() ? today() : d; }); };
  const thisWeek = weekStart >= mondayOf(today());
  const weekLabel = `${fmtDate(weekStart)} – ${fmtDate(shiftDay(weekStart, 6))}`;
  return (
    <Async skeleton="datatable" keep state={q}>{(d) => (
      <div className="stack">
        <Card title="Homework given per day" action={<Input type="date" value={date} max={today()} onChange={(e) => pick(e.target.value)} aria-label="Date" />}>
          <div className="row" style={{ alignItems: 'center', gap: 8 }}>
            <Button size="sm" onClick={() => moveWeek(-1)} aria-label="Previous week">‹</Button>
            <div className="row wrap" style={{ flex: 1, justifyContent: 'center' }}>{d.days.map((x) => <button key={x.date} disabled={x.date > today()} className={`chip${x.date === date ? ' active' : ''}`} onClick={() => setDate(x.date)} aria-label={`${fmtDate(x.date)}: ${x.count} homework`}>{new Date(`${x.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} {fmtDate(x.date)} · <b>{x.count}</b></button>)}</div>
            <Button size="sm" onClick={() => moveWeek(1)} disabled={thisWeek} aria-label="Next week">›</Button>
          </div>
          <div className="small muted" style={{ textAlign: 'center', marginTop: 8 }}>{weekLabel}{thisWeek ? ' · this week' : ''}</div>
        </Card>
        {d.subjectsWithout.length > 0 && <div className="alert info">No homework was set on {fmtDate(date, true)} for: {d.subjectsWithout.join(', ')}.</div>}
        <Card title={`Homework on ${fmtDate(date, true)}`} flush><DataTable rows={d.items} empty="No homework was given or due on this day" columns={[
          { label: 'Subject', render: (h) => <b>{h.subject}</b> }, { label: 'Homework', render: (h) => <>{h.title}{h.description && <div className="small muted">{h.description}</div>}</> }, { label: 'Teacher', key: 'teacher' }, { label: 'Type', render: (h) => label(h.type) },
          { label: 'Given', render: (h) => fmtDate(h.assignedDate) }, { label: 'Due', render: (h) => fmtDate(h.dueDate) }, { label: '', render: (h) => <Badge tone={h.kind === 'due' ? 'amber' : 'green'}>{h.kind === 'due' ? 'Due today' : h.kind === 'both' ? 'Given and due' : 'Given today'}</Badge> },
        ]} /></Card>
      </div>
    )}</Async>
  );
}

// ───────────── one section: the full picture ─────────────
export function ClassDetail() {
  const { sectionId } = useParams();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'overview';
  const ov = useApi(`/api/school/sections/${sectionId}/insight`);
  return (
    <Async skeleton="dashboard" state={ov}>{(o) => (
      <div className="stack">
        <PageHeader title={`${o.className} ${o.section}`} subtitle={`Class teacher: ${o.classTeacher || 'not assigned'}${o.room ? ` · Room ${o.room}` : ''} · ${o.students} of ${o.capacity} students`} actions={<Link className="btn" to="/admin/classes">← All classes</Link>} />
        <Tabs tabs={[['overview', 'Overview'], ['students', 'Students'], ['attendance', 'Attendance'], ['homework', 'Homework'], ['subjects', 'Subjects and teachers'], ['exams', 'Exams and performance'], ['library', 'Library']]} value={tab} onChange={(t) => setSp({ tab: t })} />
        {tab === 'overview' && <Overview o={o} go={(t) => setSp({ tab: t })} />}
        {tab === 'students' && <SectionStudents sectionId={sectionId} />}
        {tab === 'attendance' && <SectionAttendance sectionId={sectionId} title={`${o.className} ${o.section}`} periodWise={!!o.periodWise} />}
        {tab === 'homework' && <HomeworkDay sectionId={sectionId} />}
        {tab === 'subjects' && <SectionSubjects o={o} sectionId={sectionId} onChange={ov.reload} />}
        {tab === 'exams' && <ExamAnalysis sectionId={sectionId} />}
        {tab === 'library' && <ClassBorrowers base="/api/school/library" sectionId={sectionId} />}
      </div>
    )}</Async>
  );
}

export function Overview({ o, go }) {
  const { readOnly } = useOffice();
  const a = o.attendanceToday;
  return (
    <div className="stack">
      <div className="grid g4">
        <Stat value={a.status === 'submitted' ? `${a.present + a.late}/${a.total}` : label(a.status)} label="Attendance today" sub={a.status === 'submitted' ? `${a.absent} absent` : 'Register not submitted'} tone={a.status === 'submitted' ? 'green' : 'amber'} />
        <Stat value={o.attendance30 != null ? `${o.attendance30}%` : '—'} label="Attendance, last 30 days" tone="blue" />
        <Stat value={o.averageScore != null ? `${o.averageScore}%` : '—'} label="Latest exam average" tone="green" />
        <Stat value={o.activeHomework} label="Homework running" sub="not yet due" />
      </div>
      <div className="grid g4">
        <Stat value={o.students} label="Students" sub={`capacity ${o.capacity}`} /><Stat value={o.onBus} label="Ride the school bus" /><Stat value={o.booksOnLoan} label="Library books out" />
        <Stat value={o.subjectTeachers.length} label="Subjects with a teacher" sub={o.subjectTeachers.length ? undefined : 'Assign teachers in Subjects and teachers'} tone={o.subjectTeachers.length ? undefined : 'amber'} />
      </div>
      <ClassTests tests={o.tests} />
      <Card title="Subject teachers" action={readOnly ? undefined : <Button size="sm" onClick={() => go('subjects')}>Manage</Button>} flush><DataTable rows={o.subjectTeachers} rowKey="id" empty="No teachers assigned yet" columns={[{ label: 'Subject', render: (s) => <b>{s.subject}</b> }, { label: 'Teacher', key: 'teacher' }, { label: 'Periods / week', key: 'periodsPerWeek' }]} /></Card>
    </div>
  );
}

import { Monitors } from '../teacher/Teacher1.jsx';
export function SectionStudents({ sectionId }) {
  const { api, nav: navBase, readOnly } = useOffice();
  const nav = useNavigate();
  const q = useApi(`${api}/sections/${sectionId}/students`);
  return (
    <Card title="Students — click one for the full picture (attendance, marks, homework, fees, library, bus)" flush action={<Monitors sectionId={sectionId} rows={q.data || []} path={readOnly ? undefined : `/api/school/monitors/${sectionId}`} onSaved={q.reload} />}>
      <Async skeleton="datatable" state={q}>{(rows) => <DataTable rows={rows} rowKey="studentId" empty="No students" onRowClick={(s) => nav(`${navBase}/students/${s.studentId}`)} columns={[
        { label: 'Roll', key: 'rollNo' }, { label: 'Student', render: (s) => <><b>{s.name}</b> {s.monitor && <Badge tone="blue">Monitor</Badge>}<div className="small muted">{s.admissionNo}</div></> },
        { label: 'Attendance', render: (s) => s.attendance != null ? <Badge tone={s.attendance < 75 ? 'red' : s.attendance < 90 ? 'amber' : 'green'}>{s.attendance}%</Badge> : '—' },
        { label: 'Latest exam', render: (s) => s.latestScore != null ? `${s.latestScore}%` : '—' }, { label: 'Bus', render: (s) => s.bus || <span className="muted">—</span> },
        { label: 'Library', render: (s) => s.booksOut ? <Badge tone={s.overdueBooks ? 'red' : 'blue'}>{s.booksOut} out{s.overdueBooks ? ` · ${s.overdueBooks} overdue` : ''}</Badge> : <span className="muted">—</span> },
      ]} />}</Async>
    </Card>
  );
}

/** Period by period: the whole class first (every student's attendance in lessons), then one class and day as a grid of students against periods (corrections and asking a teacher to mark). Once a day: the registers. */
function SectionAttendance({ sectionId, title, periodWise }) {
  const [day, setDay] = useState(today());
  if (!periodWise) return <ClassAttendanceTabs sectionId={sectionId} periodWise={false} daysLabel="Registers"><DailyRegisters sectionId={sectionId} title={title} /></ClassAttendanceTabs>;
  return (
    <ClassAttendanceTabs sectionId={sectionId}>
      <div className="stack">
      <div className="row between wrap"><span className="muted small">This school takes attendance period by period. The day is worked out from the periods by the rule in School settings.</span><DateStep value={day} max={today()} onChange={setDay} /></div>
      <DayGrid role="admin" sectionId={sectionId} date={day} fallback={<DailyRegisters sectionId={sectionId} title={title} />} />
      </div>
    </ClassAttendanceTabs>
  );
}

function DailyRegisters({ sectionId, title }) {
  const [date, setDate] = useState('');
  const [open, setOpen] = useState(null);
  const hist = useApi('/api/school/attendance/history', { sectionId, from: daysAgo(45) });
  const pick = (d) => { if (d === '' || validDay(d)) setDate(d); };
  return (
    <div className="stack">
      <Card title={date ? `Register on ${fmtDate(date, true)}` : 'Registers — last 45 days'} action={<div className="row"><Input type="date" value={date} max={today()} onChange={(e) => pick(e.target.value)} aria-label="Date" />{date && <Button size="sm" onClick={() => setDate('')}>Show all</Button>}<Button size="sm" disabled={!date} onClick={() => setOpen(date)}>Open register for this date</Button></div>} flush>
        <Async skeleton="datatable" state={hist}>{(rows) => <DataTable rows={date ? rows.filter((r) => r.date === date) : rows} rowKey="id" empty={date ? 'No register was taken on this date — use “Open register for this date” to see or fill it' : 'No registers yet'} columns={[
          { label: 'Date', render: (r) => <b>{fmtDate(r.date, true)}</b> }, { label: 'Register', render: (r) => <Badge tone={r.status === 'submitted' ? 'green' : 'amber'}>{label(r.status)}</Badge> },
          { label: 'Present', render: (r) => r.totals.present + r.totals.late }, { label: 'Absent', render: (r) => r.totals.absent }, { label: 'Leave', render: (r) => r.totals.leave + r.totals.excused }, { label: 'Of', render: (r) => r.totals.total },
          { label: 'Attendance', render: (r) => (r.totals.total ? `${Math.round(((r.totals.present + r.totals.late) / r.totals.total) * 100)}%` : '—') }, { label: '', render: (r) => <Button size="sm" onClick={() => setOpen(r.date)}>Open</Button> },
        ]} />}</Async>
      </Card>
      <p className="muted small">Only the class teacher takes attendance. You can open a submitted register to correct a mistake — the change is recorded with your reason.</p>
      {open && <RegisterModal sectionId={sectionId} title={title} date={open} onClose={() => { setOpen(null); hist.reload(); }} />}
    </div>
  );
}

function SectionSubjects({ o, sectionId, onChange }) {
  const L = useLookups();
  const [modal, setModal] = useState(null);
  const [run] = useAction();
  const year = L.currentYear?._id;
  const asg = useApi(year ? '/api/school/teaching-assignments' : null, { sectionId, yearId: year, open: 'true' });
  const reload = () => { asg.reload(); onChange(); };
  return (
    <div className="stack">
      <Card title="Class teacher" action={<Button size="sm" onClick={() => setModal('ct')}>{o.classTeacher ? 'Change' : 'Assign'}</Button>}>
        {o.classTeacher ? <b>{o.classTeacher}</b> : <span className="muted">Not assigned — nobody can take this section's attendance.</span>}
        <p className="muted small" style={{ margin: '6px 0 0' }}>The class teacher is the only teacher who takes this section's attendance.</p>
      </Card>
      <Card title="Subject teachers" action={<Button size="sm" variant="primary" onClick={() => setModal('asg')}>+ Assign teacher to a subject</Button>} flush>
        <Async skeleton="datatable" state={asg} empty={<div className="empty">No subject teachers yet.</div>}>{(rows) => <DataTable rows={rows} empty="No subject teachers yet" columns={[
          { label: 'Subject', render: (a) => <b>{a.subjectId?.name}</b> }, { label: 'Teacher', render: (a) => a.teacherId?.name }, { label: 'Periods / week', render: (a) => a.offeringId?.weeklyPeriods }, { label: 'Since', render: (a) => fmtDate(a.effectiveFrom, true) },
          { label: '', render: (a) => <ConfirmButton size="sm" message="End this assignment today? Future timetable periods will need a new teacher." onConfirm={async () => { await run(() => post(`/api/school/teaching-assignments/${a._id}/end`, {}), 'Assignment ended'); reload(); }}>End</ConfirmButton> },
        ]} />}</Async>
      </Card>
      {modal === 'asg' && <FormModal title="Assign teacher to a subject" fields={[
        { name: 'subjectId', label: 'Subject', type: 'select', options: L.subjectOptions, required: true, clears: ['teacherId'] },
        { name: 'teacherId', label: 'Teacher', type: 'select', options: (v) => L.teacherOptionsFor(v.subjectId), required: true, hint: (v) => (!v.subjectId ? 'Choose the subject first: only teachers who teach it are listed' : L.teacherOptionsFor(v.subjectId).length ? undefined : 'No teacher teaches this subject yet. Add it to a teacher\'s subjects under People, Teachers.') },
        { name: 'weeklyPeriods', label: 'Periods per week', type: 'number', min: 1, max: 20, default: 5 }, { name: 'effectiveFrom', label: 'From', type: 'date', default: today() }]}
        onClose={() => setModal(null)} onSubmit={async (v) => { await post('/api/school/teaching-assignments', { ...v, sectionId }); reload(); L.reload(); return true; }} />}
      {modal === 'ct' && <FormModal title="Class teacher" fields={[{ name: 'teacherId', label: 'Teacher', type: 'select', options: L.teacherOptions, required: true }, { name: 'effectiveFrom', label: 'Effective from', type: 'date', default: today() }]}
        onClose={() => setModal(null)} onSubmit={async (v) => { await put(`/api/school/sections/${sectionId}/class-teacher`, v); reload(); return true; }} />}
    </div>
  );
}

