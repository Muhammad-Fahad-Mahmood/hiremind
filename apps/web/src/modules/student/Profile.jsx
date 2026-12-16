import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { Pencil, Plus, MapPin, Mail, Phone, Globe, X, GraduationCap, Award, Briefcase, FolderGit2, Sparkles } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Avatar, Tabs, Modal, Field, Badge, AITag, Toggle, SkillChip } from '../../components/ui';
import { fmtMonth } from '../../lib/format';
import { yearsOfExperience } from '../../lib/matching';
import { api, isLive } from '../../api';

// Canonical skill list the AI normalizer maps to (subset of the taxonomy, C3).
const TAXONOMY = { reactjs: 'React', 'react.js': 'React', nodejs: 'Node.js', node: 'Node.js', express: 'Express.js', mongo: 'MongoDB', mongodb: 'MongoDB', docker: 'Docker', redis: 'Redis', aws: 'AWS', ts: 'TypeScript', typescript: 'TypeScript', jest: 'Jest', k8s: 'Kubernetes', kubernetes: 'Kubernetes', postgres: 'PostgreSQL', postgresql: 'PostgreSQL', microservices: 'Microservices', graphql: 'GraphQL' };
const normalize = (raw) => TAXONOMY[raw.trim().toLowerCase()] || raw.trim().replace(/\b\w/g, (c) => c.toUpperCase());

