import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../hooks/useApi.js';
import { useLookups } from '../../hooks/useLookups.js';
import { post } from '../../api/client.js';
import { Async, Badge, Button, Card, ConfirmButton, DataTable, Field, PageHeader, Select, Stat, Tabs, useAction, fmtDateTime, label, Spinner } from '../../components/ui.jsx';
import { BarsChart } from '../../components/Charts.jsx';
import NextYearModal from '../../components/NextYearModal.jsx';
import PlacementBoard, { WaitingList } from '../../components/PlacementBoard.jsx';
import AuditLog from '../../components/AuditLog.jsx';
import ExportCentre from '../../components/ExportCentre.jsx';
import { parseCsv, toCsvText, saveText } from '../../lib.js';

// ───────────── Year-end promotion ─────────────
/**
 * One current session at a time. At the end of it the whole school moves together: every class goes to its next class, the old session closes and the new one becomes
 * current in the same step. Class 10 chooses a stream: choices can be noted beforehand (the draft below), and anyone not decided waits on a list and is placed after the move.
 */
const ACTION_LABEL = { promote: 'Promote', retain: 'Repeat the class', complete: 'Finish school', transfer_out: 'Transfer out', withdraw: 'Withdraw', hold: 'Wait for a stream' };
const where = (i) => (i.action === 'promote' ? i.toClass : i.action === 'retain' ? `Repeats ${i.fromClass}` : i.action === 'complete' ? 'Finishes school' : i.action === 'hold' ? (i.toClass ? `${i.toClass}, section to be chosen` : 'Waiting for a stream') : i.action === 'transfer_out' ? 'Leaves (transferred out)' : 'Leaves (withdrawn)');
export function Promotion() {
  const L = useLookups();
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [anyway, setAnyway] = useState(false);
  const [plan, setPlan] = useState(null); const [items, setItems] = useState([]);
  const [run, busy] = useAction();
  const [done, setDone] = useState(null);
  const [next, setNext] = useState(false);
  // the session being moved out of is the current one; the one it moves into is the next that has not started
  const current = L.years.find((y) => y.isCurrent);
  const fromId = from || current?._id || '';
  const fromYear = L.years.find((y) => y._id === fromId);
  const toOptions = fromYear ? L.years.filter((y) => y.startDate > fromYear.startDate && y.status !== 'closed').sort((a, b) => a.startDate.localeCompare(b.startDate)).map((y) => ({ value: y._id, label: y.name })) : [];
  const toId = to || (toOptions.length === 1 ? toOptions[0].value : '');
  const setup = useApi(fromId && toId ? '/api/school/offerings/structure' : null, { yearId: toId }); // is the next session set up: sections, subjects, class teachers, subject teachers
  const preview = async () => { const r = await run(() => post('/api/school/promotions/preview', { fromYearId: fromId, toYearId: toId })); if (r) { setPlan(r); setItems(r.items); setDone(null); setAnyway(false); } };
  const upd = (id, patch) => setItems((xs) => xs.map((i) => (i.enrolmentId === id ? { ...i, ...patch } : i)));
  const problems = items.filter((i) => (i.action === 'promote' || i.action === 'retain') && !i.toSectionId).length;
  // the classes students are going into and what the next session still lacks for them
  const goingTo = new Set(items.flatMap((i) => (i.action === 'promote' ? [String(i.toClassId)] : i.action === 'retain' ? [String(i.classId)] : [])));
  const lacking = (plan?.readiness || []).filter((r) => goingTo.has(String(r.classId)) && !r.ready);
  const commit = async () => {
    const r = await run(() => post('/api/school/promotions/commit', { fromYearId: fromId, toYearId: toId, confirm: true, acknowledgeGaps: anyway, items: items.map((i) => ({ enrolmentId: i.enrolmentId, action: i.action, toSectionId: ['promote', 'retain'].includes(i.action) ? i.toSectionId : undefined })) }));
    if (r) { setDone(r); setPlan(null); setAnyway(false); setFrom(''); setTo(''); L.reload(); setup.reload(); }
  };
  const sectionsFor = (i) => plan.availableSections.filter((s) => (i.action === 'retain' ? s.className === i.fromClass : i.action === 'promote' ? s.className === i.toClass || !i.toClass : false));
  const actionsFor = (i) => plan.actions.filter((a) => (a === 'hold' ? i.needsStream : a === 'promote' ? !i.needsStream || i.toSectionId : true));
  // what will happen to each class, in school order
  const summary = useMemo(() => {
    const by = new Map();
    for (const i of items) { const r = by.get(i.fromClass) || { cls: i.fromClass, n: 0, dest: new Map() }; r.n += 1; r.dest.set(where(i), (r.dest.get(where(i)) || 0) + 1); by.set(i.fromClass, r); }
    const order = (plan?.classes || []).map((c) => c.className);
    return [...by.values()].sort((a, b) => order.indexOf(a.cls) - order.indexOf(b.cls));
  }, [items, plan]);
  const count = (a) => items.filter((i) => i.action === a).length;
  return (
    <div className="stack">
      <PageHeader title="Year-end promotion" subtitle="The whole school moves to the next session at once. Every class goes to its next class, the old session closes and the new one becomes current. Class 10 chooses a stream: note the choices here, and anyone not decided waits on a list until you place them." />
      {next && fromYear && <NextYearModal from={fromYear} onClose={() => setNext(false)} onCreated={(y) => { L.reload(); setTo(y._id); }} />}
      {done && <div className="alert ok">The whole school moved from {done.fromYear} to {done.toYear}: {done.promoted} promoted, {done.retained} repeating, {done.completed} finished school, {done.waiting} waiting for a stream, {done.withdrawn + done.transferredOut} left. {done.toYear} is now the current session and {done.fromYear} is closed (read-only history).</div>}
      <WaitingList onChanged={() => L.reload()} />
      <Card title="1. Which sessions">
        <div className="row wrap">
          <Field label="Moving out of" hint="The current session"><Select value={fromId} onChange={(e) => { setFrom(e.target.value); setTo(''); setPlan(null); }} options={L.yearOptions} placeholder="Select" /></Field>
          <div style={{ alignSelf: 'end' }}><Button onClick={() => setNext(true)} disabled={!fromYear}>+ Create next year</Button></div>
          <Field label="Moving into" hint={fromId && !toOptions.length ? 'No later session exists yet. Create the next academic year first.' : undefined}><Select value={toId} onChange={(e) => { setTo(e.target.value); setPlan(null); }} options={toOptions} placeholder="Select" /></Field>
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>Don't have the next session yet? <b>Create next year</b> makes it and carries over the sections and subjects. Use <b>Add student</b> on the Students page for anyone joining the new session, and <b>Withdraw</b> or <b>Move section</b> on a student's page to remove or correct someone afterwards.</p>
      </Card>
      {fromId && toId && (
        <Card title={`Is ${L.years.find((y) => y._id === toId)?.name || 'the next year'} set up for the classes?`} action={<Link className="btn sm" to={`/admin/class-structure?year=${toId}`}>Subjects and teachers</Link>}>
          <Async state={setup}>{(d) => (
            <div className="stack-sm">
              <p className="muted" style={{ margin: 0 }}>Students move into sections that have their class teacher and each subject's teacher. The next session brings over the sections and subjects; teachers are assigned by hand.</p>
              {d.classes.length === 0 ? <div className="alert">The next session has no sections yet. Create it from the previous year, or add its sections first.</div> : (
                <div className="row wrap" style={{ gap: 8 }}>
                  {d.classes.map((c) => {
                    const gaps = c.gaps.noClassTeacher.length + c.gaps.noTeacher.reduce((a, x) => a + x.sections.length, 0) + (c.gaps.noSubjects ? 1 : 0);
                    return <Badge key={c.classId} tone={gaps ? 'red' : 'green'} title={gaps ? [c.gaps.noClassTeacher.length && `no class teacher: ${c.gaps.noClassTeacher.join(', ')}`, ...c.gaps.noTeacher.map((x) => `${x.subject}: no teacher in ${x.sections.join(', ')}`), c.gaps.noSubjects && 'no subjects'].filter(Boolean).join(' · ') : 'Ready'}>{c.className}: {gaps ? `${gaps} to assign` : 'ready'}</Badge>;
                  })}
                </div>
              )}
              {d.summary.sectionsWithoutClassTeacher + d.summary.subjectsWithoutTeacher + d.summary.classesWithoutSubjects > 0 && <p className="small muted" style={{ margin: 0 }}>You can still move now; you will be asked to confirm that the missing teachers will be assigned afterwards.</p>}
            </div>
          )}</Async>
        </Card>
      )}
      {fromId && toId && <PlacementBoard fromYearId={fromId} toYearId={toId} onChanged={() => setPlan(null)} />}
      {fromId && toId && (
        <div className="row"><Button variant="primary" loading={busy} onClick={preview}>2. Preview the move</Button></div>
      )}
      {plan && (<>
        <div className="grid g4"><Stat value={plan.summary.total} label="Students" /><Stat value={count('promote')} label="To promote" tone="green" /><Stat value={count('hold')} label="Waiting for a stream" /><Stat value={count('retain') + count('complete')} label="Repeat or finish school" /></div>
        <Card title="What happens to each class" flush>
          <DataTable searchable={false} pageSize={50} rowKey="cls" rows={summary} columns={[{ label: 'Class', render: (r) => <b>{r.cls}</b> }, { label: 'Students', render: (r) => r.n }, { label: 'Goes to', render: (r) => [...r.dest.entries()].map(([k, n]) => `${k} (${n})`).join(' · ') }]} />
        </Card>
        {count('hold') > 0 && <div className="alert">{count('hold')} students have no stream decided. They move out of {plan.fromYear.name} and wait on a list at the top of this page; place each one when the choice is made, or note it in the draft above first.</div>}
        <Card title="Every student" flush><DataTable rows={items} rowKey="enrolmentId" columns={[{ label: 'Student', render: (i) => <><b>{i.name}</b><div className="small muted">{i.admissionNo}</div></> }, { label: 'From', render: (i) => `${i.fromClass} ${i.fromSection}` },
          { label: 'What happens', render: (i) => <Select aria-label={`What happens to ${i.name}`} value={i.action} onChange={(e) => { const action = e.target.value; const match = plan.items.find((p) => p.enrolmentId === i.enrolmentId); upd(i.enrolmentId, { action, toSectionId: action === 'promote' ? match?.toSectionId : undefined }); }} options={actionsFor(i).map((a) => ({ value: a, label: ACTION_LABEL[a] || label(a) }))} /> },
          { label: 'Goes to', render: (i) => (['promote', 'retain'].includes(i.action) ? <Select aria-label={`Section for ${i.name}`} value={i.toSectionId || ''} onChange={(e) => upd(i.enrolmentId, { toSectionId: e.target.value })} placeholder="Choose section" options={sectionsFor(i).map((x) => ({ value: x.id, label: `${x.className} ${x.name} (${x.yearName}) · ${x.planned}/${x.capacity} · ${x.classTeacher ? `class teacher ${x.classTeacher}` : 'no class teacher yet'}` }))} /> : <span className="muted">{i.action === 'hold' ? where(i) : '—'}</span>) },
          { label: '', render: (i) => <>{i.warnings?.map((w) => <Badge key={w} tone="red">{w}</Badge>)}{i.notices?.map((w) => <Badge key={w} tone="amber">{w}</Badge>)}</> }]} /></Card>
        {lacking.length > 0 && (
          <Card title="The next session is not fully set up for these classes">
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {lacking.map((r) => <li key={r.classId}><b>{r.className}</b>: {[r.noSubjects && 'no subjects yet', r.noClassTeacher.length > 0 && `no class teacher in ${r.noClassTeacher.join(', ')}`, ...r.noTeacher.map((x) => `no ${x.subject} teacher in ${x.sections.join(', ')}`)].filter(Boolean).join('; ')}</li>)}
            </ul>
            <label className="row" style={{ marginTop: 10 }}><input type="checkbox" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} /> Move anyway: I will assign these teachers on <Link to={`/admin/class-structure?year=${toId}`}>Subjects and teachers</Link></label>
          </Card>
        )}
        <Card><div className="stack-sm">
          <p style={{ margin: 0 }}>When you confirm, <b>every class moves together</b>: {plan.toYear.name} becomes the current session and {plan.fromYear.name} is closed as read-only history. Nothing is deleted; each student keeps their {plan.fromYear.name} record, marks and attendance.</p>
          <div className="row"><div className="grow" /><ConfirmButton variant="primary" disabled={problems > 0 || busy || (lacking.length > 0 && !anyway)} message={`Move the whole school (${items.length} students) from ${plan.fromYear.name} to ${plan.toYear.name}? ${plan.fromYear.name} will be closed.`} onConfirm={commit}>Move everyone to {plan.toYear.name}</ConfirmButton></div>
          {problems > 0 && <p className="small muted" style={{ margin: 0 }}>{problems} students going up or repeating still need a section. Choose it in the table above.</p>}
        </div></Card></>)}
    </div>
  );
}

