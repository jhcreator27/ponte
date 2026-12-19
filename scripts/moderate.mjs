// Controlla una issue appena aperta o modificata: dati validi e limiti del piano.
import { readFileSync } from 'node:fs';
import { gh, issues } from './github.mjs';
import { moderate } from './lib.mjs';

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const issue = event.issue;
const settings = JSON.parse(readFileSync('data/impostazioni.json', 'utf8'));
const MARKS = ['da-correggere', 'oltre-il-limite', 'doppione', 'non-disponibile'];

if (issue.state !== 'open' || issue.pull_request) process.exit(0);
const openIssues = await issues('state=open');
const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
const applicationsThisMonth = (await issues(`state=all&labels=candidatura&creator=${encodeURIComponent(issue.user.login)}&since=${monthStart.toISOString()}`))
  .filter(i => new Date(i.created_at) >= monthStart).length;

const d = moderate(issue, { settings, openIssues, applicationsThisMonth });
const current = (issue.labels || []).map(l => l.name);

if (d.ok) {
  for (const l of current.filter(l => MARKS.includes(l))) await gh(`/issues/${issue.number}/labels/${encodeURIComponent(l)}`, { method: 'DELETE' });
  if (d.notify && event.action === 'opened') await gh(`/issues/${d.notify.proposal}/comments`, { method: 'POST', body: { body: d.notify.comment } });
  console.log(`#${issue.number} ok`);
} else {
  if (!current.includes(d.label)) {
    await gh(`/issues/${issue.number}/labels`, { method: 'POST', body: { labels: [d.label] } });
    await gh(`/issues/${issue.number}/comments`, { method: 'POST', body: { body: d.comment } });
  }
  if (d.close) await gh(`/issues/${issue.number}`, { method: 'PATCH', body: { state: 'closed', state_reason: 'not_planned' } });
  console.log(`#${issue.number} ${d.label}`);
}
