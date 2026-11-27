'use client';

import {
  ArrowDownWideNarrow, ArrowRight, ArrowUpRight, BriefcaseBusiness, Check,
  ChevronRight, CircleHelp, CodeXml, Crosshair, FileQuestion, ListChecks,
  HardDrive, MapPin, Plus, Search, Settings2, Sparkles,
} from 'lucide-react';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  arrangementLabels, emptyProfile, includesQuery, indexEvidence, locationMatch, missingDetails,
  rankRoles, regionLabels, stageLabels, levelLabels, weightLabels, type Role,
} from './match';
import { exportBoard, hasProfile, importBoard, loadBoard, saveDiscoveredRole, storageKey, type BoardData } from './role-store';
import { Dialog, RoleEditor } from './role-editor';
import DiscoveryPanel, { useJobDiscovery } from './discovery-panel';

const filters = [
  { id: 'all', label: 'All locations' },
  { id: 'remote-uk', label: 'UK remote' },
  { id: 'midlands', label: 'Midlands' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'unknown', label: 'Unconfirmed' },
];

const markColours = ['sage', 'lilac', 'sky', 'sand', 'lavender', 'peach', 'steel'];

function Brand({ company, large = false }: { company: string; large?: boolean }) {
  const mark = company.slice(0, 2).toUpperCase();
  const colour = Array.from(company).reduce((total, character) => total + character.charCodeAt(0), 0);
  const hue = markColours[colour % markColours.length];
  return <span aria-hidden="true" className={`mark ${hue} ${large ? 'mark-large' : ''}`}>{mark}</span>;
}

type Ranked = ReturnType<typeof rankRoles>[number];

function FitScore({ fit }: { fit: Ranked['fit'] }) {
  const tone = fit.value === null ? 'neutral' : fit.value >= 90 ? 'strong' : fit.value >= 70 ? 'good' : 'low';
  return <span className={`fit-value ${tone}`}>{fit.value === null ? '—' : `${fit.value}%`}</span>;
}

function RoleDetails({ item, onEdit, disabled }: { item: Ranked; onEdit: () => void; disabled: boolean }) {
  const { role, fit } = item;
  const missing = missingDetails(role);
  const actions = {
    verify: 'Confirm the vacancy is open and the location works for you.',
    ready: 'Review your CV against the requirements and prepare your application.',
    applied: 'Track any response from the employer in your notes.',
    interviewing: 'Use the evidence below to prepare examples for your interview.',
    closed: 'This role is marked closed.',
  };
  return <article className="card detail" aria-label="Selected role" id="selected-role">
    <div className="detail-head">
      <div className="detail-company">
        <Brand company={role.company} large />
        <div className="company-details"><span>{role.company}</span><div className="detail-location"><MapPin size={13} />{role.location || (role.region !== 'unknown' ? regionLabels[role.region] : 'Location unconfirmed')}</div></div>
      </div>
      <button className="button button-outline edit-button" onClick={onEdit} disabled={disabled}><Settings2 size={15} /> Review role</button>
    </div>
    <h2>{role.title}</h2>
    <div className="pills">
      <span className={`stage-pill stage-${role.stage}`}>{stageLabels[role.stage]}</span>
      <span className="stage-pill">{arrangementLabels[role.arrangement]}</span>
    </div>
    <p className="role-summary">{role.summary || 'Role description has not been added.'}</p>

    <div className="match-panel">
      <div className="match-label"><Crosshair size={18} /><span>Experience match</span></div>
      <FitScore fit={fit} />
      <div className="progress-track" aria-hidden="true"><div style={{ width: `${fit.value ?? 0}%` }} /></div>
      <small>{fit.rows.length ? `Based on ${fit.rows.length} captured ${fit.rows.length === 1 ? 'requirement' : 'requirements'}` : 'Add requirements to calculate a score'}</small>
    </div>

    <div className="detail-section">
      <div className="section-title"><h3>Technology and skills</h3><span>{fit.direct} direct · {fit.related} transferable · {fit.unverified} unverified</span></div>
      <div className="requirements">
        {fit.rows.map(row => <div className="requirement" key={row.name}>
          <span className={`verdict-icon ${row.match}`} aria-hidden="true">{row.match === 'direct' ? <Check size={13} /> : row.match === 'related' ? <span>~</span> : <span>?</span>}</span>
          <div className="requirement-text"><strong>{row.name}</strong><p>{row.description}</p></div>
          <div className={`verdict ${row.match}`}>{levelLabels[row.match]}<small>{weightLabels[row.weight]}</small></div>
        </div>)}
        {!fit.rows.length && <p className="empty-small">Technical requirements have not been shared.</p>}
      </div>
    </div>

    <div className="detail-section role-facts">
      <h3>Role information</h3>
      <dl>
        <div><dt>Salary</dt><dd>{role.salary || 'Not shared'}</dd></div>
        <div><dt>Listing</dt><dd>{role.url ? <a href={role.url} target="_blank" rel="noopener noreferrer">Open listing <ArrowUpRight size={13} /></a> : 'Link not shared'}</dd></div>
        <div><dt>Source</dt><dd>{role.source}</dd></div>
      </dl>
      {missing.length > 0 && <div className="missing-note"><CircleHelp size={16} /><div><strong>Details to verify</strong><p>{missing.join(' · ')}</p></div></div>}
    </div>
    {role.notes && <div className="detail-section"><h3>Review notes</h3><p className="notes">{role.notes}</p></div>}
    <div className="next-step"><ArrowRight size={16} /><div><strong>Next step</strong><span>{actions[role.stage]}</span></div></div>
  </article>;
}