// ───────────── Bulk import (data dumping) ─────────────
const TEMPLATES = {
  students: { cols: ['name', 'dob', 'gender', 'className', 'section', 'admissionNo', 'rollNo', 'admissionDate', 'phone', 'address', 'house', 'guardianName', 'guardianRelationship', 'guardianPhone', 'guardianEmail'], sample: { name: 'Asha Verma', dob: '2013-04-21', gender: 'female', className: 'Class 8', section: 'A', admissionNo: 'A1001', guardianName: 'Ravi Verma', guardianRelationship: 'Father', guardianPhone: '9876543210', guardianEmail: 'ravi.verma@example.com' } },
  teachers: { cols: ['name', 'employeeId', 'email', 'phone', 'dob', 'designation', 'qualification', 'joiningDate', 'subjects'], sample: { name: 'Neha Iyer', employeeId: 'T100', email: 'neha@school.org', phone: '9876543210', dob: '1988-06-15', subjects: 'Mathematics;Science' } },
};

export function Import() {
  const [entity, setEntity] = useState('students');
  const [rows, setRows] = useState(null); const [report, setReport] = useState(null); const [result, setResult] = useState(null);
  const [skipInvalid, setSkipInvalid] = useState(true);
  const [run, busy] = useAction();
  const file = useRef();
  const batches = useApi('/api/school/imports');
  const T = TEMPLATES[entity];
  const reset = () => { setRows(null); setReport(null); setResult(null); if (file.current) file.current.value = ''; };
  const onFile = async (e) => { const f = e.target.files[0]; if (!f) return; const parsed = parseCsv(await f.text()); setRows(parsed); setReport(null); setResult(null); await check(parsed); };
  const check = async (data) => { const r = await run(() => post(`/api/school/imports/${entity}`, { rows: data, dryRun: true })); if (r) setReport(r); };
  const commit = async () => {
    const r = await run(() => post(`/api/school/imports/${entity}`, { rows, dryRun: false, skipInvalid }), (x) => (x.committed ? `${x.created} record(s) imported` : 'Nothing imported — fix the rows first'));
    if (r?.committed) { setResult(r); batches.reload(); }
  };
  return (
    <div className="stack">
      <PageHeader title="Data import" subtitle="Load existing school data from a CSV file. Always checked first; nothing is saved until you confirm." />
      <Tabs tabs={[['students', 'Students'], ['teachers', 'Teachers']]} value={entity} onChange={(e) => { setEntity(e); reset(); }} />
      <Card title="1. Get the template, fill it, upload it" action={<Button size="sm" onClick={() => saveText(`${entity}-template.csv`, toCsvText([T.sample], T.cols))}>Download CSV template</Button>}>
        <p className="small muted">{entity === 'students' ? 'Class and section names must match the current academic year exactly (e.g. "Class 8" and "A"). Dates are YYYY-MM-DD. Admission numbers are generated if blank.' : 'Subjects: names separated by ; (e.g. Mathematics;English) — new subjects are created automatically. If an email is given it becomes the login id.'}</p>
        <input ref={file} type="file" accept=".csv,text/csv" onChange={onFile} aria-label="CSV file" />
      </Card>
      {busy && !report && <Spinner kind="datatable" />}
      {report && !result && (<Card title="2. Check results">
        <div className="row wrap"><Badge tone="green">{report.valid} valid</Badge><Badge tone={report.invalid ? 'red' : ''}>{report.invalid} with problems</Badge><span className="muted small">of {report.total} rows</span></div>
        {report.report.filter((r) => !r.ok).length > 0 && <div className="scroll-y" style={{ marginTop: 12 }}><DataTable rows={report.report.filter((r) => !r.ok)} rowKey="row" columns={[{ label: 'Row', key: 'row' }, { label: 'Name', key: 'name' }, { label: 'Problems', render: (r) => r.errors.join(' · ') }]} /></div>}
        <div className="row" style={{ marginTop: 14 }}><label className="row"><input type="checkbox" checked={skipInvalid} onChange={(e) => setSkipInvalid(e.target.checked)} /> Import the valid rows and skip the rest</label><div className="grow" />
          <Button onClick={reset}>Cancel</Button><Button variant="primary" loading={busy} disabled={!report.valid || (report.invalid > 0 && !skipInvalid)} onClick={commit}>Import {report.valid} record(s)</Button></div></Card>)}
      {result && (<Card title="Import complete">
        <div className="alert ok">{result.created} created · {result.skipped} skipped. Download the temporary logins now — they are not shown again.</div>
        <div className="row" style={{ marginTop: 12 }}><Button variant="primary" onClick={() => saveText(`${entity}-logins.csv`, toCsvText(result.credentials, Object.keys(result.credentials[0] || {})))} disabled={!result.credentials.length}>Download logins (CSV)</Button><Button onClick={reset}>Import another file</Button></div></Card>)}
      <Card title="Previous imports" flush><Async skeleton="datatable" state={batches} empty={<div className="empty">No imports yet</div>}>{(rows) => <DataTable rows={rows} columns={[{ label: 'When', render: (b) => fmtDateTime(b.createdAt) }, { label: 'Type', render: (b) => label(b.entity) }, { label: 'Created', key: 'created' }, { label: 'Skipped', key: 'skipped' }, { label: 'By', render: (b) => (b.actingAsSuperAdmin ? <Badge tone="amber">Super Admin</Badge> : 'School admin') }, { label: 'Status', render: (b) => <Badge tone={b.status === 'committed' ? 'green' : ''}>{label(b.status)}</Badge> },
        { label: '', render: (b) => b.status === 'committed' && <ConfirmButton size="sm" variant="danger" message="Roll back this import? Records that already have attendance or marks are kept." onConfirm={async () => { const r = await run(() => post(`/api/school/imports/${b._id}/rollback`), (x) => `${x.removed} removed${x.kept.length ? `, ${x.kept.length} kept (have records)` : ''}`); if (r) batches.reload(); }}>Roll back</ConfirmButton> }]} />}</Async></Card>
    </div>
  );
}

