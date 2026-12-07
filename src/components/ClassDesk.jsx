import { useMemo, useState } from 'react';
import { useApi } from '../hooks/useApi.js';
import { patch, post, put } from '../api/client.js';
import FormModal from './FormModal.jsx';
import { Async, Badge, Button, Card, CredentialsModal, DataTable, Empty, Field, Input, Select, useAction, fmtDate } from './ui.jsx';
import ResetPasswordButton from './ResetPassword.jsx';
import { useDialogs } from '../design/ui';

/**
 * The class desk: the everyday class work that belongs to the class teacher, so the office is not needed for it. For one section:
 *  - how the class is numbered (roll numbers by name, admission number, last result, or order of joining), and numbering it;
 *  - each student's sign-in: switch it off or on, or give a new password;
 *  - moving the ticked students to another section of the same class.
 * The class teacher uses it for his own class; the School Admin uses it for any section (`base` says which API).
 * Buttons are never greyed out without a reason: a press that cannot work says what is missing.
 */
export const TEACHER_DESK = '/api/teacher/class-desk';
export const ADMIN_DESK = '/api/school/students/class-desk';

export default function ClassDesk({ base, sectionId }) {
  const q = useApi(`${base}/${sectionId}`);
  const [creds, setCreds] = useState(null);
  return (
    <div className="stack">
      <Async skeleton="datatable" keep state={q}>{(d) => <Desk key={sectionId} d={d} base={base} sectionId={sectionId} reload={q.reload} setCreds={setCreds} />}</Async>
      <CredentialsModal creds={creds} onClose={() => setCreds(null)} title="New password" />
    </div>
  );
}

function Desk({ d, base, sectionId, reload, setCreds }) {
  const dlg = useDialogs();
  const [run, busy] = useAction();
  const [order, setOrder] = useState(d.section.rollOrder);
  const [chosen, setChosen] = useState([]);
  const [to, setTo] = useState(''); const [reason, setReason] = useState('');
  const [problems, setProblems] = useState([]);
  const [result, setResult] = useState(null);
  const [edit, setEdit] = useState(null); // the student whose details are being corrected
  const orderLabel = (v) => d.rollOrders.find((o) => o.value === v)?.label || v;
  const toggle = (id) => { setProblems([]); setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id])); };
  const all = d.students.map((s) => s.id);

  const number = async () => {
    if (order !== 'join' && !(await dlg.confirm(`Number ${d.section.className} ${d.section.name} by ${orderLabel(order).toLowerCase()}? Every student's roll number is set again in that order. A student who joins later is numbered the same way.`, { title: 'Roll numbers', confirmLabel: 'Number the class' }))) return;
    const r = await run(() => put(`${base}/${sectionId}/roll-order`, { rollOrder: order }), (x) => (order === 'join' ? 'Saved: numbers stay as they are, newcomers take the next one' : x.changed ? `${x.changed} roll numbers changed` : 'Roll numbers were already in that order'));
    if (r) reload();
  };

  const move = async () => {
    const p = [];
    if (!chosen.length) p.push('Tick the students to move');
    if (!to) p.push('Choose the section they go to');
    if (reason.trim().length < 3) p.push('Give a reason of at least 3 characters');
    const target = d.moveTo.find((m) => m.id === to);
    if (target && chosen.length > target.capacity - target.taken) p.push(`Section ${target.name} has only ${Math.max(target.capacity - target.taken, 0)} free seat${target.capacity - target.taken === 1 ? '' : 's'}, and you ticked ${chosen.length}`);
    setProblems(p);
    if (p.length) return;
    const r = await run(() => post(`${base}/${sectionId}/move`, { studentIds: chosen, toSectionId: to, reason: reason.trim() }));
    if (r) { setResult(r); setChosen([]); setReason(''); reload(); }
  };

  const setLogin = async (s, enabled) => {
    const ok = await dlg.confirm(enabled ? `Switch ${s.name}'s sign-in back on?` : `Switch off ${s.name}'s sign-in? ${s.name} is signed out at once and cannot sign in until you switch it on again. Records and attendance are not touched.`, { danger: !enabled, title: enabled ? 'Switch on sign-in' : 'Switch off sign-in', confirmLabel: enabled ? 'Switch on' : 'Switch off' });
    if (!ok) return;
    const r = await run(() => post(`${base}/${sectionId}/students/${s.id}/login`, { enabled }), enabled ? `${s.name} can sign in again` : `${s.name}'s sign-in is off`);
    if (r) reload();
  };

  const rows = useMemo(() => d.students, [d.students]);
  return (
    <div className="stack">
      <Card title="Roll numbers" action={<span className="small muted">Now: {orderLabel(d.section.rollOrder)}</span>}>
        <div className="row wrap" style={{ gap: 12, alignItems: 'end' }}>
          <Field label="Number this class by" hint="A student who joins later is numbered the same way, so the order always holds.">
            <Select aria-label="Number this class by" value={order} onChange={(e) => setOrder(e.target.value)} options={d.rollOrders} />
          </Field>
          <Button variant="primary" loading={busy} onClick={number}>{order === 'join' ? 'Save' : 'Number the class now'}</Button>
        </div>
      </Card>

      <Card title={`Students of ${d.section.className} ${d.section.name} (${d.students.length})`} flush>
        <div className="card-b stack-sm">
          <div className="row wrap" style={{ gap: 8, alignItems: 'end' }}>
            <Button size="sm" onClick={() => { setProblems([]); setChosen(chosen.length === all.length ? [] : all); }}>{chosen.length === all.length && all.length ? 'Select none' : 'Select all'}</Button>
            <Field label="Move the ticked students to"><Select aria-label="Section to move to" value={to} onChange={(e) => { setProblems([]); setTo(e.target.value); }} placeholder={d.moveTo.length ? 'Choose a section' : 'No other section of this class'}
              options={d.moveTo.map((m) => ({ value: m.id, label: `${m.className} ${m.name} · ${m.taken}/${m.capacity} seats used` }))} /></Field>
            <Field label="Reason"><Input aria-label="Reason for the move" value={reason} maxLength={200} onChange={(e) => { setProblems([]); setReason(e.target.value); }} placeholder="e.g. balancing the two sections" /></Field>
            <Button variant="primary" loading={busy} onClick={move}>{chosen.length ? `Move ${chosen.length} student${chosen.length === 1 ? '' : 's'}` : 'Move students'}</Button>
          </div>
          {problems.length > 0 && <div className="alert" role="alert"><b>The move cannot be made yet:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
          {result && (
            <div className={result.failed.length ? 'alert' : 'alert ok'} role="status">
              {result.done} of {result.requested} student{result.requested === 1 ? '' : 's'} moved from {d.section.name} to {result.to}. Their earlier attendance, marks and records stay with {result.from}.
              {result.failed.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{result.failed.map((f) => <li key={f.studentId}>{f.name || 'A student'}: {f.error}</li>)}</ul>}
            </div>
          )}
        </div>
        <DataTable rows={rows} rowKey="id" pageSize={50} empty="No students in this class" columns={[
          { label: '', render: (s) => <input type="checkbox" aria-label={`Select ${s.name}`} checked={chosen.includes(s.id)} onChange={() => toggle(s.id)} /> },
          { label: 'Roll', sort: (s) => s.rollNo ?? 1e9, render: (s) => s.rollNo ?? '—' },
          { label: 'Student', sort: (s) => s.name, render: (s) => <><b>{s.name}</b><div className="small muted">{s.admissionNo}</div></> },
          { label: 'Sign-in', render: (s) => (s.loginId ? <><Badge tone={s.loginActive ? 'green' : 'red'}>{s.loginActive ? 'On' : 'Switched off'}</Badge><div className="small muted">{s.lastLoginAt ? `Last in ${fmtDate(s.lastLoginAt, true)}` : 'Never signed in'}{s.mustChangePassword ? ' · has not chosen a password' : ''}</div></> : <span className="muted">No sign-in</span>) },
          { label: '', render: (s) => (s.loginId ? (
            <div className="row wrap" style={{ gap: 6 }}>
              <Button size="sm" variant={s.loginActive ? 'danger' : undefined} onClick={() => setLogin(s, !s.loginActive)}>{s.loginActive ? 'Switch off' : 'Switch on'}</Button>
              <ResetPasswordButton url={`${base}/${sectionId}/students/${s.id}/reset-password`} name={s.name} onDone={setCreds} />
            </div>) : null) },
          { label: '', render: (s) => <Button size="sm" onClick={() => setEdit(s)}>Edit details</Button> },
        ]} />
      </Card>
      {!d.students.length && <Empty title="No students in this class yet" />}
      {edit && <EditDetails s={edit} url={`${base}/${sectionId}/students/${edit.id}`} onClose={() => setEdit(null)} onDone={reload} />}
    </div>
  );
}

