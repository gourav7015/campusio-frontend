import { useMemo, useState } from 'react';
import { CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Empty, Select, fmtPct } from './ui.jsx';
import { analyse, band, insights } from './performanceData.js';

/** Eight line colours from the design tokens, one per subject; the class average is always the grey dashed line. */
const SERIES = Array.from({ length: 8 }, (_, i) => `rgb(var(--c-s${i + 1}))`);
const colour = (i) => SERIES[i % SERIES.length];
const CLASS_LINE = 'rgb(var(--c-fg-2))';
const axis = { stroke: 'var(--muted)', fontSize: 12, tickLine: false, axisLine: false, tick: { fill: 'var(--muted)' } };
const tipBox = { borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', padding: '10px 12px', fontSize: 13, boxShadow: '0 4px 16px rgb(var(--c-shadow) / .12)' };

/** A change in percentage points. Up is green, down is red; the arrow and the sign carry the meaning, not the colour alone. */
function Change({ v, plain }) {
  if (v == null) return null;
  if (v === 0) return <span className="muted">no change</span>;
  return <span className={v > 0 ? 'pf-up' : 'pf-down'}>{v > 0 ? '▲ +' : '▼ '}{v}{plain ? '' : ' points'}</span>;
}

/** The lowest tick, so a student scoring 55 to 92 sees the lines spread out instead of squashed at the top of a 0 to 100 chart. */
function domainOf(values) {
  const v = values.filter((x) => x != null);
  if (!v.length) return [0, 100];
  return [Math.max(0, Math.floor((Math.min(...v) - 8) / 10) * 10), 100];
}

function Tile({ k, v, unit, s }) {
  return <div className="pf-tile"><span className="pf-k">{k}</span><span className={`pf-v${typeof v === 'string' && !/^[\d.—]+$/.test(v) ? ' txt' : ''}`}>{v}{unit && <small>{unit}</small>}</span><span className="pf-s">{s}</span></div>;
}

function SummaryTiles({ a, me, attendance, rankScope }) {
  const o = a.overall;
  const att = attendance?.length ? Math.round((attendance.reduce((n, m) => n + m.percentage, 0) / attendance.length) * 10) / 10 : null;
  const lastAtt = attendance?.length ? attendance[attendance.length - 1] : null;
  const gap = o.average != null && o.classAverage != null ? Math.round((o.average - o.classAverage) * 10) / 10 : null;
  return (
    <div className="pf-tiles">
      <Tile k={a.whole ? 'Overall, last test' : `Overall, ${a.cur?.name || 'latest test'}`} v={o.latest ?? '—'} unit={o.latest != null ? '%' : ''} s={<>{o.change != null ? <><Change v={o.change} plain /> vs {a.prev?.name}</> : 'First published test'}{o.grade ? ` · Grade ${o.grade}` : ''}</>} />
      <Tile k={`Average of ${o.tests} test${o.tests === 1 ? '' : 's'}`} v={o.average ?? '—'} unit={o.average != null ? '%' : ''} s={o.classAverage != null ? <>Class average {o.classAverage}% · {gap >= 0 ? <span className="pf-up">+{gap}</span> : <span className="pf-down">{gap}</span>}</> : 'Over every published test'} />
      {o.rank != null ? <Tile k={me ? 'Position in section' : `Rank in ${rankScope}`} v={o.rank} unit={` of ${o.takers}`} s={o.rankChange ? (o.rankChange > 0 ? <span className="pf-up">▲ {o.rankChange} place{o.rankChange === 1 ? '' : 's'} up</span> : <span className="pf-down">▼ {-o.rankChange} place{o.rankChange === -1 ? '' : 's'} down</span>) : `in ${a.cur?.name}`} />
        : <Tile k="Tests published" v={o.tests} s="this year" />}
      <Tile k="Strongest subject" v={a.strongest?.subject ?? '—'} s={a.strongest ? <>{a.strongest.latest}%{a.strongest.classAverage != null ? <> · {a.strongest.latest >= a.strongest.classAverage ? <span className="pf-up">+{Math.round((a.strongest.latest - a.strongest.classAverage) * 10) / 10}</span> : <span className="pf-down">{Math.round((a.strongest.latest - a.strongest.classAverage) * 10) / 10}</span>} on class</> : ''}</> : 'Needs a published test'} />
      <Tile k="Needs most attention" v={a.weakest?.subject ?? '—'} s={a.weakest ? <>{a.weakest.latest}%{a.weakest.classAverage != null ? <> · {a.weakest.latest >= a.weakest.classAverage ? <span className="pf-up">+{Math.round((a.weakest.latest - a.weakest.classAverage) * 10) / 10}</span> : <span className="pf-down">{Math.round((a.weakest.latest - a.weakest.classAverage) * 10) / 10}</span>} on class</> : ''}</> : 'Needs two subjects'} />
      {att != null && <Tile k="Attendance" v={lastAtt.percentage} unit="%" s={`${monthName(lastAtt.month)} · year so far ${att}%`} />}
    </div>
  );
}

/** A short name for a test on a small graph: "Unit Test 1" becomes "UT 1", "Class Test 2" "CT 2"; a long name is cut. */
const shortName = (n) => String(n).replace(/^Unit Test /i, 'UT ').replace(/^Class Test /i, 'CT ').replace(/^(.{11}).+$/, '$1…');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (m) => (/^\d{4}-\d{2}$/.test(String(m)) ? `${MON[Number(String(m).slice(5, 7)) - 1]}` : String(m));

/** One tip for the big chart: every subject at that test, highest first, with the marks and the class figure. */
function BigTip({ active, payload, label, me }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const items = payload.filter((p) => p.dataKey !== 'cls' && p.value != null).sort((x, y) => y.value - x.value);
  return (
    <div style={tipBox}>
      <div className="small muted" style={{ marginBottom: 6 }}>{label}</div>
      {items.map((p) => <div key={p.dataKey} style={{ display: 'flex', gap: 10, alignItems: 'baseline', justifyContent: 'space-between' }}><span><i className="pf-dot" style={{ background: p.color }} />{p.name}</span><b>{p.value}%<span className="muted" style={{ fontWeight: 400 }}>{row[`${p.dataKey}__m`] ? ` · ${row[`${p.dataKey}__m`]}` : ''}</span></b></div>)}
      {row.cls != null && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}><span className="muted">{me ? 'Class average' : 'Section average'}</span><b>{row.cls}%</b></div>}
    </div>
  );
}

