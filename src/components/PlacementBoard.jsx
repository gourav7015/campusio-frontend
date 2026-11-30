import { useMemo, useState } from 'react';
import { useApi } from '../hooks/useApi.js';
import { put } from '../api/client.js';
import { Async, Badge, Button, Card, DataTable, Select, Tabs, useAction } from './ui.jsx';

/**
 * Placement draft for a class that has to choose its next class (Class 10 into the Class 11 streams). The office records what each student chose;
 * it is saved as they go and can be changed for weeks. Nothing moves until the promotion is committed, and nobody is put in a stream on a guess.
 */
const TONE = { undecided: 'red', stream: 'amber', placed: 'green', repeat: 'blue', leaving: '' };
const LABEL = { undecided: 'Not decided', stream: 'Stream chosen, no section', placed: 'Placed', repeat: 'Repeats the class', leaving: 'Leaving the school' };

export default function PlacementBoard({ fromYearId, toYearId, onChanged }) {
  const state = useApi('/api/school/promotions/placement', { fromYearId, toYearId });
  return (
    <Async state={state} skeleton="datatable" keep>{(d) => (
      d.boards.length === 0 ? null : (
        <div className="stack">
          {d.boards.map((b) => <Board key={b.classId} b={b} d={d} fromYearId={fromYearId} toYearId={toYearId} reload={() => { state.reload(); onChanged?.(); }} />)}
        </div>
      )
    )}</Async>
  );
}

