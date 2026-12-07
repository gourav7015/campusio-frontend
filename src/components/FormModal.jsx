import { useState } from 'react';
import { Button, Field, Input, Modal, Select } from './ui.jsx';
import { TEXTAREA_MAX } from '../utils/limits.js';

const EMPTY = ['', undefined, null];

/** Config-driven form in a modal. fields: [{name,label,type,options,required,hint,full,placeholder}] */
export default function FormModal({ title, fields, initial = {}, onSubmit, onClose, submitLabel = 'Save', wide, children }) {
  const [v, setV] = useState(() => Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? (f.type === 'checkbox' ? false : f.type === 'multi' ? [] : f.default ?? '')])));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false); // after one press of the button, every field that is still empty says so
  const [problem, setProblem] = useState(''); // what the server said was wrong, shown here and not only as a passing message
  const set = (n, val) => { setProblem(''); setV((s) => { const f = fields.find((x) => x.name === n); return { ...s, [n]: val, ...Object.fromEntries((f?.clears || []).map((c) => [c, ''])) }; }); }; // a field can clear the ones that depend on it
  const shown = (f) => !f.showIf || f.showIf(v); // a field can appear only when another answer asks for it
  const isEmpty = (f) => f.type !== 'checkbox' && (EMPTY.includes(v[f.name]) || (f.type === 'multi' && !v[f.name].length) || (typeof v[f.name] === 'string' && !v[f.name].trim() && f.type !== 'textarea'));
  const nameOf = (f) => (typeof f.label === 'function' ? f.label(v) : f.label);
  /** Things wrong with what was typed, beyond being empty: a number outside its range, a text too short. */
  const wrong = (f) => {
    const x = v[f.name];
    if (EMPTY.includes(x) || x === '' || !shown(f)) return null;
    if (f.type === 'number') { const n = Number(x); if (!Number.isFinite(n)) return 'Enter a number'; if (f.min !== undefined && n < f.min) return `Must be at least ${f.min}`; if (f.max !== undefined && n > f.max) return `Must be at most ${f.max}`; }
    if (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(String(x).trim())) return 'Enter a valid email address, like name@example.com';
    if (f.type === 'tel' && (!/^[0-9+\-\s()]{7,18}$/.test(String(x).trim()) || String(x).replace(/\D/g, '').length < 7)) return 'Enter a valid phone number (digits only, 7 to 15)';
    if (f.minLength && typeof x === 'string' && x.trim().length < f.minLength) return `Write at least ${f.minLength} characters`;
    return null;
  };
  const errorOf = (f) => (!tried ? null : shown(f) && f.required && isEmpty(f) ? 'This is needed' : wrong(f));
  const submit = async (e) => {
    e?.preventDefault();
    setTried(true);
    const bad = fields.filter((f) => shown(f) && ((f.required && isEmpty(f)) || wrong(f)));
    if (bad.length) { setProblem(`Please check: ${bad.map((f) => nameOf(f)).join(', ')}`); return; }
    const out = {};
    for (const f of fields) {
      if (!shown(f)) continue;
      let val = v[f.name];
      if (typeof val === 'string' && f.type !== 'textarea') val = val.trim();
      if (f.type === 'number' && !EMPTY.includes(val)) val = Number(val);
      if ((EMPTY.includes(val) || (f.type === 'multi' && !val.length)) && !f.keepEmpty) continue;
      out[f.name] = val;
    }
    setBusy(true);
    try { const ok = await onSubmit(out); if (ok !== undefined && ok !== false) onClose(); }
    catch (err) { setProblem(err?.message || 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} wide={wide} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>{submitLabel}</Button></>}>
      <form className="form-grid" onSubmit={submit}>
        {fields.filter(shown).map((f) => (
          <Field key={f.name} label={nameOf(f)} err={errorOf(f)} hint={typeof f.hint === 'function' ? f.hint(v) : f.hint} full={f.full || f.type === 'textarea' || f.type === 'multi'}>
            {f.type === 'select' ? <Select value={v[f.name]} onChange={(e) => set(f.name, e.target.value)} options={(typeof f.options === 'function' ? f.options(v) : f.options) || []} placeholder={f.required ? 'Select…' : '—'} />
              : f.type === 'multi' ? <MultiPick options={f.options || []} value={v[f.name]} onChange={(val) => set(f.name, val)} allLabel={f.allLabel} label={typeof f.label === 'string' ? f.label : undefined} />
              : f.type === 'textarea' ? <textarea rows={3} maxLength={f.maxLength ?? TEXTAREA_MAX} value={v[f.name]} onChange={(e) => set(f.name, e.target.value)} placeholder={f.placeholder} />
              : f.type === 'swatches' ? <div className="row" role="radiogroup" aria-label={typeof f.label === 'string' ? f.label : undefined} style={{ gap: 8, flexWrap: 'wrap' }}>
                {f.choices.map((c) => <button type="button" key={c.value} role="radio" aria-checked={v[f.name] === c.value} disabled={!!c.takenBy} title={c.takenBy ? `Already used by ${c.takenBy}` : undefined} onClick={() => set(f.name, v[f.name] === c.value ? '' : c.value)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, background: 'var(--surface, #fff)', cursor: c.takenBy ? 'not-allowed' : 'pointer', opacity: c.takenBy ? 0.4 : 1, font: 'inherit', border: v[f.name] === c.value ? `2px solid ${c.value}` : '1px solid var(--border, #cbd5e1)' }}>
                  <span aria-hidden style={{ width: 14, height: 14, borderRadius: 7, background: c.value, display: 'inline-block' }} />{c.label}{c.takenBy ? ` · ${c.takenBy}` : ''}</button>)}</div>
              : f.type === 'checkbox' ? <input type="checkbox" checked={!!v[f.name]} onChange={(e) => set(f.name, e.target.checked)} />
              : <Input type={f.type || 'text'} list={f.list} value={v[f.name]} min={f.min} max={f.max} maxLength={f.maxLength} step={f.step} placeholder={f.placeholder} onChange={(e) => set(f.name, e.target.value)} />}
          </Field>
        ))}
        <button type="submit" hidden />
      </form>
      {problem && <div className="alert" role="alert" style={{ marginTop: 12 }}>{problem}</div>}
      {children}
    </Modal>
  );
}

