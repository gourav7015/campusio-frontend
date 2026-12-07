import { defaultMax } from '../utils/limits.js';
import { cloneElement, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Copy, Inbox, Lock } from 'lucide-react';
import { ErrorScreen, isConnectionProblem } from '../design/ErrorScreen';
import { isOffline } from '../api/client.js';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, EmptyState, Pagination, SkeletonScene, ToastProvider, useToast, useDialogs } from '../design/ui';

// Toasts, dialogs and empty states now come from the design system; the screens built earlier keep their imports.
export { ToastProvider, useToast };

export const cls = (...a) => a.filter(Boolean).join(' ');

export function Button({ variant, size, className, loading, children, ...p }) {
  return <button className={cls('btn', variant, size, className)} disabled={p.disabled || loading} {...p}>{loading && <span className="sk-dots" aria-hidden><i /><i /><i /></span>}{children}</button>;
}
export const Card = ({ title, action, children, className, flush }) => (
  <section className={cls('card', className)}>
    {(title || action) && <div className="card-h"><h3>{title}</h3>{action}</div>}
    <div className={flush ? '' : 'card-b'}>{children}</div>
  </section>
);
export const Stat = ({ value, label, sub, tone }) => (
  <div className={cls('card stat', tone && `tone-${tone}`)}><div className="v">{value ?? '—'}</div><div className="l">{label}</div>{sub && <div className="s">{sub}</div>}</div>
);
export const Badge = ({ tone, children }) => <span className={cls('badge', tone)}>{children}</span>;
export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="page-h"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{actions && <div className="row wrap">{actions}</div>}</div>
);
/** The loading screen: shapes drawn like the page they stand in for (see design/ui/skeleton.tsx). `kind` picks the shape. */
export const Spinner = ({ kind = 'list' }) => <SkeletonScene kind={kind} />;
export const Empty = ({ title, children }) => <EmptyState icon={Inbox} title={title} description={children} />;
export const ErrorBox = ({ error, retry }) => error ? (isConnectionProblem(error) ? <ErrorScreen inline error={error} onRetry={retry} /> : error.status === 403 ? <EmptyState icon={Lock} title="You do not have access to this" description={error.message || 'Ask your school admin if you need it.'} /> : <div className="alert" role="alert">{error.message || String(error)} {retry && <button className="btn sm" onClick={retry}>Retry</button>}</div>) : null;

/** Once a skeleton has had time to appear (0.2 s), keep it up until it has been seen for about a third of a second, so a quick answer never makes it flash. */
function useSkeletonHold(waiting) {
  const since = useRef(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (waiting) { if (!since.current) since.current = Date.now(); return undefined; }
    if (!since.current) return undefined;
    const spent = Date.now() - since.current; since.current = 0;
    if (spent <= 200 || spent >= 550) return undefined; // not yet visible, or seen long enough
    setHeld(true);
    const t = setTimeout(() => setHeld(false), 550 - spent);
    return () => clearTimeout(t);
  }, [waiting]);
  return held;
}

/** Render loading / error / content for a useApi result. `skeleton` is the shape shown while loading (see design/ui/skeleton.tsx: list is the default; table, datatable, stats, cards, profile, facts, form, roster, chart, calendar, report, document).
 *  When the screen was asked something different (another date, class or tab) the old answer is not shown as if it were the new one: the skeleton shows until the new answer arrives. `keep` opts out, for a screen whose own controls sit inside it. */
export function Async({ state, children, empty, skeleton = 'list', keep = false }) {
  const waiting = (state.loading && !state.data) || (!keep && !!state.stale && state.data != null);
  const held = useSkeletonHold(waiting);
  if (waiting || held) return <Spinner kind={skeleton} />;
  if (state.error) return <ErrorBox error={state.error} retry={state.reload} />;
  if (state.data == null) return null;
  if (empty && Array.isArray(state.data) && !state.data.length) return empty;
  return children(state.data);
}

