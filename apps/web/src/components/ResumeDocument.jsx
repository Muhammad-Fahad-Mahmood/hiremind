// Renders a candidate's resume as a document (preview for students, resume viewer for recruiters).
// `highlight` marks job keywords in the text, as the recruiter viewer does.
import { fmtMonth } from '../lib/format';

function Hl({ text, terms }) {
  if (!terms?.length) return text;
  const esc = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = text.split(new RegExp(`(${esc.join('|')})`, 'gi'));
  return parts.map((p, i) => (terms.some((t) => t.toLowerCase() === p.toLowerCase()) ? <mark key={i} className="rounded bg-ai-100 px-0.5 text-ai-900">{p}</mark> : p));
}

export default function ResumeDocument({ cand, highlight }) {
  return (
    <div className="mx-auto max-w-[720px] bg-white px-8 py-9 font-serif text-[13px] leading-relaxed text-ink-800 shadow-card ring-1 ring-ink-200 sm:px-12">
      <h2 className="font-sans text-2xl font-semibold tracking-tight text-ink-900">{cand.name}</h2>
      <p className="font-sans text-sm text-ink-600">{cand.headline}</p>
      <p className="mt-1 font-sans text-xs text-ink-500">{cand.location} · {cand.email} · {cand.phone}{cand.links?.github ? ` · ${cand.links.github}` : ''}{cand.links?.portfolio ? ` · ${cand.links.portfolio}` : ''}</p>
      <Section title="Summary"><p><Hl text={cand.summary} terms={highlight} /></p></Section>
      <Section title="Experience">
        {cand.experience.map((e) => (
          <div key={e.title + e.company} className="mb-3">
            <div className="flex flex-wrap justify-between gap-x-4 font-sans"><span className="font-semibold text-ink-900">{e.title} · {e.company}</span><span className="text-xs text-ink-500">{fmtMonth(e.start)} – {fmtMonth(e.end)} · {e.location}</span></div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">{e.bullets.map((b) => <li key={b}><Hl text={b} terms={highlight} /></li>)}</ul>
          </div>
        ))}
      </Section>
      {cand.projects?.length > 0 && (
        <Section title="Projects">
          {cand.projects.map((p) => <p key={p.name} className="mb-1.5"><span className="font-sans font-semibold">{p.name}</span> — <Hl text={p.desc} terms={highlight} /> <span className="text-ink-500">({p.tech.join(', ')})</span></p>)}
        </Section>
      )}
      <Section title="Education">
        {cand.education.map((e) => <p key={e.school}><span className="font-sans font-semibold">{e.degree} {e.field}</span>, {e.school} · {e.start}–{e.end} · CGPA {e.cgpa}</p>)}
      </Section>
      <Section title="Skills"><p><Hl text={cand.skills.join(' · ')} terms={highlight} /></p></Section>
      {cand.certifications?.length > 0 && <Section title="Certifications">{cand.certifications.map((c) => <p key={c.name}>{c.name} — {c.issuer}, {c.year}</p>)}</Section>}
    </div>
  );
}

function Section({ title, children }) {
  return <div className="mt-5"><h3 className="mb-1.5 border-b border-ink-200 pb-1 font-sans text-[11px] font-semibold uppercase tracking-widest text-ink-500">{title}</h3>{children}</div>;
}