export default function Board() {
  const [{ roles, profile }, setData] = useState<BoardData>({ roles: [], profile: emptyProfile });
  const [selected, setSelected] = useState<string>();
  const evidenceByName = useMemo(() => indexEvidence(profile), [profile]);
  const [view, setView] = useState<'shortlist' | 'discover'>('shortlist');
  const discovery = useJobDiscovery();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('priority');
  const [editor, setEditor] = useState<Role | 'new' | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [announcement, setAnnouncement] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  const backupInput = useRef<HTMLInputElement>(null);

  function refresh() {
    try {
      setData(loadBoard());
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }

  useEffect(() => {
    refresh();
    function onStorage(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) refresh();
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function downloadBackup() {
    try {
      const url = URL.createObjectURL(new Blob([exportBoard()], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `dotnet-job-match-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupMessage('Backup downloaded.');
    } catch {
      setBackupMessage('The backup could not be downloaded.');
    }
  }

  async function restoreBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a backup under 10 MB.');
      const result = await importBoard(await file.text());
      setData(result.data);
      const messages = [`Imported ${result.imported} ${result.imported === 1 ? 'role' : 'roles'}.`];
      if (result.profileImported) messages.push('Match profile imported.');
      if (result.conflicts) messages.push(`Kept ${result.conflicts} conflicting local ${result.conflicts === 1 ? 'edit' : 'edits'}.`);
      if (result.profileConflict) messages.push('Kept the local match profile.');
      setBackupMessage(messages.join(' '));
    } catch (error) {
      setBackupMessage(error instanceof Error ? error.message : 'The backup could not be imported.');
    }
  }

  const ranked = rankRoles(roles, sort, evidenceByName);
  const filtered = ranked.filter(({ role }) => locationMatch(role, filter) && includesQuery(role, query));
  const active = filtered.find(({ role }) => role.id === selected) ?? filtered[0];
  const ready = roles.filter(role => role.stage === 'ready').length;
  const needsChecking = roles.filter(role => role.stage === 'verify').length;
  const strong = ranked.filter(({ role, fit }) => role.stage !== 'closed' && (fit.value ?? 0) >= 90 && fit.rows.length >= 3).length;
  const metrics = [
    { label: 'Tracked roles', value: roles.length, caption: 'Including saved and closed roles', icon: BriefcaseBusiness, colour: 'blue' },
    { label: 'Strong matches', value: strong, caption: '90%+ across 3+ requirements', icon: Crosshair, colour: 'green' },
    { label: 'Ready to apply', value: ready, caption: 'Marked ready by you', icon: ListChecks, colour: 'purple' },
    { label: 'Vacancies to verify', value: needsChecking, caption: 'Current status unconfirmed', icon: FileQuestion, colour: 'amber' },
  ];

  function saved(role: Role, latest: BoardData) {
    setData(latest);
    if (!locationMatch(role, filter) || !includesQuery(role, query)) {
      setQuery('');
      setFilter('all');
    }
    setSelected(role.id);
    setEditor(null);
    setAnnouncement(`${role.company} role saved.`);
  }

  async function saveListing(role: Role) {
    const result = await saveDiscoveredRole(role);
    setData(result.data);
    setAnnouncement(result.added ? `${role.title} saved to your shortlist.` : 'This listing is already in your shortlist.');
  }

  function openListingRole(role: Role) {
    setView('shortlist');
    setFilter('all');
    setQuery('');
    setSelected(role.id);
  }

  function selectRole(id: string) {
    setSelected(id);
    if (window.matchMedia('(max-width: 820px)').matches) {
      document.getElementById('selected-role')?.scrollIntoView({ block: 'start' });
    }
  }

  return <>
    <header className="topbar">
      <div className="wrap nav">
        <div className="site-brand"><span className="logo"><CodeXml size={23} /></span><span>.NET Job Match<small>Career workspace</small></span></div>
        <div className="nav-actions">
          <span className="privacy"><HardDrive size={13} /> Browser storage</span>
          <button className="button button-outline experience" onClick={() => setProfileOpen(true)}><CircleHelp size={15} /> <span>Match profile</span></button>
        </div>
      </div>
    </header>
    <main className="wrap main">
      <section className="hero">
        <div className="hero-art" aria-hidden="true"><div className="orbit ring-1"/><div className="orbit ring-2"/><div className="orbit ring-3"/><div className="orbit ring-4"/><span className="orbit-dot dot-a"/><span className="orbit-dot dot-b"/><span className="orbit-dot dot-c"/><div className="orbit-core"><CodeXml size={40} strokeWidth={1.5} /></div></div>
        <div className="hero-content">
          <div className="eyebrow"><span /> SENIOR ENGINEERING SEARCH</div>
          <h1>.NET Job Match Board</h1>
          <p>Compare roles with your experience and decide which applications to work on first.</p>
        </div>
        <button className="button button-primary hero-button" onClick={() => setEditor('new')} disabled={loadState !== 'ready'}><Plus size={19} /> Add a role</button>
      </section>

      <section className="metrics" aria-label="Board summary">
        {metrics.map(({ label, value, caption, icon: Icon, colour }) => <div className="card metric" key={label}>
          <span className={`metric-icon ${colour}`}><Icon size={19} /></span>
          <div className="metric-content"><span>{label}</span><strong>{value}</strong><small>{caption}</small></div>
        </div>)}
      </section>

      {loadState === 'error' && <div className="load-note" role="status"><span>The saved board could not be loaded. Check this browser’s site storage settings.</span><button className="button button-outline" onClick={refresh}>Retry</button></div>}
      <p className="sr-only" aria-live="polite">{loadState === 'loading' ? 'Loading saved roles.' : announcement}</p>

      <nav className="board-views" aria-label="Job board views">
        <button type="button" aria-pressed={view === 'shortlist'} onClick={() => setView('shortlist')}><ListChecks size={17} /> Shortlist</button>
        <button type="button" aria-pressed={view === 'discover'} onClick={() => setView('discover')}><Search size={17} /> Discover jobs{discovery.listings.length > 0 && <span>{discovery.listings.length}</span>}</button>
      </nav>
      {view === 'discover' ? <DiscoveryPanel discovery={discovery} roles={roles} evidence={evidenceByName}
        canSave={loadState === 'ready'} onSave={saveListing} onOpen={openListingRole} />
        : <section className="workspace" aria-labelledby="shortlist">
        <div className="workspace-head"><div><h2 id="shortlist">Role shortlist</h2><p>Filter by working location or open a role to see the match breakdown.</p></div><label className="search"><Search size={17} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search roles or skills" aria-label="Search roles or skills" /></label></div>
        <div className="workspace-controls">
          <div className="filters" role="group" aria-label="Filter by location">
            {filters.map(item => <button type="button" key={item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.id === 'all' && <MapPin size={14} />}{item.label}</button>)}
          </div>
          <label className="sort"><ArrowDownWideNarrow size={16} /><span className="sr-only">Sort roles</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="priority">Application priority</option><option value="fit">Experience match</option><option value="company">Company A–Z</option></select></label>
        </div>

        <div className="columns">
          <div className="card role-list">
            <div className="list-head"><span>{filtered.length} {filtered.length === 1 ? 'role' : 'roles'}</span><span>{sort === 'priority' ? 'Priority order' : sort === 'fit' ? 'Highest fit first' : 'Company name'}</span></div>
            {filtered.map((item, index) => {
              const { role, fit } = item;
              const location = role.arrangement === 'remote-uk' ? 'UK remote' : role.location || (role.region !== 'unknown' ? regionLabels[role.region] : 'Location unconfirmed');
              return <button className={`role-row ${active?.role.id === role.id ? 'selected' : ''}`} key={role.id} onClick={() => selectRole(role.id)} aria-current={active?.role.id === role.id ? 'true' : undefined}>
                <span className="rank">{String(index + 1).padStart(2, '0')}</span>
                <Brand company={role.company} />
                <span className="role-text"><span className="row-company">{role.company}</span><strong>{role.title}</strong><span className="row-location"><MapPin size={12} />{location}{role.location && role.arrangement === 'hybrid' ? ' · Hybrid' : ''}</span></span>
                <span className="row-score"><FitScore fit={fit} /><span>{stageLabels[role.stage]}</span></span>
                <ChevronRight className="row-chevron" size={16} />
              </button>;
            })}
            {!roles.length && <div className="empty"><BriefcaseBusiness size={24} /><h3>No roles yet</h3><p>Discover live listings, add a role, or import your job board data.</p><button className="button button-outline" disabled={loadState !== 'ready'} onClick={() => backupInput.current?.click()}>Import job board data</button></div>}
            {roles.length > 0 && !filtered.length && <div className="empty"><Search size={24} /><h3>No matching roles</h3><p>{query ? 'Try a different search or clear the filters.' : 'Roles with confirmed details for this location will appear here.'}</p><button className="button button-outline" onClick={() => { setFilter('all'); setQuery(''); }}>Clear filters</button></div>}
          </div>
          {active
            ? <RoleDetails item={active} onEdit={() => setEditor(active.role)} disabled={loadState !== 'ready'} />
            : <div className="card empty-detail"><MapPin size={24} /><h3>No role selected</h3><p>{roles.length ? 'Choose another location filter to review a role.' : 'Role details and scores will appear here.'}</p></div>}
        </div>
      </section>}
    </main>
    <footer className="wrap footer">
      <div><span><HardDrive size={13} /> Roles and edits are saved in this browser.</span><p role="status">{backupMessage}</p></div>
      <div className="footer-actions">
        <input ref={backupInput} type="file" accept=".json,application/json" hidden onChange={restoreBackup} />
        <button className="text-button" disabled={loadState !== 'ready'} onClick={() => backupInput.current?.click()}>Import backup</button>
        <button className="text-button" disabled={loadState !== 'ready'} onClick={downloadBackup}>Export backup</button>
        <button className="text-button" onClick={() => setProfileOpen(true)}>How scoring works <ArrowRight size={14} /></button>
      </div>
    </footer>
    {editor && <RoleEditor role={editor === 'new' ? null : editor} evidenceNames={Object.keys(profile.evidence)} onClose={() => setEditor(null)} onSave={saved} />}
    {profileOpen && <Dialog title="Your match profile" onClose={() => setProfileOpen(false)}>
      <p className="dialog-intro">{hasProfile(profile) ? 'Experience evidence used to score your roles.' : 'Import a board data file to load an experience profile. You can also set a match level for each requirement when reviewing a role.'}</p>
      {profile.areas.length > 0 && <div className="profile-grid">{profile.areas.map(([label, description], index) => <div key={`${label}-${index}`}><strong>{label}</strong><p>{description}</p></div>)}</div>}
      <div className="scoring-note"><Sparkles size={18} /><div><h3>How scoring and ranking work</h3>
        <p>Core requirements carry 3 points, supporting requirements 2 and desirable requirements 1. A direct match earns full points, transferable experience earns half and evidence needed earns zero. The score is the share of available points for captured requirements. Roles without captured requirements are unscored.</p>
        <p>Application priority puts ready roles first, then vacancies to verify, then interviewing, applied and closed roles. Within each stage, higher scores rank first. Ties favour roles with more captured requirements, then sort by company name.</p>
      </div></div>
    </Dialog>}
  </>;
}
