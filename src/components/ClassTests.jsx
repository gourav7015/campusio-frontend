import { Badge, Card, DataTable, fmtDate } from './ui.jsx';

const STAGE = {
  upcoming: ['Coming up', 'blue'],
  awaiting_marks: ['Marks not in yet', 'amber'],
  in_review: ['Marks waiting for approval', 'amber'],
  approved: ['Approved, not published', 'green'],
};

/**
 * Every test of a class that has no published result yet, from whoever set it (the school or a subject teacher). The same card sits on the admin's class page and
 * student file and on the class teacher's own class page and student file, so a test a subject teacher adds is seen wherever the class is looked at.
 */
export function ClassTests({ tests, title = 'Tests coming up and waiting for marks' }) {
  if (!tests?.length) return null;
  return (
    <Card title={title} flush>
      <DataTable rows={tests} rowKey={(t) => `${t.examSubjectId}`} columns={[
        { label: 'Test', render: (t) => <><b>{t.exam}</b>{!t.announced && <> <Badge>Not announced to students</Badge></>}</> },
        { label: 'Subject', render: (t) => t.subject || '—' },
        { label: 'Date', render: (t) => (t.date ? fmtDate(t.date) : '—') },
        { label: 'Set by', render: (t) => t.addedBy || t.teacher || 'The school' },
        { label: 'Where it stands', render: (t) => <Badge tone={STAGE[t.stage]?.[1]}>{STAGE[t.stage]?.[0] || t.stage}</Badge> },
      ]} />
    </Card>
  );
}
