// Prototype entry: choose which panel to explore. (Real app: login + role-based redirect.)
import { Link } from 'react-router-dom';
import { useAuth, homeFor } from '../auth/AuthProvider';
import BackendStatus from '../components/BackendStatus';
import { GraduationCap, Briefcase, ShieldCheck, Sparkles, ArrowRight } from 'lucide-react';

const panels = [
  { to: '/student', icon: GraduationCap, title: 'Student / Job Seeker', who: 'Signed in as Ayesha Khan', points: ['AI resume analysis & ATS score', 'Explainable job matching', 'Career assistant & resume rewriting'] },
  { to: '/recruiter', icon: Briefcase, title: 'HR / Recruiter', who: 'Signed in as Bilal Ahmed · Nexora Technologies', points: ['AI-ranked applicants with evidence', 'JD assistant & interview kits', 'Pipeline, Kanban & analytics'] },
  { to: '/admin', icon: ShieldCheck, title: 'Super Admin', who: 'Signed in as Sana Mirza', points: ['Platform analytics & AI summaries', 'Risk detection & job moderation', 'AI ticket triage & AI operations'] },
];

export default function Landing() {
  const auth = useAuth();
  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto max-w-5xl px-6 py-14">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white"><Sparkles className="h-4 w-4" /></div>
          <span className="text-lg font-semibold tracking-tight">HireMind<span className="text-brand-600"> AI</span></span>
        </div>
        <h1 className="mt-10 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">The ATS that explains itself.</h1>
        <p className="mt-3 max-w-2xl text-ink-600">AI-powered recruitment for students, recruiters and administrators. Every match score explains itself, and people make every hiring decision.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {auth.status === 'authed' ? <Link to={homeFor(auth.user)} className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800">Go to your dashboard</Link> : <>
            <Link to="/login" className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800">Sign in</Link>
            <Link to="/register" className="rounded-lg border border-ink-200 bg-white px-4 py-2 text-sm font-medium text-ink-800 hover:bg-ink-50">Create an account</Link></>}
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {panels.map((p) => (
            <Link key={p.to} to={p.to} className="group card flex flex-col p-5 transition-shadow hover:shadow-pop">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><p.icon className="h-5 w-5" /></div>
              <h2 className="mt-4 font-semibold">{p.title}</h2>
              <p className="text-xs text-ink-500">{p.who}</p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm text-ink-600">{p.points.map((x) => <li key={x} className="flex gap-2"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ai-500" />{x}</li>)}</ul>
              <span className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-brand-700">{auth.live ? 'Sign in to this panel' : 'Open panel'} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
            </Link>
          ))}
        </div>
        <div className="mt-10 rounded-xl border border-ink-200 bg-ink-50 p-5 text-sm text-ink-600">
          <span className="font-semibold text-ink-800">Suggested demo path: </span>
          Student → Resume Analysis → Jobs → open “Software Engineer – Backend” → see why it matches → Recruiter → Jobs → that job’s ranked applicants → open Ayesha → AI evaluation → move her in the Pipeline → back to Student → Applications shows the update.
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3"><BackendStatus /></div>
        <p className="mt-3 text-xs text-ink-400">Demo data: every seeded account uses the password Demo@12345. Pages run on mock data until their backend module goes live; the status bar lists the live modules.</p>
      </div>
    </div>
  );
}