/**
 * The everyday details the class teacher keeps right: name, gender, phone, email, address, blood group and the main guardian.
 * The date of birth, admission number, house, photo and documents are the office's, and are not offered here.
 */
function EditDetails({ s, url, onClose, onDone }) {
  const d = s.details; const gi = Math.max(d.guardians.findIndex((g) => g.isPrimary), 0); const g = d.guardians[gi] || {};
  return (
    <FormModal wide title={`Edit details of ${s.name}`} initial={{ ...d, gName: g.name, gRel: g.relationship, gPhone: g.phone, gEmail: g.email }} onClose={onClose}
      fields={[
        { name: 'name', label: 'Full name', required: true, minLength: 2, maxLength: 100 },
        { name: 'gender', label: 'Gender', type: 'select', options: [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }] },
        { name: 'phone', label: 'Phone (optional)', type: 'tel', maxLength: 15 }, { name: 'email', label: 'Email (optional)', type: 'email' },
        { name: 'address', label: 'Address (optional)', maxLength: 300, full: true }, { name: 'bloodGroup', label: 'Blood group (optional)', maxLength: 5 },
        { name: 'gName', label: 'Guardian name', required: true, minLength: 2, maxLength: 100 }, { name: 'gRel', label: 'Relationship', required: true, minLength: 2, maxLength: 40 },
        { name: 'gPhone', label: 'Guardian mobile number', type: 'tel', required: true, maxLength: 15 }, { name: 'gEmail', label: 'Guardian email', type: 'email', hint: 'Sign-in codes and password resets go to the guardian or the student email' },
      ]}
      onSubmit={async (v) => {
        const guardians = d.guardians.map((x, i) => (i === gi ? { ...x, name: v.gName, relationship: v.gRel, phone: v.gPhone, email: v.gEmail || '', isPrimary: true } : x));
        await patch(url, { name: v.name, gender: v.gender || '', phone: v.phone || '', email: v.email || '', address: v.address || '', bloodGroup: v.bloodGroup || '', guardians });
        onDone(); return true;
      }}>
      <p className="small muted" style={{ marginTop: 12 }}>The date of birth, admission number, house and documents are changed by the school office.</p>
    </FormModal>
  );
}