export default function Profile() {
  const { me, updateCandidate, toast, resumes } = useApp();
  // Latest resume the student confirmed into their profile (live), or the prototype's demo resume.
  const filledFrom = isLive('resumes') ? [...resumes].filter((r) => r.confirmedAt).sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))[0] : me.id === 'cand-001' ? { name: 'resume v3', parse: { fields: 31, confidence: 0.94 } } : null;
  const [tab, setTab] = useState('experience');
  const [editBasics, setEditBasics] = useState(false);
  const [addExp, setAddExp] = useState(false);
  const [skillInput, setSkillInput] = useState('');
  const [lastNorm, setLastNorm] = useState(null);
  const [basics, setBasics] = useState({ name: me.name, headline: me.headline, location: me.location, summary: me.summary, phone: me.phone });
  const [exp, setExp] = useState({ title: '', company: '', location: 'Lahore', start: '2026-01', end: '', bullets: '' });

  const addSkill = async () => {
    const typed = skillInput.trim();
    if (!typed) return;
    setSkillInput('');
    if (isLive('profiles')) {
      // The API normalizes skills through the AI taxonomy and returns what each input mapped to.
      try {
        const r = await updateCandidate(me.id, (c) => ({ skills: [...new Set([...c.skills, typed])] }));
        const hit = r?.normalization?.results?.find((x) => x.input.trim() === typed);
        const name = hit?.canonical || typed;
        setLastNorm(hit?.status === 'unmapped' ? `“${typed}” isn’t in the skill taxonomy yet — saved as typed and sent for review` : hit?.status === 'unavailable' ? 'AI service offline — saved as typed' : typed !== name ? `“${typed}” → ${name}` : null);
        toast(`${name} added · match scores will update`, 'ai');
      } catch { /* toast shown by the store */ }
      return;
    }
    const n = normalize(typed);
    if (!me.skills.includes(n)) updateCandidate(me.id, (c) => ({ skills: [...new Set([...c.skills, n])] })).catch(() => {});
    setLastNorm(typed !== n ? `“${typed}” → ${n}` : null);
    toast(`${n} added · match scores updated`, 'ai');
  };

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <Avatar name={me.name} size="xl" />
          <div className="flex-1">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold">{me.name}</h1>
                <p className="text-sm text-ink-600">{me.headline}</p>
              </div>
              <Button icon={Pencil} onClick={() => setEditBasics(true)}>Edit profile</Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-500">
              <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{me.location}</span>
              <span className="flex items-center gap-1.5"><Mail className="h-4 w-4" />{me.email}</span>
              <span className="flex items-center gap-1.5"><Phone className="h-4 w-4" />{me.phone}</span>
              {me.links?.portfolio && <span className="flex items-center gap-1.5"><Globe className="h-4 w-4" />{me.links.portfolio}</span>}
            </div>
            <p className="mt-3 max-w-3xl text-sm text-ink-700">{me.summary}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-500">
              {filledFrom ? <><AITag>Filled from {filledFrom.name}</AITag><span>{filledFrom.parse ? `${filledFrom.parse.fields} fields extracted · ${Math.round(filledFrom.parse.confidence * 100)}% parse confidence · ` : ''}{yearsOfExperience(me)} yrs experience computed</span></> : <span>{me.experience.length ? `${yearsOfExperience(me)} yrs experience computed from your roles` : <>Add your experience, or <Link to="/student/resumes" className="text-brand-700 underline">upload a resume</Link> to fill your profile automatically.</>}</span>}
            </div>
          </div>
        </div>
      </Card>

      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'experience', label: 'Experience', count: me.experience.length }, { key: 'education', label: 'Education' }, { key: 'skills', label: 'Skills & certifications', count: me.skills.length }, { key: 'projects', label: 'Projects', count: me.projects.length }, { key: 'prefs', label: 'Job preferences' }]} />

      {tab === 'experience' && (
        <Card>
          <CardHeader title="Work experience" icon={Briefcase} action={<Button size="sm" icon={Plus} onClick={() => setAddExp(true)}>Add</Button>} />
          <div className="divide-y divide-ink-100">
            {me.experience.map((e, i) => (
              <div key={i} className="flex gap-4 px-5 py-4">
                <div className="mt-1 h-9 w-9 shrink-0 rounded-lg bg-ink-100" />
                <div className="flex-1">
                  <div className="flex flex-wrap justify-between gap-2"><div><p className="font-medium">{e.title}</p><p className="text-sm text-ink-600">{e.company} · {e.location}</p></div><span className="text-xs text-ink-500">{fmtMonth(e.start)} – {fmtMonth(e.end)}</span></div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-700">{e.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
                </div>
                <button className="self-start rounded p-1 text-ink-400 hover:bg-ink-100" onClick={() => { updateCandidate(me.id, (c) => ({ experience: c.experience.filter((_, j) => j !== i) })).catch(() => {}); toast('Experience removed'); }}><X className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'education' && (
        <Card>
          <CardHeader title="Education" icon={GraduationCap} action={<Button size="sm" icon={Plus}>Add</Button>} />
          {me.education.map((e) => (
            <div key={e.school} className="border-t border-ink-100 px-5 py-4">
              <p className="font-medium">{e.degree} {e.field}</p><p className="text-sm text-ink-600">{e.school}</p><p className="mt-1 text-xs text-ink-500">{e.start} – {e.end} · CGPA {e.cgpa}</p>
            </div>
          ))}
        </Card>
      )}

      {tab === 'skills' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Skills" subtitle="Normalized to the HireMind skill taxonomy so jobs can match them" action={<AITag>Normalized</AITag>} />
            <div className="px-5 pb-5">
              <div className="flex flex-wrap gap-2">
                {me.skills.map((s) => (
                  <span key={s} className="group inline-flex items-center gap-1 rounded-md bg-ink-50 px-2 py-1 text-sm ring-1 ring-ink-200">{s}
                    <button onClick={() => updateCandidate(me.id, (c) => ({ skills: c.skills.filter((x) => x !== s) })).catch(() => {})} className="text-ink-400 hover:text-rose-600"><X className="h-3 w-3" /></button>
                  </span>
                ))}
              </div>
              <div className="mt-4 flex gap-2">
                <input className="input" placeholder="Add a skill, e.g. docker, ReactJS, k8s" value={skillInput} onChange={(e) => setSkillInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addSkill()} />
                <Button variant="primary" onClick={addSkill}>Add</Button>
              </div>
              {lastNorm && <p className="mt-2 flex items-center gap-1.5 text-xs text-ai-700"><Sparkles className="h-3.5 w-3.5" />AI normalized {lastNorm}</p>}
              <p className="mt-3 text-xs text-ink-500">Tip: try adding “docker” — your match scores for backend jobs will update immediately.</p>
            </div>
          </Card>
          <Card>
            <CardHeader title="Certifications" icon={Award} action={<Button size="sm" icon={Plus}>Add</Button>} />
            {me.certifications.map((c) => (
              <div key={c.name} className="flex items-center justify-between border-t border-ink-100 px-5 py-3"><div><p className="text-sm font-medium">{c.name}</p><p className="text-xs text-ink-500">{c.issuer} · {c.year}</p></div><Badge tone="good">Verified link</Badge></div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'projects' && (
        <Card>
          <CardHeader title="Projects & portfolio" icon={FolderGit2} action={<Button size="sm" icon={Plus}>Add project</Button>} />
          <div className="grid gap-3 px-5 pb-5 md:grid-cols-2">
            {me.projects.map((p) => (
              <div key={p.name} className="rounded-lg border border-ink-200 p-4"><p className="font-medium">{p.name}</p><p className="mt-1 text-sm text-ink-600">{p.desc}</p><div className="mt-2 flex flex-wrap gap-1.5">{p.tech.map((t) => <SkillChip key={t} skill={t} />)}</div></div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'prefs' && <Preferences />}

      <Modal open={editBasics} onClose={() => setEditBasics(false)} title="Edit profile"
        footer={<><Button onClick={() => setEditBasics(false)}>Cancel</Button><Button variant="primary" onClick={async () => { try { await updateCandidate(me.id, basics); setEditBasics(false); toast('Profile updated'); } catch { /* error toast shown */ } }}>Save changes</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><input className="input" value={basics.name} onChange={(e) => setBasics({ ...basics, name: e.target.value })} /></Field>
          <Field label="Location"><input className="input" value={basics.location} onChange={(e) => setBasics({ ...basics, location: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Headline"><input className="input" value={basics.headline} onChange={(e) => setBasics({ ...basics, headline: e.target.value })} /></Field></div>
          <Field label="Phone"><input className="input" value={basics.phone} onChange={(e) => setBasics({ ...basics, phone: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Summary" hint="Tip: Resume Improvement has AI-written summary options you can paste here."><textarea rows={4} className="input" value={basics.summary} onChange={(e) => setBasics({ ...basics, summary: e.target.value })} /></Field></div>
        </div>
      </Modal>

      <Modal open={addExp} onClose={() => setAddExp(false)} title="Add experience"
        footer={<><Button onClick={() => setAddExp(false)}>Cancel</Button><Button variant="primary" disabled={!exp.title || !exp.company || !/^\d{4}-\d{2}$/.test(exp.start) || (exp.end && !/^\d{4}-\d{2}$/.test(exp.end))} onClick={async () => {
          try {
            await updateCandidate(me.id, (c) => ({ experience: [{ ...exp, end: exp.end || null, bullets: exp.bullets.split('\n').filter(Boolean) }, ...c.experience] }));
            setAddExp(false); toast('Experience added');
          } catch { /* error toast shown */ }
        }}>Add experience</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Job title"><input className="input" value={exp.title} onChange={(e) => setExp({ ...exp, title: e.target.value })} /></Field>
          <Field label="Company"><input className="input" value={exp.company} onChange={(e) => setExp({ ...exp, company: e.target.value })} /></Field>
          <Field label="Start (YYYY-MM)"><input className="input" value={exp.start} onChange={(e) => setExp({ ...exp, start: e.target.value })} /></Field>
          <Field label="End (blank = present)"><input className="input" value={exp.end} onChange={(e) => setExp({ ...exp, end: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Achievements (one per line)"><textarea rows={4} className="input" value={exp.bullets} onChange={(e) => setExp({ ...exp, bullets: e.target.value })} /></Field></div>
        </div>
      </Modal>
    </div>
  );
}

function Preferences() {
  const auth = useAuth();
  const { toast, me, updateCandidate, user } = useApp();
  const prefs = me.preferences || {};
  const modes = prefs.workModes || ['Remote', 'Hybrid'];
  const [p, setP] = useState({ remote: modes.includes('Remote'), hybrid: modes.includes('Hybrid'), onsite: modes.includes('On-site'), relocate: !!me.relocate, pool: user?.consent?.talentPool ?? me.talentPool });
  const [cities, setCities] = useState((prefs.cities || [me.location || 'Lahore']).join(', '));
  const [minSalary, setMinSalary] = useState(String(prefs.minSalary || 230000));
  const [roles, setRoles] = useState((prefs.targetRoles || (me.headline ? [me.headline] : [])).join(', '));
  const [available, setAvailable] = useState(prefs.availableFrom || '');
  const save = async () => {
    if (isLive('profiles')) {
      try {
        await updateCandidate(me.id, { relocate: p.relocate, preferences: { workModes: [p.remote && 'Remote', p.hybrid && 'Hybrid', p.onsite && 'On-site'].filter(Boolean), cities: cities.split(',').map((c) => c.trim()).filter(Boolean), minSalary: Number(minSalary.replace(/\D/g, '')) || 0,
          targetRoles: roles.split(',').map((r) => r.trim()).filter(Boolean), availableFrom: available.trim() } });
        const r = await api.profiles.settings({ consent: { talentPool: p.pool } });
        auth?.patchUser?.(r.user); // keep Settings → Privacy in step without a reload
      } catch { return; }
    }
    toast('Preferences saved · recommendations refreshed', 'ai');
  };
  return (
    <Card className="max-w-2xl p-5">
      <h3 className="text-sm font-semibold">Job preferences</h3>
      <p className="text-xs text-ink-500">Used to filter and rank recommendations.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Target roles"><input className="input" value={roles} onChange={(e) => setRoles(e.target.value)} placeholder="e.g. Backend Engineer, Full Stack Developer" /></Field>
        <Field label="Preferred cities"><input className="input" value={cities} onChange={(e) => setCities(e.target.value)} /></Field>
        <Field label="Minimum salary (PKR/month)"><input className="input" inputMode="numeric" value={minSalary} onChange={(e) => setMinSalary(e.target.value)} /></Field>
        <Field label="Available from"><input className="input" value={available} onChange={(e) => setAvailable(e.target.value)} placeholder="e.g. January 2027 (1 month notice)" /></Field>
      </div>
      <div className="mt-4 divide-y divide-ink-100">
        <Toggle label="Remote" checked={p.remote} onChange={(v) => setP({ ...p, remote: v })} />
        <Toggle label="Hybrid" checked={p.hybrid} onChange={(v) => setP({ ...p, hybrid: v })} />
        <Toggle label="On-site" checked={p.onsite} onChange={(v) => setP({ ...p, onsite: v })} />
        <Toggle label="Open to relocation" checked={p.relocate} onChange={(v) => setP({ ...p, relocate: v })} />
        <Toggle label="Join the talent pool" desc="Recruiters can find you for roles you didn’t apply to. You can leave at any time." checked={p.pool} onChange={(v) => setP({ ...p, pool: v })} />
      </div>
      <Button variant="primary" className="mt-4" onClick={save}>Save preferences</Button>
    </Card>
  );
}