/** Label + control. The label is tied to the control with htmlFor, so its accessible name is just the label text. */
/** `err` is what is wrong with this field right now: shown in red under it, and the field is marked invalid for screen readers. */
export function Field({ label, hint, children, full, err }) {
  const id = useId();
  const note = err || hint;
  const control = isValidElement(children) ? cloneElement(children, { id: children.props.id || id, ...(note ? { 'aria-describedby': `${id}-hint` } : {}), ...(err ? { 'aria-invalid': true } : {}) }) : children;
  return (
    <div className={cls('fw', full && 'full', err && 'bad')}>
      <label className="f" htmlFor={isValidElement(children) ? children.props.id || id : undefined}>{label}</label>
      {control}
      {note && <span className={cls('hint', err && 'err')} id={`${id}-hint`} role={err ? 'alert' : undefined}>{note}</span>}
    </div>
  );
}
export const Input = ({ type, maxLength, ...p }) => <input type={type} maxLength={maxLength ?? defaultMax(type)} {...p} />; // every text box has a ceiling unless the form sets one
export const Select = ({ options = [], placeholder, ...p }) => (
  <select {...p}>{placeholder !== undefined && <option value="">{placeholder}</option>}{options.map((o) => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}</select>
);

export function Tabs({ tabs, value, onChange }) {
  return <div className="tabs" role="tablist">{tabs.map((t) => { const [id, label] = Array.isArray(t) ? t : [t.id, t.label]; return <button key={id} role="tab" aria-selected={value === id} className={value === id ? 'active' : ''} onClick={() => onChange(id)}>{label}</button>; })}</div>;
}

/**
 * A dialog. If the main button of its footer is greyed out and someone presses it anyway, they are told why instead of nothing happening:
 * the fields that are still empty are named (a field whose label says "optional" is not counted).
 */
export function Modal({ title, onClose, children, footer, wide }) {
  const toast = useToast();
  const body = useRef(null); const foot = useRef(null);
  const explain = (e) => {
    const btn = foot.current?.querySelector('button.primary:disabled');
    if (!btn || btn.querySelector('.sk-dots')) return; // a button that is busy is not blocked: it is working
    const r = btn.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    const empty = [...(body.current?.querySelectorAll('.fw') || [])].filter((f) => {
      const label = f.querySelector('label.f')?.textContent || '';
      if (/optional/i.test(label)) return false;
      const c = f.querySelector('select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file])');
      return c && !String(c.value || '').trim();
    }).map((f) => (f.querySelector('label.f')?.textContent || '').replace(/\s*\(.*?\)\s*$/, '').trim()).filter(Boolean);
    toast(empty.length ? `Still needed: ${empty.slice(0, 5).join(', ')}${empty.length > 5 ? ' and more' : ''}` : 'This cannot be saved yet. Check what you entered: a value may be too long, too short or out of range.', 'error');
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide={wide} aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div ref={body} className="contents"><DialogBody>{children}</DialogBody></div>
        {footer && <div ref={foot} className="contents" onClick={explain}><DialogFooter>{footer}</DialogFooter></div>}
      </DialogContent>
    </Dialog>
  );
}

/** Run an async action with toast feedback and a busy flag. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, success) => {
    setBusy(true);
    try { const r = await fn(); if (success) toast(typeof success === 'function' ? success(r) : success); return r; }
    catch (e) { toast(e.message || 'Something went wrong', isOffline(e) ? 'offline' : 'error'); return undefined; }
    finally { setBusy(false); }
  }, [toast]);
  return [run, busy];
}

export function ConfirmButton({ children, message, onConfirm, confirmLabel, ...p }) {
  const { confirm } = useDialogs();
  return <Button {...p} onClick={async () => { if (await confirm(message, { danger: p.variant === 'danger', confirmLabel, title: typeof children === 'string' ? children : undefined })) onConfirm(); }}>{children}</Button>;
}

/** Columns with a `key` (or a `sort` function: value of a row, or a comparator of two rows) sort when their header is clicked. */
/** `pageSize` (optional) shows that many rows at a time with Previous / Next under the table; sorting still covers every row. */
export function DataTable({ columns, rows, onRowClick, empty = 'Nothing to show yet', rowKey = '_id', rowClassName, pageSize, compact }) {
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(0);
  const count = rows?.length ?? 0;
  const [seen, setSeen] = useState(count);
  if (seen !== count) { setSeen(count); setPage(0); } // a new set of rows starts again at page one
  const sorted = useMemo(() => {
    if (!sort || !rows) return rows;
    const col = columns[sort.ci];
    // `sort` is either a function giving the value to sort by (one argument) or a comparator of two rows (two arguments)
    if (col.sort && col.sort.length >= 2) { const by = [...rows].sort(col.sort); return sort.dir === 'desc' ? by.reverse() : by; }
    const val = (r) => (col.sort ? col.sort(r) : r[col.key]);
    const out = [...rows].sort((x, y) => {
      const a = val(x); const b = val(y);
      if (a == null && b == null) return 0; if (a == null) return 1; if (b == null) return -1;
      return typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
    });
    return sort.dir === 'desc' ? out.reverse() : out;
  }, [rows, sort, columns]);
  if (!rows?.length) return <Empty title={empty} />;
  const toggle = (ci) => { setSort((s) => (s?.ci === ci ? (s.dir === 'asc' ? { ci, dir: 'desc' } : null) : { ci, dir: 'asc' })); setPage(0); };
  const pages = pageSize ? Math.ceil(sorted.length / pageSize) : 1;
  const at = Math.min(page, pages - 1);
  const shown = pageSize ? sorted.slice(at * pageSize, (at + 1) * pageSize) : sorted;
  return (
    <><div className={`table-wrap${compact ? ' compact' : ''}`}><table>
      <thead><tr>{columns.map((c, ci) => {
        const sortable = !!(c.key || c.sort); const on = sort?.ci === ci;
        return (
          <th key={`${ci}-${c.label}`} className={c.right ? 'right' : ''} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
            {sortable ? (
              <button type="button" onClick={() => toggle(ci)} style={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }} title="Sort">
                {c.label}{on ? (sort.dir === 'asc' ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />) : <ArrowUpDown size={13} style={{ opacity: .35 }} aria-hidden />}
              </button>
            ) : c.label}
          </th>
        );
      })}</tr></thead>
      <tbody>{shown.map((r, i) => (
        <tr key={`${(typeof rowKey === 'function' ? rowKey(r) : r[rowKey]) ?? ''}:${i}`} className={`${onRowClick ? 'clickable' : ''} ${rowClassName?.(r) || ''}`.trim()} onClick={onRowClick ? (e) => { if (e.target.closest?.('button, a, input, select, textarea, label, [role="button"], [role="menu"], [role="menuitem"], [role="dialog"]')) return; onRowClick(r); } : undefined}>
          {columns.map((c, ci) => <td key={`${ci}-${c.label}`} className={c.right ? 'right' : ''}>{c.render ? c.render(r) : r[c.key]}</td>)}
        </tr>))}</tbody>
    </table></div>{pageSize && sorted.length > pageSize && <Pagination page={at} pageCount={pages} total={sorted.length} pageSize={pageSize} onPage={setPage} />}</>
  );
}