// ───────────── Reports ─────────────
export function Reports() {
  const rep = useApi('/api/school/reports/summary');
  const merged = useMemo(() => (rep.data ? rep.data.strength.map((s, i) => ({ name: `${s.className?.replace('Class ', '')}-${s.section}`, students: s.students, attendance: rep.data.attendance[i]?.percentage })) : []), [rep.data]);
  return (
    <div className="stack">
      <PageHeader title="Reports and exports" subtitle="Take any list out of the school as a spreadsheet, narrowed to the class, people and dates you need. Exports contain exactly what you are allowed to see on screen." />
      <ExportCentre />
      <Async skeleton="datatable" state={rep}>{(r) => (<>
        <div className="grid g2">
          <Card title="Class strength"><BarsChart data={merged} x="name" bars={[{ key: 'students', name: 'Students' }]} /></Card>
          <Card title="Attendance by section (year to date)"><BarsChart data={merged.filter((m) => m.attendance != null)} x="name" bars={[{ key: 'attendance', name: 'Attendance %', color: 'rgb(var(--c-success))' }]} domain={[0, 100]} unit="%" /></Card>
        </div>
        <Card title="Result averages" flush><DataTable rows={r.results} rowKey="exam" empty="No published results yet" columns={[{ label: 'Class', key: 'className' }, { label: 'Exam', key: 'exam' }, { label: 'Students', key: 'students' }, { label: 'Average %', key: 'average' }]} /></Card></>)}</Async>
    </div>
  );
}

// ───────────── Audit ─────────────
export function Audit() {
  return (
    <div className="stack">
      <PageHeader title="Audit log" subtitle="Who did what, and when. Includes actions taken by the platform administrator on your behalf. It opens on today: change the days, or narrow it by person, role, kind of action or words." />
      <AuditLog base="/api/school" />
    </div>
  );
}
