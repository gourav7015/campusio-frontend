import { useMemo, useState } from 'react';
import { useApi } from '../hooks/useApi.js';
import { put } from '../api/client.js';
import { Async, Badge, Button, Card, DataTable, Select, Tabs, useAction } from './ui.jsx';

/**
 * Where a class has to choose its next class (Class 10 into the Class 11 streams) the office records what each student chose.
 *  - Before the session moves (PlacementBoard): the choices are a saved draft, changed for weeks, and anyone left undecided goes on the waiting list at the move.
 *  - After it moves (WaitingList): those students have no class in the new session yet; choosing a section places them at once, and the row leaves the list.
 * Nobody is ever put in a stream on a guess.
 */
const TONE = { undecided: 'red', stream: 'amber', placed: 'green', repeat: 'blue', leaving: '' };
const LABEL = { undecided: 'Not decided', stream: 'Stream chosen, no section', placed: 'Placed', repeat: 'Repeats the class', leaving: 'Leaving the school' };

export default function PlacementBoard({ fromYearId, toYearId, onChanged }) {
  const state = useApi('/api/school/promotions/placement', { fromYearId, toYearId });
  return (
    <Async state={state} skeleton="datatable" keep>{(d) => (
      d.boards.length === 0 ? null : (
        <div className="stack">
          {d.boards.map((b) => <Board key={b.classId} b={b} d={d} waiting={false} fromYearId={fromYearId} toYearId={toYearId} reload={() => { state.reload(); onChanged?.(); }} />)}
        </div>
      )
    )}</Async>
  );
}

/** Students who had no stream decided when the session moved. Renders nothing when nobody is waiting. */
export function WaitingList({ onChanged }) {
  const state = useApi('/api/school/promotions/holding');
  return (
    <Async state={state} skeleton="datatable" keep>{(d) => (
      d.boards.length === 0 ? null : (
        <div className="stack">
          {d.boards.map((b) => <Board key={b.classId} b={b} d={{ fromYear: d.year, toYear: d.year }} waiting reload={() => { state.reload(); onChanged?.(); }} />)}
        </div>
      )
    )}</Async>
  );
}