/** Shows a one-time credential (temporary password) after creating/resetting an account. */
/** Shows a new login id and password. It is keyed by the password so each one starts fresh (copied / warned are not carried over from the last one). */
export function CredentialsModal(props) { return <CredentialsDialog key={props.creds?.temporaryPassword || 'none'} {...props} />; }
function CredentialsDialog({ creds, onClose, title = 'Account created' }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false); const [warned, setWarned] = useState(false); const [done, setDone] = useState('');
  if (!creds) return null;
  const text = `Login id: ${creds.loginId}\nTemporary password: ${creds.temporaryPassword}`;
  const copy = async (what, value, message = 'Copied to the clipboard') => {
    try { await navigator.clipboard.writeText(value); if (what !== 'loginId') setCopied(true); setDone(what); toast(message); setTimeout(() => { setCopied(false); setDone(''); }, 2000); }
    catch { toast('Could not copy. Select the text and copy it by hand.', 'error'); }
  };
  // a small copy icon right after a value; it becomes a tick for a moment once copied
  const icon = (what, value, l, message) => (
    <button type="button" className="ml-2 inline-grid size-7 place-items-center rounded-md align-middle text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={l} title={l} onClick={() => copy(what, value, message)}>
      {done === what ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
  return (
    <Modal title={title} onClose={onClose} footer={<><Button onClick={() => copy('both', text)} aria-live="polite">{copied ? 'Copied' : 'Copy both'}</Button><Button variant="primary" onClick={() => { if (!copied && !warned) { setWarned(true); return; } onClose(); }}>{warned && !copied ? 'Close anyway' : 'Done'}</Button></>}>
      {warned && !copied && <div className="alert danger" role="alert">You have not copied the password. It cannot be shown again (you can make a new one with Reset password). Copy the password first (the icon beside it, or Copy both), or Close anyway.</div>}
      <div className="alert info">Share these details securely. The password is shown only once. It is a starting password: the person chooses their own at first sign-in.</div>
      {creds.emailedTo && <div className="alert ok" role="status">The login id and temporary password were also emailed to {creds.emailedTo}.</div>}
      {creds.emailNote === 'no_address' && <div className="alert" role="status">There is no email address on record for the person who holds this login, so nothing was emailed. Share the details yourself.</div>}
      {creds.emailNote === 'mail_off' && <div className="alert" role="status">Email is not set up on the server yet, so nothing was emailed. Share the details yourself.</div>}
      <dl className="kv" style={{ marginTop: 14 }}>
        <dt>Login id</dt><dd><b>{creds.loginId}</b>{icon('loginId', creds.loginId, 'Copy login id', 'Login id copied')}</dd>
        <dt>Temporary password</dt><dd><b>{creds.temporaryPassword}</b>{icon('password', creds.temporaryPassword, 'Copy temporary password', 'Password copied')}</dd>
      </dl>
    </Modal>
  );
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  const t = useRef();
  useEffect(() => { clearTimeout(t.current); t.current = setTimeout(() => setV(value), ms); return () => clearTimeout(t.current); }, [value, ms]);
  return v;
}

// ── formatting ──
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const fmtDate = (s, withYear) => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return `${Number(d)} ${MONTHS[Number(m) - 1]}${withYear ? ` ${y}` : ''}`; };
export const fmtDateTime = (s) => (s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const dayName = (n) => DAYS[n] || '';
export const fmtMoney = (n) => (n == null ? '—' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
export const fmtPct = (v) => (v == null ? '—' : `${v}%`);
export const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
export const statusTone = (s) => ({ reversed: 'red', lost: 'red', damaged: 'amber', issued: 'blue', available: 'green', paid: 'green', open: 'amber',  present: 'green', approved: 'green', published: 'green', active: 'green', submitted: 'blue', under_review: 'blue', draft: 'amber', returned: 'red', absent: 'red', rejected: 'red', overdue: 'red', late: 'amber', pending: 'amber', leave: 'blue', due_soon: 'amber', scheduled: 'blue' }[s] || '');
export const label = (s) => String(s ?? '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
