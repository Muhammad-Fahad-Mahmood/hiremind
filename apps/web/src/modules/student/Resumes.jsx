import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { UploadCloud, FileText, Eye, Download, Trash2, Star, MoreHorizontal, Gauge, CheckCircle2, ListChecks, RotateCw, XCircle, Loader2 } from 'lucide-react';
import { api } from '../../api';
import ResumeReview from './ResumeReview';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, Modal, Menu, AIProgress, PageHeader, Table, Th, Td, EmptyState } from '../../components/ui';
import ResumeDocument from '../../components/ResumeDocument';
import { fmtDate } from '../../lib/format';
import { scoreColor } from '../../lib/matching';

// Live parsing steps, reported by the server as the job runs.
const LIVE_STEPS = [
  ['uploaded', 'Uploading file (stored privately)'],
  ['extracting', 'Reading text and layout (columns, tables; OCR for scans)'],
  ['structuring', 'Structuring roles, dates, education and skills'],
  ['validating', 'Checking every value appears in your resume'],
  ['done', 'Done'],
];
const stepIndex = (step) => Math.max(0, LIVE_STEPS.findIndex(([k]) => k === step));

export default function Resumes() {
  return <LiveResumes />;
}

function StatusCell({ r, onRetry }) {
  if (r.state === 'failed') return <div><Badge tone="bad"><XCircle className="h-3 w-3" />Failed</Badge>{r.error && <p className="mt-1 max-w-[220px] text-xs text-rose-700">{r.error}</p>}<button className="mt-1 flex items-center gap-1 text-xs font-medium text-brand-700" onClick={onRetry}><RotateCw className="h-3 w-3" />Try again</button></div>;
  if (r.state === 'queued' || r.state === 'parsing') return <Badge tone="ai"><Loader2 className="h-3 w-3 animate-spin" />Parsing…</Badge>;
  return <div><Badge tone="good"><CheckCircle2 className="h-3 w-3" />{r.confirmedAt ? 'Confirmed' : 'Parsed'}</Badge>{r.parse && <p className="mt-1 text-xs text-ink-500">{r.parse.fields} fields · {Math.round(r.parse.confidence * 100)}%{r.parse.method === 'rules' ? ' · rules' : ''}</p>}</div>;
}