function Board({ b, d, fromYearId, toYearId, reload }) {
  const [run, busy] = useAction();
  const [tab, setTab] = useState(b.counts.undecided ? 'undecided' : 'all');
  const [chosen, setChosen] = useState([]);
  const [bulk, setBulk] = useState({ stream: '', sectionId: '' });
  const next = b.streams.map((s) => s.className.replace(/^Class \d+ /, '')).join(', ');
  const shown = useMemo(() => b.students.filter((s) => tab === 'all' || (tab === 'undecided' ? s.decision === 'undecided' || s.decision === 'stream' : s.decision === tab)), [b.students, tab]);
  const save = (entries, ok) => run(async () => { const r = await put('/api/school/promotions/placement', { fromYearId, toYearId, entries }); reload(); return r; }, ok);
  const streamOpts = b.streams.map((s) => ({ value: s.key, label: s.className }));
  const sectionsOf = (key) => (b.streams.find((s) => s.key === key)?.sections || []);
  const secLabel = (s) => `${s.name} · ${s.taken + s.planned}/${s.capacity}${s.taken ? ` (${s.taken} already admitted)` : ''}`;
  const toggle = (id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const choiceValue = (s) => (s.action === 'promote' || (!s.action && s.stream) ? `stream:${s.stream}` : s.action || '');
  const setChoice = (s, v) => {
    if (!v) return save([{ enrolmentId: s.enrolmentId, clear: true }]);
    if (v.startsWith('stream:')) return save([{ enrolmentId: s.enrolmentId, stream: v.slice(7) }]);
    return save([{ enrolmentId: s.enrolmentId, action: v }]);
  };
  const tabs = [['undecided', `To decide (${b.counts.undecided + b.counts.stream})`], ['placed', `Placed (${b.counts.placed})`], ['leaving', `Leaving (${b.counts.leaving})`], ['all', `Everyone (${b.counts.total})`]];
  const bulkSecs = sectionsOf(bulk.stream);
  return (
    <Card title={`${b.className} → next year's class: who chose what`} action={<span className="small muted">{d.fromYear.name} → {d.toYear.name} · saved as you go, nothing moves until you promote</span>}>
      <div className="stack-sm">
        <p className="muted" style={{ margin: 0 }}>Record the stream each student chose ({next}), then the section. A student with no choice is not placed anywhere and cannot be promoted yet. Students from other schools join the same sections through admissions, so the seats below already count them.</p>
        <div className="row wrap" style={{ gap: 8 }}>
          {Object.keys(LABEL).map((k) => <Badge key={k} tone={TONE[k]}>{LABEL[k]}: {b.counts[k]}</Badge>)}
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          {b.streams.map((s) => (
            <Badge key={s.classId} tone={s.sections.length ? '' : 'red'} title={s.sections.length ? '' : `No sections of ${s.className} in ${d.toYear.name} yet`}>
              {s.className.replace(/^Class \d+ /, '')}: {s.sections.length ? s.sections.map((x) => `${x.name} ${x.taken + x.planned}/${x.capacity}`).join(' · ') : 'no sections yet'}
            </Badge>
          ))}
        </div>
        <Tabs tabs={tabs} value={tab} onChange={(t) => { setTab(t); setChosen([]); }} />
        <div className="row wrap" style={{ gap: 8, alignItems: 'end' }}>
          <Button size="sm" onClick={() => setChosen(chosen.length === shown.length ? [] : shown.map((s) => s.enrolmentId))}>{chosen.length === shown.length && shown.length ? 'Select none' : `Select all ${shown.length} shown`}</Button>
          <Select aria-label="Stream for the selected students" value={bulk.stream} onChange={(e) => setBulk({ stream: e.target.value, sectionId: '' })} options={streamOpts} placeholder="Stream" />
          <Select aria-label="Section for the selected students" value={bulk.sectionId} onChange={(e) => setBulk({ ...bulk, sectionId: e.target.value })} options={bulkSecs.map((s) => ({ value: s.id, label: secLabel(s) }))} placeholder={bulk.stream ? 'Section (optional)' : 'Section'} disabled={!bulk.stream} />
          <Button size="sm" variant="primary" loading={busy} disabled={!chosen.length || !bulk.stream} onClick={async () => { const r = await save(chosen.map((id) => ({ enrolmentId: id, stream: bulk.sectionId ? undefined : bulk.stream, toSectionId: bulk.sectionId || undefined })), `${chosen.length} saved`); if (r) setChosen([]); }}>Put {chosen.length || ''} selected in {streamOpts.find((o) => o.value === bulk.stream)?.label || 'a stream'}</Button>
          <Button size="sm" disabled={!chosen.length || busy} onClick={async () => { const r = await save(chosen.map((id) => ({ enrolmentId: id, action: 'retain' })), 'Saved'); if (r) setChosen([]); }}>Repeat {b.className}</Button>
          <Button size="sm" disabled={!chosen.length || busy} onClick={async () => { const r = await save(chosen.map((id) => ({ enrolmentId: id, action: 'transfer_out' })), 'Saved'); if (r) setChosen([]); }}>Leaving the school</Button>
          <Button size="sm" disabled={!chosen.length || busy} onClick={async () => { const r = await save(chosen.map((id) => ({ enrolmentId: id, clear: true })), 'Choice taken back'); if (r) setChosen([]); }}>Take choice back</Button>
        </div>
        <DataTable rows={shown} rowKey="enrolmentId" pageSize={50} empty={tab === 'undecided' ? 'Everyone has a choice recorded' : 'Nobody here'} columns={[
          { label: '', render: (s) => <input type="checkbox" aria-label={`Select ${s.name}`} checked={chosen.includes(s.enrolmentId)} onChange={() => toggle(s.enrolmentId)} /> },
          { label: 'Student', sort: (s) => s.name, render: (s) => <><b>{s.name}</b><div className="small muted">{s.admissionNo} · {b.className} {s.fromSection}</div></> },
          { label: 'Last result', sort: (s) => s.lastResult?.percentage ?? -1, render: (s) => (s.lastResult ? <span title={s.lastResult.exam}>{Math.round(s.lastResult.percentage)}%<div className="small muted">{s.lastResult.exam}</div></span> : <span className="muted">—</span>) },
          { label: 'Chose', sort: (s) => s.decision, render: (s) => <Select aria-label={`What ${s.name} chose`} value={choiceValue(s)} onChange={(e) => setChoice(s, e.target.value)} placeholder="Not decided" options={[...streamOpts.map((o) => ({ value: `stream:${o.value}`, label: o.label })), { value: 'retain', label: `Repeats ${b.className}` }, { value: 'transfer_out', label: 'Leaving: transferred out' }, { value: 'withdraw', label: 'Leaving: withdrawn' }]} /> },
          { label: 'Section', render: (s) => (s.stream && (s.action === 'promote' || !s.action) ? <Select aria-label={`Section for ${s.name}`} value={s.toSectionId || ''} onChange={(e) => save([{ enrolmentId: s.enrolmentId, toSectionId: e.target.value }])} placeholder="Choose section" options={sectionsOf(s.stream).map((x) => ({ value: x.id, label: secLabel(x) }))} /> : <span className="muted">—</span>) },
          { label: 'Status', sort: (s) => s.decision, render: (s) => <Badge tone={TONE[s.decision]}>{LABEL[s.decision]}</Badge> },
        ]} />
      </div>
    </Card>
  );
}
