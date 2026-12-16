// "Review what AI extracted": the student checks and corrects the parser's output, chooses which parts to copy
// into their profile, and confirms. Low-confidence fields are highlighted; values are never applied silently.
import { useMemo, useState } from 'react';
import { X, Plus, AlertTriangle, Trash2 } from 'lucide-react';
import { Modal, Button, Badge, AITag } from '../../components/ui';
import { useApp } from '../../store/AppStore';
import { cx } from '../../lib/format';

const ym = (v) => (v ? (/^\d{4}$/.test(v) ? `${v}-01` : v) : null); // the profile stores months; a bare year becomes January
const LOW = 0.8;

function Conf({ value }) {
  if (value == null) return null;
  const low = value < LOW;
  return <span className={cx('text-xs', low ? 'font-medium text-amber-700' : 'text-ink-400')}>{Math.round(value * 100)}%{low && ' · please check'}</span>;
}

function Section({ title, conf, on, onToggle, children, note }) {
  return (
    <div className={cx('rounded-xl border p-4', on ? 'border-ink-200' : 'border-dashed border-ink-200 opacity-60')}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={on} onChange={onToggle} className="h-4 w-4 accent-brand-600" />{title}</label>
        <div className="flex items-center gap-2">{note && <span className="text-xs text-ink-500">{note}</span>}<Conf value={conf} /></div>
      </div>
      {on && children}
    </div>
  );
}

