'use client';

import { Plus, Trash2, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import {
  arrangementLabels, emptyRole, levelLabels, normaliseName, regionLabels, suggestedRequirements,
  stageLabels, type Requirement, type Role, type RoleDetails, type Weight,
} from './match';
import { saveRole, type BoardData } from './role-store';

export function Dialog({ title, children, onClose, busy = false }: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} aria-labelledby={id} onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="dialog-header"><h2 id={id}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose} disabled={busy}><X size={20} /></button></div>
    {children}
  </dialog>;
}

export function RoleEditor({ role, evidenceNames, onClose, onSave }: {
  role: Role | null;
  evidenceNames: string[];
  onClose: () => void;
  onSave: (role: Role, data: BoardData) => void;
}) {
  const [form, setForm] = useState<RoleDetails>(() => role ?? emptyRole);
  const [id] = useState(() => role?.id ?? crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const idList = useId();

  function set<K extends keyof RoleDetails>(key: K, value: RoleDetails[K]) {
    setForm(previous => ({ ...previous, [key]: value }));
  }
  function setRequirement(index: number, patch: Partial<Requirement>) {
    set('requirements', form.requirements.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError('');
    if (!form.company.trim() || !form.title.trim()) {
      setError('Enter a company and role title.');
      return;
    }
    if (form.url && !/^https?:\/\//i.test(form.url.trim())) {
      setError('Enter a listing link beginning with https:// or http://.');
      return;
    }
    const names = form.requirements.map(item => normaliseName(item.name));
    if (names.some(name => !name) || new Set(names).size < names.length) {
      setError('Each technology requirement needs a unique name.');
      return;
    }
    if (form.arrangement === 'remote-uk' && form.region === 'outside-uk') {
      setError('For a UK remote role, choose a UK region or leave the region unconfirmed.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveRole(id, role?.version ?? 0, form);
      onSave(saved.role, saved.data);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'This role could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return <Dialog title={role ? 'Review role' : 'Add a role'} onClose={onClose} busy={saving}>
    <form onSubmit={submit} className="role-form">
      <div className="form-grid">
        <label>Company<input required maxLength={120} value={form.company} onChange={e => set('company', e.target.value)} /></label>
        <label>Role title<input required maxLength={150} value={form.title} onChange={e => set('title', e.target.value)} /></label>
        <label>Working arrangement<select value={form.arrangement} onChange={e => set('arrangement', e.target.value as RoleDetails['arrangement'])}>
          {Object.entries(arrangementLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Region<select value={form.region} onChange={e => set('region', e.target.value as RoleDetails['region'])}>
          {Object.entries(regionLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Location <small>optional</small><input maxLength={120} placeholder="e.g. Nottingham" value={form.location} onChange={e => set('location', e.target.value)} /></label>
        <label>Application stage<select value={form.stage} onChange={e => set('stage', e.target.value as RoleDetails['stage'])}>
          {Object.entries(stageLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Listing link <small>optional</small><input type="url" maxLength={2048} placeholder="https://" value={form.url} onChange={e => set('url', e.target.value)} /></label>
        <label>Salary <small>optional</small><input maxLength={120} placeholder="e.g. £75,000–£85,000" value={form.salary} onChange={e => set('salary', e.target.value)} /></label>
        <label className="full-field">Role description <small>optional</small><textarea rows={3} maxLength={2000} value={form.summary} onChange={e => set('summary', e.target.value)} /></label>
      </div>

      <fieldset className="tech-inputs">
        <legend>Technology and skills</legend>
        <p>Add the requirements you have. Choose a weight and use your match profile or set the match level yourself.</p>
        <datalist id={idList}>{[...new Set([...evidenceNames, ...suggestedRequirements])].map(name => <option key={name} value={name} />)}</datalist>
        {form.requirements.map((item, index) => <div className="requirement-input" key={index}>
          <label><span className="sr-only">Requirement {index + 1}</span><input required maxLength={100} list={idList} placeholder="e.g. Kubernetes" value={item.name} onChange={e => setRequirement(index, { name: e.target.value })} /></label>
          <label><span className="sr-only">Weight for requirement {index + 1}</span><select value={item.weight} onChange={e => setRequirement(index, { weight: Number(e.target.value) as Weight })}>
            <option value="3">Core</option><option value="2">Supporting</option><option value="1">Desirable</option>
          </select></label>
          <label><span className="sr-only">Match for requirement {index + 1}</span><select value={item.level ?? ''} onChange={e => setRequirement(index, { level: e.target.value as Requirement['level'] || undefined })}>
            <option value="">Use match profile</option>{Object.entries(levelLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <button type="button" className="icon-button" aria-label={`Remove requirement ${index + 1}`} onClick={() => set('requirements', form.requirements.filter((_, i) => i !== index))}><Trash2 size={16} /></button>
        </div>)}
        <button type="button" className="button button-outline" disabled={form.requirements.length >= 25} onClick={() => set('requirements', [...form.requirements, { name: '', weight: 3 }])}><Plus size={15} /> Add requirement</button>
      </fieldset>
      <label className="notes-input">Review notes <small>optional</small><textarea rows={3} maxLength={3000} value={form.notes} onChange={e => set('notes', e.target.value)} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="button button-outline" onClick={onClose} disabled={saving}>Cancel</button><button className="button button-submit" disabled={saving}>{saving ? 'Saving…' : 'Save role'}</button></div>
    </form>
  </Dialog>;
}