function LiveResumes() {
  const { me, resumes, uploadResume, reparseResume, setDefaultResume, deleteResume, toast } = useApp();
  const [drag, setDrag] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [review, setReview] = useState(null);
  const [preview, setPreview] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const fileRef = useRef();
  const active = resumes.find((r) => r.id === activeId);
  // Warn before uploading if the resume reader is offline (otherwise parsing would just fail after retries).
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.system.health(), refetchInterval: 15000, retry: false });
  const aiDown = health.data && health.data.ai !== 'up';

  const openReview = async (id) => {
    try { const { resume } = await api.resumes.get(id); if (resume.parsed) setReview(resume); else toast('This is demo data without parsed fields.'); } catch (e) { toast(e.message, 'bad'); }
  };
  // When the upload in progress finishes, open the review straight away.
  useEffect(() => {
    if (!active) return;
    if (active.state === 'parsed') { setActiveId(null); openReview(active.id); }
    if (active.state === 'failed') setActiveId(null);
   
  }, [active?.state]);

  const start = async (file) => {
    if (!file) return;
    if (!/\.(pdf|docx)$/i.test(file.name)) { toast('Upload a PDF or DOCX file.', 'bad'); return; }
    if (file.size > 5 * 1024 * 1024) { toast('Resumes must be 5 MB or smaller.', 'bad'); return; }
    try { const r = await uploadResume(file); setActiveId(r.id); } catch { /* shown */ }
    if (fileRef.current) fileRef.current.value = '';
  };
  const download = async (r) => {
    try { const { url } = await api.resumes.fileUrl(r.id); window.open(url, '_blank', 'noopener'); } catch (e) { toast(e.message, 'bad'); }
  };
  const progress = active && { running: true, steps: LIVE_STEPS.map(([, label]) => label), step: stepIndex(active.step || 'uploaded') };

  return (
    <div className="space-y-6">
      <PageHeader title="Resumes" subtitle="Upload versions for different roles. Every upload is parsed by AI; you review the result before it touches your profile." />
      {aiDown && <div role="alert" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">The resume reader (AI service) is offline right now, so new uploads can’t be parsed. You can still upload; press <b>Try again</b> on the resume once it’s back.</div>}
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); start(e.dataTransfer.files[0]); }}
        className={`card flex flex-col items-center justify-center border-2 border-dashed px-6 py-10 text-center transition-colors ${drag ? 'border-brand-500 bg-brand-50' : 'border-ink-200'}`}>
        {progress ? <div className="w-full max-w-md text-left"><p className="mb-2 text-sm font-medium">{active.name}</p><AIProgress state={progress} /></div> : (
          <>
            <div className="rounded-full bg-brand-50 p-3"><UploadCloud className="h-6 w-6 text-brand-700" /></div>
            <p className="mt-3 text-sm font-medium">Drag and drop your resume, or <button className="text-brand-700 underline" onClick={() => fileRef.current.click()}>browse</button></p>
            <p className="mt-1 text-xs text-ink-500">PDF or DOCX, up to 5 MB. Two-column layouts and scanned PDFs (OCR) are supported.</p>
            <input ref={fileRef} data-testid="resume-input" type="file" accept=".pdf,.docx" className="hidden" onChange={(e) => start(e.target.files[0])} />
          </>
        )}
      </div>

      <Card>
        <CardHeader title="Your resume versions" subtitle="The default resume is used for applications and recommendations" />
        {resumes.length === 0 ? <EmptyState icon={FileText} title="No resumes yet" body="Upload your first resume: AI reads it and fills in your profile after you review it." /> : (
          <Table head={<><Th>File</Th><Th>Uploaded</Th><Th>AI score</Th><Th>Status</Th><Th /></>}>
            {resumes.map((r) => (
              <tr key={r.id} className="hover:bg-ink-50/50">
                <Td><div className="flex items-center gap-3"><div className="rounded-md bg-rose-50 p-2 text-rose-600"><FileText className="h-4 w-4" /></div><div><p className="font-medium">{r.name}</p><p className="text-xs text-ink-500">v{r.version} · {r.size} · {r.pages} page{r.pages > 1 ? 's' : ''}</p></div>{r.isDefault && <Badge tone="brand"><Star className="h-3 w-3" />Default</Badge>}</div></Td>
                <Td className="text-ink-600">{fmtDate(r.uploaded)}</Td>
                <Td>{r.overall != null ? <><span className={`font-semibold ${scoreColor(r.overall)}`}>{r.overall}</span><span className="text-ink-400">/100</span></> : <span className="text-xs text-ink-400" title="Resume scoring arrives with resume analysis">—</span>}</Td>
                <Td><StatusCell r={r} onRetry={() => reparseResume(r.id).then(() => setActiveId(r.id)).catch(() => {})} /></Td>
                <Td className="text-right">
                  <div className="flex justify-end gap-1">
                    {r.state === 'parsed' && r.parse && <Button size="sm" variant="ghost" icon={ListChecks} onClick={() => openReview(r.id)}>Review</Button>}
                    <Menu trigger={<Button size="sm" variant="ghost" icon={MoreHorizontal} aria-label={`Actions for ${r.name}`} />} items={[
                      { label: 'Preview', icon: Eye, onClick: () => setPreview(r) },
                      { label: 'View AI analysis', icon: Gauge, onClick: () => (window.location.hash = '#/student/resume-analysis') },
                      ...(r.isDefault ? [] : [{ label: 'Set as default', icon: Star, onClick: () => setDefaultResume(r.id).then(() => toast(`${r.name} is now your default resume`)).catch(() => {}) }]),
                      ...(r.hasFile ? [{ label: 'Download', icon: Download, onClick: () => download(r) }] : []),
                      '-',
                      { label: 'Delete', icon: Trash2, danger: true, onClick: () => setConfirmDelete(r) },
                    ]} />
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Modal open={!!preview} onClose={() => setPreview(null)} size="lg" title={preview?.name} subtitle={`Version ${preview?.version} · uploaded ${fmtDate(preview?.uploaded)} · shown as your profile`}
        footer={<>{preview?.hasFile && <Button icon={Download} onClick={() => download(preview)}>Download original</Button>}<Link to="/student/resume-analysis"><Button variant="ai">See AI analysis</Button></Link></>}>
        <div className="bg-ink-100 p-3 sm:p-6"><ResumeDocument cand={me} /></div>
      </Modal>
      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} size="sm" title="Delete this resume?" subtitle={confirmDelete?.name}
        footer={<><Button onClick={() => setConfirmDelete(null)}>Keep it</Button><Button variant="danger" onClick={() => { const r = confirmDelete; setConfirmDelete(null); deleteResume(r.id).then(() => toast('Resume deleted')).catch(() => {}); }}>Delete</Button></>}>
        <p className="text-sm text-ink-600">The file and its parsed data are removed. Your profile and past applications stay as they are.</p>
      </Modal>
      {review && <ResumeReview resume={review} onClose={() => setReview(null)} />}
    </div>
  );
}