export default function ResumeReview({ resume, onClose }) {
  const { me, confirmResume, toast } = useApp();
  const p = resume.parsed;
  const conf = p.confidence || {};
  const [basics, setBasics] = useState({ name: p.contact?.name || me.name, phone: p.contact?.phone || '', location: p.contact?.location || '', headline: p.headline || '', summary: p.summary || '' });
  const [skills, setSkills] = useState(p.skills || []);
  const [newSkill, setNewSkill] = useState('');
  const [exp, setExp] = useState((p.experience || []).map((e) => ({ ...e, start: e.start || '', end: e.end || '' })));
  const [edu, setEdu] = useState(p.education || []);
  const [use, setUse] = useState({ basics: true, skills: (p.skills || []).length > 0, experience: (p.experience || []).length > 0, education: (p.education || []).length > 0, projects: (p.projects || []).length > 0, certifications: (p.certifications || []).length > 0 });
  const [saving, setSaving] = useState(false);
  const toggle = (k) => setUse((u) => ({ ...u, [k]: !u[k] }));
  const setRow = (set, i, patch) => set((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const badDates = useMemo(() => exp.filter((e) => !/^\d{4}(-\d{2})?$/.test(e.start) || (e.end && !/^\d{4}(-\d{2})?$/.test(e.end))).length, [exp]);

  const confirm = async () => {
    const patch = {};
    if (use.basics) Object.assign(patch, Object.fromEntries(Object.entries(basics).filter(([, v]) => v && v.trim())));
    if (use.skills) patch.skills = [...new Set([...me.skills, ...skills])]; // added to existing skills, never removes yours
    if (use.experience) patch.experience = exp.filter((e) => e.title && /^\d{4}(-\d{2})?$/.test(e.start)).map((e) => ({ title: e.title, company: e.company || '', location: e.location || '', start: ym(e.start), end: ym(e.end), bullets: (e.bullets || []).slice(0, 12) }));
    if (use.education) patch.education = edu.map((e) => ({ degree: e.degree || '', field: e.field || '', school: e.school || '', start: e.start || '', end: e.end || '', cgpa: e.cgpa || '' }));
    if (use.projects) patch.projects = (p.projects || []).map((x) => ({ name: x.name, desc: x.desc || '', tech: x.tech || [] }));
    if (use.certifications) patch.certifications = (p.certifications || []).map((x) => ({ name: x.name, issuer: x.issuer || '', year: x.year || '' }));
    const links = p.contact?.links || [];
    const link = (rx) => links.find((l) => rx.test(l));
    if (use.basics && links.length) patch.links = { ...me.links, ...(link(/github/) && { github: link(/github/) }), ...(link(/linkedin/) && { linkedin: link(/linkedin/) }) };
    if (!Object.keys(patch).length) { onClose(); return; }
    setSaving(true);
    try {
      await confirmResume(resume.id, patch);
      toast('Profile updated from your resume', 'ai');
      onClose();
    } catch { /* message shown by the store */ } finally { setSaving(false); }
  };

  const method = p.meta?.method === 'llm' ? `Parsed with AI (${p.meta.provider}) in ${(p.meta.ms / 1000).toFixed(1)} s` : 'Rule-based extraction';
  return (
    <Modal open onClose={onClose} size="lg" title="Review what AI extracted" subtitle="Check and correct the fields, choose what to copy to your profile, then confirm. Nothing changes until you do."
      footer={<><Button onClick={onClose}>Review later</Button><Button variant="primary" disabled={saving} onClick={confirm}>Confirm & update profile</Button></>}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <AITag>{method}</AITag>
        <Badge>{p.fields} fields · {Math.round((p.overallConfidence || 0) * 100)}% confidence</Badge>
        {p.meta?.extraction === 'pdf+ocr' && <Badge tone="warn">Scanned · read with OCR</Badge>}
        {p.meta?.columns > 1 && <Badge>Two-column layout</Badge>}
      </div>
      {(p.warnings || []).length > 0 && (
        <div className="mb-4 space-y-1 rounded-lg bg-amber-50 p-3 ring-1 ring-amber-200">
          {p.warnings.map((w) => <p key={w} className="flex gap-2 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</p>)}
        </div>
      )}
      <div className="space-y-3">
        <Section title="Basics" conf={conf.contact} on={use.basics} onToggle={() => toggle('basics')}>
          <div className="grid gap-3 sm:grid-cols-2">
            {[['name', 'Name'], ['phone', 'Phone'], ['location', 'Location'], ['headline', 'Headline']].map(([k, label]) => (
              <label key={k} className="text-xs text-ink-500">{label}<input aria-label={label} className="input mt-1" value={basics[k]} onChange={(e) => setBasics((b) => ({ ...b, [k]: e.target.value }))} /></label>
            ))}
            <label className="text-xs text-ink-500 sm:col-span-2">Summary<textarea aria-label="Summary" rows={2} className="input mt-1" value={basics.summary} onChange={(e) => setBasics((b) => ({ ...b, summary: e.target.value }))} /></label>
          </div>
          <p className="mt-2 text-xs text-ink-500">Email stays your account email ({me.email}).</p>
        </Section>

        <Section title={`Skills (${skills.length})`} conf={conf.skills} on={use.skills} onToggle={() => toggle('skills')} note="Added to your existing skills">
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => <span key={s} className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-2 py-1 text-xs">{s}{(p.unmappedSkills || []).includes(s) && <span title="Not in the skill taxonomy yet" className="text-amber-600">*</span>}<button aria-label={`Remove ${s}`} onClick={() => setSkills((l) => l.filter((x) => x !== s))}><X className="h-3 w-3 text-ink-400 hover:text-ink-700" /></button></span>)}
          </div>
          <div className="mt-2 flex gap-2"><input className="input" placeholder="Add a skill the parser missed" value={newSkill} onChange={(e) => setNewSkill(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newSkill.trim()) { setSkills((l) => [...new Set([...l, newSkill.trim()])]); setNewSkill(''); } }} /><Button icon={Plus} onClick={() => { if (newSkill.trim()) { setSkills((l) => [...new Set([...l, newSkill.trim()])]); setNewSkill(''); } }}>Add</Button></div>
        </Section>

        <Section title={`Experience (${exp.length})`} conf={conf.experience} on={use.experience} onToggle={() => toggle('experience')} note="Replaces your experience">
          {exp.length === 0 ? <p className="text-sm text-ink-500">No roles found.</p> : exp.map((e, i) => (
            <div key={i} className="mb-2 grid gap-2 rounded-lg bg-ink-50 p-3 sm:grid-cols-[2fr_2fr_1fr_1fr_auto]">
              <input aria-label={`Role ${i + 1} title`} className="input" value={e.title} onChange={(ev) => setRow(setExp, i, { title: ev.target.value })} />
              <input aria-label={`Role ${i + 1} company`} className="input" value={e.company} onChange={(ev) => setRow(setExp, i, { company: ev.target.value })} placeholder="Company" />
              <input aria-label={`Role ${i + 1} start`} className={cx('input', !/^\d{4}(-\d{2})?$/.test(e.start) && 'ring-2 ring-amber-300')} value={e.start} onChange={(ev) => setRow(setExp, i, { start: ev.target.value })} placeholder="YYYY-MM" />
              <input aria-label={`Role ${i + 1} end`} className="input" value={e.end} onChange={(ev) => setRow(setExp, i, { end: ev.target.value })} placeholder="Present" />
              <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Remove role ${i + 1}`} onClick={() => setExp((l) => l.filter((_, j) => j !== i))} />
            </div>
          ))}
          {badDates > 0 && <p className="text-xs text-amber-700">{badDates} role{badDates > 1 ? 's need' : ' needs'} a start date (YYYY-MM) and will be skipped otherwise.</p>}
        </Section>

        <Section title={`Education (${edu.length})`} conf={conf.education} on={use.education} onToggle={() => toggle('education')} note="Replaces your education">
          {edu.map((e, i) => (
            <div key={i} className="mb-2 grid gap-2 rounded-lg bg-ink-50 p-3 sm:grid-cols-[1fr_2fr_2fr_1fr]">
              <input aria-label={`Degree ${i + 1}`} className="input" value={e.degree} onChange={(ev) => setRow(setEdu, i, { degree: ev.target.value })} />
              <input aria-label={`Field ${i + 1}`} className="input" value={e.field} onChange={(ev) => setRow(setEdu, i, { field: ev.target.value })} placeholder="Field" />
              <input aria-label={`School ${i + 1}`} className="input" value={e.school} onChange={(ev) => setRow(setEdu, i, { school: ev.target.value })} placeholder="School" />
              <input aria-label={`CGPA ${i + 1}`} className="input" value={e.cgpa} onChange={(ev) => setRow(setEdu, i, { cgpa: ev.target.value })} placeholder="CGPA" />
            </div>
          ))}
        </Section>

        {(p.projects || []).length > 0 && <Section title={`Projects (${p.projects.length})`} conf={conf.projects} on={use.projects} onToggle={() => toggle('projects')} note="Replaces your projects"><ul className="list-disc pl-5 text-sm">{p.projects.map((x) => <li key={x.name}>{x.name}{x.desc && <span className="text-ink-500"> — {x.desc}</span>}</li>)}</ul></Section>}
        {(p.certifications || []).length > 0 && <Section title={`Certifications (${p.certifications.length})`} conf={conf.certifications} on={use.certifications} onToggle={() => toggle('certifications')} note="Replaces your certifications"><ul className="list-disc pl-5 text-sm">{p.certifications.map((x) => <li key={x.name}>{x.name}{x.issuer && ` · ${x.issuer}`}{x.year && ` (${x.year})`}</li>)}</ul></Section>}
      </div>
    </Modal>
  );
}