/** Pick one, several or all of a list: tick the ones you want, or use "All" / "Clear". */
function MultiPick({ options, value, onChange, allLabel = 'Select all', label }) {
  const all = options.length > 0 && value.length === options.length;
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : options.map((o) => o.value).filter((x) => x === id || value.includes(x)));
  return (
    <div role="group" aria-label={label}>
      <div className="row" style={{ gap: 8, marginBottom: 8, alignItems: 'center' }}>
        <Button size="sm" type="button" variant={all ? 'primary' : undefined} onClick={() => onChange(all ? [] : options.map((o) => o.value))}>{allLabel}</Button>
        {value.length > 0 && <Button size="sm" type="button" onClick={() => onChange([])}>Clear</Button>}
        <span className="muted small">{value.length === 0 ? 'None chosen yet' : all ? `All ${options.length} chosen` : `${value.length} of ${options.length} chosen`}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 190, overflowY: 'auto' }}>
        {options.map((o) => {
          const on = value.includes(o.value);
          return <label key={o.value} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, cursor: 'pointer', border: on ? '1.5px solid rgb(var(--c-primary))' : '1px solid var(--border)', background: on ? 'rgb(var(--c-primary-soft))' : 'var(--surface, #fff)', font: 'inherit' }}>
            <input type="checkbox" checked={on} onChange={() => toggle(o.value)} style={{ margin: 0 }} />{o.label}</label>;
        })}
      </div>
    </div>
  );
}
