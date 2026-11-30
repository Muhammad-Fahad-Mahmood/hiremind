import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UploadCloud, FileText, Eye, Download, Trash2, Star, MoreHorizontal, Gauge, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, Modal, Menu, AIProgress, useAIJob, PageHeader, AITag, Table, Th, Td, EmptyState } from '../../components/ui';
import ResumeDocument from '../../components/ResumeDocument';
import { fmtDate, TODAY } from '../../lib/format';
import { scoreColor } from '../../lib/matching';

const PARSE_STEPS = ['Uploading file (encrypted)', 'Extracting text and layout', 'Detecting sections (summary, experience, education…)', 'Extracting entities: titles, companies, dates, skills', 'Normalizing 11 skills to the taxonomy', 'Scoring against the 30-check resume rubric'];

export default function Resumes() {
  const { me, resumes, addResume, setDefaultResume, deleteResume, toast } = useApp();
  const [preview, setPreview] = useState(null);
  const [review, setReview] = useState(false);
  const [drag, setDrag] = useState(false);
  const [job, run] = useAIJob();
  const fileRef = useRef();

  const startUpload = (name = 'Ayesha_Khan_Backend_Dec.pdf') => {
    run(PARSE_STEPS, () => {
      addResume({ id: `res-${Date.now()}`, name, version: resumes.length + 1, uploaded: TODAY, size: '176 KB', pages: 1, isDefault: false, status: 'Parsed', overall: 80, ats: 86 });
      setReview(true);
    }, 550);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Resumes" subtitle="Upload versions for different roles. Every upload is parsed and scored by AI." />
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); startUpload(e.dataTransfer.files[0]?.name); }}
        className={`card flex flex-col items-center justify-center border-2 border-dashed px-6 py-10 text-center transition-colors ${drag ? 'border-brand-500 bg-brand-50' : 'border-ink-200'}`}>
        {job.running ? <div className="w-full max-w-md text-left"><AIProgress state={job} /></div> : (
          <>
            <div className="rounded-full bg-brand-50 p-3"><UploadCloud className="h-6 w-6 text-brand-700" /></div>
            <p className="mt-3 text-sm font-medium">Drag and drop your resume, or <button className="text-brand-700 underline" onClick={() => fileRef.current.click()}>browse</button></p>
            <p className="mt-1 text-xs text-ink-500">PDF or DOCX, up to 5 MB. Scanned PDFs are read with OCR.</p>
            <input ref={fileRef} type="file" accept=".pdf,.docx" className="hidden" onChange={(e) => startUpload(e.target.files[0]?.name)} />
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => startUpload()}>Simulate upload</Button>
          </>
        )}
      </div>

      <Card>
        <CardHeader title="Your resume versions" subtitle="The default resume is used for applications and recommendations" />
        {resumes.length === 0 ? <EmptyState icon={FileText} title="No resumes yet" body="Upload your first resume to get an AI analysis and job matches." /> : (
          <Table head={<><Th>File</Th><Th>Uploaded</Th><Th>AI score</Th><Th>ATS</Th><Th>Status</Th><Th /></>}>
            {resumes.map((r) => (
              <tr key={r.id} className="hover:bg-ink-50/50">
                <Td><div className="flex items-center gap-3"><div className="rounded-md bg-rose-50 p-2 text-rose-600"><FileText className="h-4 w-4" /></div><div><p className="font-medium">{r.name}</p><p className="text-xs text-ink-500">v{r.version} · {r.size} · {r.pages} page{r.pages > 1 ? 's' : ''}</p></div>{r.isDefault && <Badge tone="brand"><Star className="h-3 w-3" />Default</Badge>}</div></Td>
                <Td className="text-ink-600">{fmtDate(r.uploaded)}</Td>
                <Td><span className={`font-semibold ${scoreColor(r.overall)}`}>{r.overall}</span><span className="text-ink-400">/100</span></Td>
                <Td><span className={`font-semibold ${scoreColor(r.ats)}`}>{r.ats}</span><span className="text-ink-400">/100</span></Td>
                <Td><Badge tone="good"><CheckCircle2 className="h-3 w-3" />{r.status}</Badge></Td>
                <Td className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" icon={Eye} onClick={() => setPreview(r)}>Preview</Button>
                    <Menu trigger={<Button size="sm" variant="ghost" icon={MoreHorizontal} />} items={[
                      { label: 'View AI analysis', icon: Gauge, onClick: () => (window.location.hash = '#/student/resume-analysis') },
                      { label: 'Set as default', icon: Star, onClick: () => { setDefaultResume(r.id); toast(`${r.name} is now your default resume`); } },
                      { label: 'Download', icon: Download, onClick: () => toast('Download started (prototype)') },
                      '-',
                      { label: 'Delete', icon: Trash2, danger: true, onClick: () => { deleteResume(r.id); toast('Resume deleted'); } },
                    ]} />
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Modal open={!!preview} onClose={() => setPreview(null)} size="lg" title={preview?.name} subtitle={`Version ${preview?.version} · uploaded ${fmtDate(preview?.uploaded)}`}
        footer={<><Button icon={Download} onClick={() => toast('Download started (prototype)')}>Download</Button><Link to="/student/resume-analysis"><Button variant="ai">See AI analysis</Button></Link></>}>
        <div className="bg-ink-100 p-3 sm:p-6"><ResumeDocument cand={me} /></div>
      </Modal>

      <Modal open={review} onClose={() => setReview(false)} size="lg" title="Review what AI extracted" subtitle="Confirm or correct fields. Your corrections override the parser and help improve it."
        footer={<><Button onClick={() => setReview(false)}>Review later</Button><Button variant="primary" onClick={() => { setReview(false); toast('Profile updated from resume', 'ai'); }}>Confirm & update profile</Button></>}>
        <div className="mb-4 flex flex-wrap items-center gap-2"><AITag>Parsed in 6.2 s</AITag><Badge tone="good">Overall score 80 (+2)</Badge><Badge>31 fields · 94% confidence</Badge></div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ['Name', me.name, 0.99], ['Email', me.email, 0.99], ['Phone', me.phone, 0.97], ['Location', me.location, 0.95],
            ['Current title', me.experience[0]?.title || '', 0.96], ['Current company', me.experience[0]?.company || '', 0.95],
            ['Start date', 'Jul 2025', 0.92], ['Degree', me.education[0] ? `${me.education[0].degree} ${me.education[0].field}` : '', 0.98],
            ['University', me.education[0]?.school || '', 0.97], ['Graduation', me.education[0]?.end || '', 0.71],
          ].map(([k, v, c]) => (
            <div key={k} className={`rounded-lg border p-3 ${c < 0.8 ? 'border-amber-300 bg-amber-50' : 'border-ink-200'}`}>
              <div className="flex justify-between text-xs"><span className="text-ink-500">{k}</span><span className={c < 0.8 ? 'font-medium text-amber-700' : 'text-ink-400'}>{Math.round(c * 100)}%{c < 0.8 && ' · please check'}</span></div>
              <input className="mt-1 w-full bg-transparent text-sm font-medium outline-none" defaultValue={v} />
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs font-medium text-ink-600">Skills detected</p>
        <div className="mt-2 flex flex-wrap gap-1.5">{me.skills.map((s) => <Badge key={s}>{s}</Badge>)}</div>
      </Modal>
    </div>
  );
}