function Board({ b, d, waiting, fromYearId, toYearId, reload }) {
  const [run, busy] = useAction();
  const [tab, setTab] = useState(!waiting && !b.counts.undecided ? 'all' : 'undecided');
  const [chosen, setChosen] = useState([]);
  const [bulk, setBulk] = useState({ stream: '', sectionId: '' });
  const next = b.streams.map((s) => s.className.replace(/^Class \d+ /, '')).join(', ');
  const shown = useMemo(() => b.students.filter((s) => tab === 'all' || (tab === 'undecided' ? s.decision === 'undecided' || s.decision === 'stream' : s.decision === tab)), [b.students, tab]);
  const save = (entries, ok) => run(async () => {
    const r = waiting ? await put('/api/school/promotions/holding', { entries }) : await put('/api/school/promotions/placement', { fromYearId, toYearId, entries });
    reload(); return r;
  }, ok);
  const streamOpts = b.streams.map((s) => ({ value: s.key, label: s.className }));
  const sectionsOf = (key) => (b.streams.find((s) => s.key === key)?.sections || []);
  const secLabel = (s) => `${s.name} · ${s.taken + (s.planned || 0)}/${s.capacity}${s.taken ? ` (${s.taken} already there)` : ''}`;
  const toggle = (id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const choiceValue = (s) => (s.action === 'promote' || (!s.action && s.stream) ? `stream:${s.stream}` : s.action || '');
  const setChoice = (s, v) => {
    if (!v) return save([{ enrolmentId: s.enrolmentId, clear: true }]);
    if (v.startsWith('stream:')) return save([{ enrolmentId: s.enrolmentId, stream: v.slice(7) }]);
    return save([{ enrolmentId: s.enrolmentId, action: v }]);
  };
  // after the move, one list of every place a waiting student can go: a stream section, or Class 10 again
  const placeOptions = [...b.streams.flatMap((s) => s.sections.map((x) => ({ value: x.id, label: `${s.className} ${secLabel(x)}` }))), ...(b.repeat?.sections || []).map((x) => ({ value: x.id, label: `Repeats ${b.repeat.className} ${secLabel(x)}` }))];
  const place = (s, sectionId) => (b.repeat?.sections || []).some((x) => x.id === sectionId) ? save([{ enrolmentId: s.enrolmentId, action: 'retain', toSectionId: sectionId }], `${s.name} placed`) : save([{ enrolmentId: s.enrolmentId, toSectionId: sectionId }], `${s.name} placed`);
  const tabs = waiting ? [['undecided', `Waiting (${b.counts.total})`]] : [['undecided', `To decide (${b.counts.undecided + b.counts.stream})`], ['placed', `Placed (${b.counts.placed})`], ['leaving', `Leaving (${b.counts.leaving})`], ['all', `Everyone (${b.counts.total})`]];
  const bulkSecs = sectionsOf(bulk.stream);
  const done = async (r) => { if (r) setChosen([]); };
  return (
    <Card title={waiting ? `Waiting for a stream: ${b.className} students (${b.counts.total})` : `${b.className} → next year's class: who chose what`} action={<span className="small muted">{waiting ? `${d.toYear.name} · placing a student here puts them in the class at once` : `${d.fromYear.name} → ${d.toYear.name} · saved as you go, nothing moves until the whole school moves`}</span>}>
      <div className="stack-sm">
        <p className="muted" style={{ margin: 0 }}>{waiting
          ? `These students have no class in ${d.toYear.name} yet because their stream was not decided when the session moved. Record what each student chose (${next}) and the section: they join that class straight away. Their ${b.className} record, marks and attendance stay in the old session. Anyone who is leaving can be marked here too.`
          : `Record the stream each student chose (${next}), then the section. Anyone who is not decided yet is not put anywhere: when the session moves they wait on a list and you place them afterwards. Students from other schools join the same sections through admissions, so the seats below already count them.`}</p>
        <div className="row wrap" style={{ gap: 8 }}>
          {Object.keys(LABEL).filter((k) => b.counts[k] != null && (!waiting || k === 'undecided' || k === 'stream')).map((k) => <Badge key={k} tone={TONE[k]}>{LABEL[k]}: {b.counts[k]}</Badge>)}
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          {b.streams.map((s) => (
            <Badge key={s.classId} tone={s.sections.length ? '' : 'red'} title={s.sections.length ? '' : `No sections of ${s.className} in ${d.toYear.name} yet`}>
              {s.className.replace(/^Class \d+ /, '')}: {s.sections.length ? s.sections.map((x) => `${x.name} ${x.taken + (x.planned || 0)}/${x.capacity}`).join(' · ') : 'no sections yet'}
            </Badge>
          ))}
        </div>
        {!waiting && <Tabs tabs={tabs} value={tab} onChange={(t) => { setTab(t); setChosen([]); }} />}
        <div className="row wrap" style={{ gap: 8, alignItems: 'end' }}>
          <Button size="sm" onClick={() => setChosen(chosen.length === shown.length ? [] : shown.map((s) => s.enrolmentId))}>{chosen.length === shown.length && shown.length ? 'Select none' : `Select all ${shown.length} shown`}</Button>
          <Select aria-label="Stream for the selected students" value={bulk.stream} onChange={(e) => setBulk({ stream: e.target.value, sectionId: '' })} options={streamOpts} placeholder="Stream" />
          <Select aria-label="Section for the selected students" value={bulk.sectionId} onChange={(e) => setBulk({ ...bulk, sectionId: e.target.value })} options={bulkSecs.map((s) => ({ value: s.id, label: secLabel(s) }))} placeholder={bulk.stream ? 'Section (optional)' : 'Section'} disabled={!bulk.stream} />
          <Button size="sm" variant="primary" loading={busy} disabled={!chosen.length || !bulk.stream} onClick={async () => done(await save(chosen.map((id) => ({ enrolmentId: id, stream: bulk.sectionId ? undefined : bulk.stream, toSectionId: bulk.sectionId || undefined })), `${chosen.length} saved`))}>Put {chosen.length || ''} selected in {streamOpts.find((o) => o.value === bulk.stream)?.label || 'a stream'}</Button>
          {!waiting && <Button size="sm" disabled={!chosen.length || busy} onClick={async () => done(await save(chosen.map((id) => ({ enrolmentId: id, action: 'retain' })), 'Saved'))}>Repeat {b.className}</Button>}
          <Button size="sm" disabled={!chosen.length || busy} onClick={async () => done(await save(chosen.map((id) => ({ enrolmentId: id, action: 'transfer_out' })), 'Saved'))}>Leaving the school</Button>
          <Button size="sm" disabled={!chosen.length || busy} onClick={async () => done(await save(chosen.map((id) => ({ enrolmentId: id, clear: true })), 'Choice taken back'))}>Take choice back</Button>
        </div>
        <DataTable rows={shown} rowKey="enrolmentId" pageSize={50} empty={waiting ? 'Nobody is waiting' : tab === 'undecided' ? 'Everyone has a choice recorded' : 'Nobody here'} columns={[
          { label: '', render: (s) => <input type="checkbox" aria-label={`Select ${s.name}`} checked={chosen.includes(s.enrolmentId)} onChange={() => toggle(s.enrolmentId)} /> },
          { label: 'Student', sort: (s) => s.name, render: (s) => <><b>{s.name}</b><div className="small muted">{s.admissionNo} · {b.className} {s.fromSection}</div></> },
          { label: 'Last result', sort: (s) => s.lastResult?.percentage ?? -1, render: (s) => (s.lastResult ? <span title={s.lastResult.exam}>{Math.round(s.lastResult.percentage)}%<div className="small muted">{s.lastResult.exam}</div></span> : <span className="muted">—</span>) },
          { label: 'Chose', sort: (s) => s.decision, render: (s) => <Select aria-label={`What ${s.name} chose`} value={choiceValue(s)} onChange={(e) => setChoice(s, e.target.value)} placeholder="Not decided" options={[...streamOpts.map((o) => ({ value: `stream:${o.value}`, label: o.label })), ...(waiting ? [] : [{ value: 'retain', label: `Repeats ${b.className}` }]), { value: 'transfer_out', label: 'Leaving: transferred out' }, { value: 'withdraw', label: 'Leaving: withdrawn' }]} /> },
          waiting
            ? { label: 'Place in', render: (s) => <Select aria-label={`Place ${s.name} in`} value="" onChange={(e) => e.target.value && place(s, e.target.value)} placeholder="Choose class and section" options={placeOptions} /> }
            : { label: 'Section', render: (s) => (s.stream && (s.action === 'promote' || !s.action) ? <Select aria-label={`Section for ${s.name}`} value={s.toSectionId || ''} onChange={(e) => save([{ enrolmentId: s.enrolmentId, toSectionId: e.target.value }])} placeholder="Choose section" options={sectionsOf(s.stream).map((x) => ({ value: x.id, label: secLabel(x) }))} /> : <span className="muted">—</span>) },
          ...(waiting ? [] : [{ label: 'Status', sort: (s) => s.decision, render: (s) => <Badge tone={TONE[s.decision]}>{LABEL[s.decision]}</Badge> }]),
        ]} />
      </div>
    </Card>
  );
}