function BigChart({ a, me, off, setOff }) {
  const { tests, focus } = a;
  const one = focus.length === 1;
  const data = tests.map((t, i) => {
    const r = { name: t.name, cls: one ? focus[0].classValues[i] : t.classAverage };
    for (const s of focus) { r[s.key] = s.values[i]; r[`${s.key}__m`] = s.aligned[i]?.max ? `${s.aligned[i].obtained} / ${s.aligned[i].max}` : null; }
    return r;
  });
  const [lo, hi] = domainOf([...focus.flatMap((s) => s.values), ...data.map((d) => d.cls)]);
  const hasClass = data.some((d) => d.cls != null);
  return (
    <Card title={one ? `${focus[0].subject}, test by test` : 'Every subject, test by test'}>
      <p className="small muted pf-sub">Percentage in each published test{one ? '' : '. Tap a name to hide or show its line'}. Point to a dot to see the marks.</p>
      <div className="pf-chips" role="group" aria-label="Subjects on the graph">
        {focus.map((s) => (
          <button key={s.key} type="button" className={`pf-chip${off.has(s.key) ? ' off' : ''}`} aria-pressed={!off.has(s.key)} onClick={() => setOff((p) => { const n = new Set(p); if (n.has(s.key)) n.delete(s.key); else n.add(s.key); return n; })} disabled={one}>
            <i className="pf-dot" style={{ background: colour(s.colour) }} />{s.subject}{s.latest != null && <b>{s.latest}%</b>}
          </button>
        ))}
        {hasClass && <span className="pf-chip pf-static"><i className="pf-dash" />{one ? 'Class average' : 'Class average overall'}</span>}
      </div>
      <div role="img" aria-label={`Line graph of ${focus.map((s) => s.subject).join(', ')} across ${tests.length} published tests`}>
        <ResponsiveContainer width="100%" height={one ? 300 : 340}>
          <LineChart data={data} margin={{ top: 16, right: 24, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" {...axis} padding={{ left: 24, right: 24 }} /><YAxis domain={[lo, hi]} {...axis} tickFormatter={(v) => `${v}%`} />
            <Tooltip content={<BigTip me={me} />} cursor={{ stroke: 'var(--border)' }} />
            {hasClass && <Line type="monotone" dataKey="cls" name="Class average" stroke={CLASS_LINE} strokeDasharray="5 5" strokeWidth={1.8} dot={false} connectNulls isAnimationActive={false} />}
            {focus.filter((s) => !off.has(s.key)).map((s) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.subject} stroke={colour(s.colour)} strokeWidth={2.4} dot={{ r: 4, strokeWidth: 2, fill: 'rgb(var(--c-surface))' }} activeDot={{ r: 6 }} connectNulls isAnimationActive={false}>
                {one && <LabelList dataKey={s.key} position="top" fill="var(--text)" fontSize={12} formatter={(v) => `${v}`} />}
              </Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** The chosen test, best subject to weakest. The white tick is the class average. */
function RankedCard({ a }) {
  const rows = a.focus.filter((r) => r.latest != null).sort((x, y) => y.latest - x.latest);
  return (
    <Card title={`${a.whole ? 'Last test' : a.cur?.name || 'Latest test'}, subject by subject`}>
      <p className="small muted pf-sub">Best to weakest. The tick is the class average.</p>
      {rows.length ? (
        <div className="pf-rank" role="list">
          {rows.map((r) => (
            <div key={r.key} role="listitem" className="pf-rk">
              <span className="pf-rkn">{r.subject}</span>
              <div className="pf-bar" aria-hidden><i style={{ width: `${Math.min(100, r.latest)}%`, background: colour(r.colour) }} />{r.classAverage != null && <u style={{ left: `${Math.min(100, r.classAverage)}%` }} />}</div>
              <b className="pf-rkv">{r.latest}%</b>
              <span className="pf-rkm small muted">{[r.now.max ? `${r.now.obtained} / ${r.now.max} marks` : null, r.classAverage != null ? `class ${r.classAverage}%` : null, r.change != null ? <Change key="c" v={r.change} plain /> : null].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x]))}</span>
            </div>
          ))}
        </div>
      ) : <p className="muted small">No subject marks for this test.</p>}
    </Card>
  );
}

/** One small line graph for each subject, with every value written on it. */
function MiniGraphs({ a }) {
  return (
    <div>
      <h3 className="pf-h">One graph for each subject</h3>
      <div className="pf-minis">
        {a.focus.map((r) => {
          const data = a.tests.map((t, i) => ({ name: t.name, v: r.values[i], c: r.classValues[i] }));
          const [lo, hi] = domainOf([...r.values, ...r.classValues]);
          const hasClass = r.classValues.some((x) => x != null);
          const g = r.now?.grade;
          return (
            <section key={r.key} className="card pf-mini" aria-label={r.subject}>
              <div className="pf-mt"><b>{r.subject}</b>{g && <span className="muted small">Grade {g}</span>}</div>
              <div className="pf-mbig" style={{ color: colour(r.colour) }}>{r.latest ?? '—'}{r.latest != null && <small>%</small>} <span className="pf-mchg"><Change v={r.change} plain /></span></div>
              <ResponsiveContainer width="100%" height={130}>
                <LineChart data={data} margin={{ top: 18, right: 8, left: 8, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" {...axis} fontSize={11} interval={0} padding={{ left: 22, right: 22 }} tickFormatter={shortName} /><YAxis hide domain={[lo, hi]} />
                  {hasClass && <Line type="monotone" dataKey="c" stroke={CLASS_LINE} strokeDasharray="4 4" strokeWidth={1.6} dot={false} connectNulls isAnimationActive={false} />}
                  <Line type="monotone" dataKey="v" stroke={colour(r.colour)} strokeWidth={2.4} dot={{ r: 3.5, strokeWidth: 2, fill: 'rgb(var(--c-surface))' }} connectNulls isAnimationActive={false}>
                    <LabelList dataKey="v" position="top" fill="var(--text)" fontSize={11} />
                  </Line>
                </LineChart>
              </ResponsiveContainer>
              <div className="pf-mf">
                <span>Marks <b>{r.now?.max ? `${r.now.obtained} / ${r.now.max}` : '—'}</b></span>
                {r.classAverage != null && <span>Class <b>{r.classAverage}%</b></span>}
                <span>Best <b>{r.best ?? '—'}%</b></span>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Overall score in every test against the class, with the position in each. Needs class figures, so it is left out when there are none. */
function OverallCard({ a, me }) {
  const data = a.tests.map((t) => ({ name: t.name, you: t.percentage, cls: t.classAverage }));
  const hasClass = data.some((d) => d.cls != null);
  const [lo, hi] = domainOf(data.flatMap((d) => [d.you, d.cls]));
  return (
    <Card title={hasClass ? 'Overall score against the class' : 'Overall score in every test'}>
      <p className="small muted pf-sub">The average of all subjects in each test{hasClass ? ', with the position in the section' : ''}.</p>
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={data} margin={{ top: 18, right: 24, left: -8, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" {...axis} padding={{ left: 20, right: 20 }} /><YAxis domain={[lo, hi]} {...axis} tickFormatter={(v) => `${v}%`} />
          <Tooltip formatter={(v, n) => [`${v}%`, n]} contentStyle={tipBox} />
          {hasClass && <Line type="monotone" dataKey="cls" name={me ? 'Class average' : 'Section average'} stroke={CLASS_LINE} strokeDasharray="5 5" strokeWidth={1.8} dot={false} connectNulls isAnimationActive={false} />}
          <Line type="monotone" dataKey="you" name={me ? 'You' : 'This student'} stroke="rgb(var(--c-s1))" strokeWidth={2.6} dot={{ r: 4, strokeWidth: 2, fill: 'rgb(var(--c-surface))' }} connectNulls isAnimationActive={false}>
            <LabelList dataKey="you" position="top" fill="var(--text)" fontSize={12} />
          </Line>
        </LineChart>
      </ResponsiveContainer>
      {a.tests.some((t) => t.rank != null) && <div className="pf-chips" style={{ marginTop: 6 }}>{a.tests.map((t) => <span key={t.id} className="pf-chip pf-static">{t.name}<b>{t.rank != null ? `Rank ${t.rank} of ${t.takers}` : '—'}</b></span>)}</div>}
    </Card>
  );
}

const monthLabel = (m) => (/^\d{4}-\d{2}$/.test(String(m)) ? `${MON[Number(String(m).slice(5, 7)) - 1]} ${String(m).slice(0, 4)}` : String(m));

function AttendanceCard({ attendance }) {
  const data = attendance.map((m) => ({ month: monthLabel(m.month), pct: m.percentage }));
  const lowest = data.reduce((m, d) => (m == null || d.pct < m.pct ? d : m), null);
  const avg = Math.round((data.reduce((n, d) => n + d.pct, 0) / data.length) * 10) / 10;
  const [lo, hi] = domainOf(data.map((d) => d.pct));
  return (
    <Card title="Attendance month by month">
      <p className="small muted pf-sub">Share of school days present, from the registers the teachers submitted.</p>
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={data} margin={{ top: 18, right: 24, left: -8, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="month" {...axis} padding={{ left: 20, right: 20 }} /><YAxis domain={[lo, hi]} {...axis} tickFormatter={(v) => `${v}%`} />
          <Tooltip formatter={(v) => [`${v}%`, 'Attendance']} contentStyle={tipBox} />
          <Line type="monotone" dataKey="pct" name="Attendance" stroke="rgb(var(--c-s3))" strokeWidth={2.6} dot={{ r: 4, strokeWidth: 2, fill: 'rgb(var(--c-surface))' }} isAnimationActive={false}><LabelList dataKey="pct" position="top" fill="var(--text)" fontSize={12} /></Line>
        </LineChart>
      </ResponsiveContainer>
      <p className="small muted" style={{ margin: '4px 0 0' }}>Year so far <b>{avg}%</b>{data.length > 1 && lowest.pct < avg ? <> · lowest month <b>{lowest.month}, {lowest.pct}%</b></> : ''}.</p>
    </Card>
  );
}

/** Change in percentage points for every subject, from the test before to the chosen test (or the first test to the last, for the whole year). */
function ChangedCard({ a }) {
  const rows = a.rows.filter((r) => r.change != null).sort((x, y) => y.change - x.change);
  const scale = Math.max(5, ...rows.map((r) => Math.abs(r.change)));
  const year = a.rows.filter((r) => r.firstToLatest != null).sort((x, y) => y.firstToLatest - x.firstToLatest);
  return (
    <Card title={a.prev && a.cur && a.prev !== a.cur ? `What changed: ${a.prev.name} to ${a.cur.name}` : 'What changed since the last test'}>
      {rows.length ? (
        <div className="pf-div" role="list">
          {rows.map((r) => (
            <div key={r.key} className="pf-dr" role="listitem">
              <span>{r.subject}</span>
              <div className="pf-ax" aria-hidden><i className={r.change >= 0 ? 'pos' : 'neg'} style={r.change >= 0 ? { left: '50%', width: `${(r.change / scale) * 50}%` } : { right: '50%', width: `${(-r.change / scale) * 50}%` }} /></div>
              <b className="pf-drv"><Change v={r.change} plain /></b>
            </div>
          ))}
        </div>
      ) : <p className="muted small" style={{ margin: 0 }}>{a.tests.length < 2 ? 'This is the first published test, so there is nothing to compare it with yet. After the next test you will see here how each subject moved.' : 'This is the first test of the year, so there is no earlier test to compare it with. Pick a later test, or "All examinations" to see the change over the year.'}</p>}
      {year.length > 0 && a.tests.length > 2 && (
        <>
          <p className="small muted" style={{ margin: '16px 0 8px' }}>From the first test to the latest, over the year</p>
          <div className="pf-chips">{year.map((r) => <span key={r.key} className="pf-chip pf-static"><i className="pf-dot" style={{ background: colour(r.colour) }} />{r.subject}<b><Change v={r.firstToLatest} plain /></b></span>)}</div>
        </>
      )}
    </Card>
  );
}

function InsightsCard({ a, full }) {
  const list = insights(a);
  return (
    <Card title="What to keep an eye on" className={full ? 'pf-full' : undefined}>
      <p className="small muted pf-sub">Worked out from the published results. Nothing here is a prediction.</p>
      {list.length ? <ul className="pf-ins">{list.map((x) => <li key={x.text}><i className={`pf-tone ${x.tone}`} aria-hidden />{x.text}</li>)}</ul>
        : <p className="muted small" style={{ margin: 0 }}>{a.tests.length < 2 ? 'After the next test, this shows which subjects are climbing and which need attention.' : 'Nothing stands out right now. The results are steady.'}</p>}
    </Card>
  );
}

function Spark({ values, colourIdx }) {
  const v = values.map((x, i) => [i, x]).filter(([, x]) => x != null);
  if (v.length < 2) return <span className="muted">—</span>;
  const lo = Math.min(...v.map(([, x]) => x)); const hi = Math.max(...v.map(([, x]) => x));
  const W = 84; const H = 26;
  const pts = v.map(([i, x]) => `${(3 + (i * (W - 6)) / Math.max(1, values.length - 1)).toFixed(1)},${(H - 4 - ((x - lo) / Math.max(1, hi - lo)) * (H - 8)).toFixed(1)}`);
  const last = pts[pts.length - 1].split(',');
  return <svg width={W} height={H} aria-hidden><polyline points={pts.join(' ')} fill="none" stroke={colour(colourIdx)} strokeWidth="2" strokeLinejoin="round" /><circle cx={last[0]} cy={last[1]} r="3" fill={colour(colourIdx)} /></svg>;
}

/** Marks, percentage and grade for every test and subject, shaded by band, with the average, best, lowest and a small trend line. */
function MarksTable({ a, me }) {
  const rows = a.focus;
  const hasClass = rows.some((r) => r.classMean != null);
  const mean = (xs) => { const v = xs.filter((x) => x != null); return v.length ? Math.round((v.reduce((n, x) => n + x, 0) / v.length) * 10) / 10 : null; };
  return (
    <Card title="Every test, every subject" flush>
      <p className="small muted pf-sub" style={{ padding: '0 18px' }}>Marks, percentage and grade for each published test, with the average, best and lowest.</p>
      <div className="table-wrap scroll-x"><table className="pf-table">
        <thead><tr><th>Subject</th>{a.tests.map((t) => <th key={t.id} className="c">{t.name}</th>)}<th className="r">Average</th><th className="r">Best</th><th className="r">Lowest</th><th>Trend</th>{hasClass && <th className="r">{me ? 'Class avg' : 'Section avg'}</th>}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td><i className="pf-dot" style={{ background: colour(r.colour) }} /><b>{r.subject}</b></td>
              {r.aligned.map((p, i) => <td key={a.tests[i].id} className="c">{p ? <span className={`pf-cell b-${band(p.percentage)}`}><b>{p.percentage}%</b><span>{p.max ? `${p.obtained} / ${p.max}` : ''}{p.grade ? ` · ${p.grade}` : ''}</span></span> : <span className="muted">—</span>}</td>)}
              <td className="r"><b>{fmtPct(r.average)}</b></td><td className="r">{fmtPct(r.best)}</td><td className="r">{fmtPct(r.lowest)}</td>
              <td><Spark values={r.values} colourIdx={r.colour} /></td>
              {hasClass && <td className="r muted">{fmtPct(r.classMean)}</td>}
            </tr>
          ))}
          <tr className="pf-total"><td>All subjects</td>{a.tests.map((t) => <td key={t.id} className="c">{fmtPct(t.percentage)}{t.rank != null && <span className="muted small"> · Rank {t.rank}</span>}</td>)}<td className="r">{fmtPct(a.overall.average)}</td><td className="r">{fmtPct(a.tests.length ? Math.max(...a.tests.map((t) => t.percentage ?? 0)) : null)}</td><td className="r">{fmtPct(a.tests.length ? Math.min(...a.tests.map((t) => t.percentage ?? 100)) : null)}</td><td />{hasClass && <td className="r muted">{fmtPct(mean(a.tests.map((t) => t.classAverage)))}</td>}</tr>
        </tbody>
      </table></div>
      <div className="pf-chips" style={{ padding: '10px 18px 16px' }} aria-label="Colour key"><span className="pf-chip pf-static"><i className="pf-key b-a" />90 and above</span><span className="pf-chip pf-static"><i className="pf-key b-b" />80 to 89</span><span className="pf-chip pf-static"><i className="pf-key b-c" />70 to 79</span><span className="pf-chip pf-static"><i className="pf-key b-d" />60 to 69</span><span className="pf-chip pf-static"><i className="pf-key b-e" />Below 60</span></div>
    </Card>
  );
}

/**
 * A student's performance, built only from published results and recorded attendance.
 * `data` comes from one of the `from…` functions in performanceData.js. `who` is 'student' on the student's own page ("you", "class average"); in the
 * School Admin and teacher portals it is anything else and the wording is neutral. `rankScope` says what the rank is among: 'section' or 'class'.
 */
export default function PerformanceView({ data, who = 'student', empty, rankScope = 'section' }) {
  const me = who === 'student';
  const [selected, setSelected] = useState('');
  const [subject, setSubject] = useState('');
  const [off, setOff] = useState(() => new Set());
  const a = useMemo(() => analyse(data, { selected, subject }), [data, selected, subject]);
  if (!a.tests.length) return empty || <Empty title="Performance charts will appear here">Once results are published.</Empty>;
  const examOptions = [...a.tests].reverse().map((t) => ({ value: t.id, label: t.name }));
  return (
    <div className="stack">
      <div className="pf-filters">
        {data.subjects.length > 1 && <label className="pf-field"><span>Subject</span><Select value={subject} onChange={(e) => setSubject(e.target.value)} options={[{ value: '', label: 'All subjects' }, ...data.subjects.map((s) => ({ value: s.key, label: s.subject }))]} /></label>}
        {a.tests.length > 1 && <label className="pf-field"><span>Examination</span><Select value={selected || a.tests[a.tests.length - 1].id} onChange={(e) => setSelected(e.target.value)} options={[...examOptions, { value: 'all', label: 'All examinations (whole year)' }]} /></label>}
      </div>
      <SummaryTiles a={a} me={me} attendance={data.attendance} rankScope={rankScope} />
      <div className="pf-two">
        <BigChart a={a} me={me} off={off} setOff={setOff} />
        <RankedCard a={a} />
      </div>
      {!subject && a.focus.length > 1 && <MiniGraphs a={a} />}
      <div className="grid g2">
        <OverallCard a={a} me={me} />
        {data.attendance && <AttendanceCard attendance={data.attendance} />}
        <ChangedCard a={a} />
        <InsightsCard a={a} full={!data.attendance} />
      </div>
      <MarksTable a={a} me={me} />
      <p className="small muted" style={{ margin: 0 }}>Results appear here only after the school publishes them. Percentages are rounded to one decimal place; the report card keeps the exact marks.</p>
    </div>
  );
}
