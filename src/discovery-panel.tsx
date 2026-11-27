import { ArrowUpRight, Check, MapPin, Plus, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  availableListings, feeds, manualInterval, readDiscoveryCache, refreshDiscovery, refreshInterval, sameListing,
  type Listing,
} from './job-discovery';
import { arrangementLabels, includesQuery, locationMatch, score, type Evidence, type Role } from './match';

const timeLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const filters = [['all', 'All UK roles'], ['remote-uk', 'UK remote'], ['midlands', 'Midlands'], ['hybrid', 'Hybrid']] as const;

export function useJobDiscovery() {
  const [cache, setCache] = useState(readDiscoveryCache);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const cacheRef = useRef(cache);
  const running = useRef(false);

  const refresh = useCallback(async (manual = false) => {
    if (running.current) return;
    const cached = readDiscoveryCache();
    if (cached.lastChecked > cacheRef.current.lastChecked) {
      cacheRef.current = cached;
      setCache(cached);
    }
    if (Date.now() - cacheRef.current.lastChecked < (manual ? manualInterval : refreshInterval)) {
      if (manual) setMessage('Feeds were checked in the last minute. Try again shortly.');
      return;
    }
    running.current = true;
    setBusy(true);
    setMessage('');
    const next = await refreshDiscovery(cacheRef.current);
    cacheRef.current = next;
    setCache(next);
    running.current = false;
    setBusy(false);
  }, []);

  useEffect(() => {
    function checkIfVisible() {
      if (!document.hidden) void refresh();
    }
    checkIfVisible();
    document.addEventListener('visibilitychange', checkIfVisible);
    const timer = window.setInterval(checkIfVisible, manualInterval);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkIfVisible);
    };
  }, [refresh]);

  return { cache, listings: availableListings(cache), busy, message, refresh };
}

type Discovery = ReturnType<typeof useJobDiscovery>;

export default function DiscoveryPanel({ discovery, roles, evidence, canSave, onSave, onOpen }: {
  discovery: Discovery;
  roles: Role[];
  evidence: Map<string, Evidence>;
  canSave: boolean;
  onSave: (role: Role) => Promise<void>;
  onOpen: (role: Role) => void;
}) {
  const { cache, listings, busy, message, refresh } = discovery;
  const [location, setLocation] = useState<typeof filters[number][0]>('all');
  const [query, setQuery] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const failed = feeds.filter(feed => cache.results[feed.key]?.failed);
  const results = listings
    .filter(({ role }) => locationMatch(role, location) && includesQuery(role, query))
    .map(listing => ({ listing, fit: evidence.size ? score(listing.role, evidence).value : null }))
    .sort((a, b) => Number(b.listing.titleMatch) - Number(a.listing.titleMatch)
      || (b.fit ?? -1) - (a.fit ?? -1)
      || b.listing.published - a.listing.published
      || a.listing.role.title.localeCompare(b.listing.role.title));

  async function save(listing: Listing) {
    if (saving) return;
    setSaving(listing.role.id);
    setSaveError('');
    try {
      await onSave(listing.role);
    } catch {
      setSaveError('This role could not be saved to your browser. Check that site storage is available.');
    } finally {
      setSaving(null);
    }
  }

  return <section className="workspace discovery" aria-labelledby="discovery-heading">
    <div className="workspace-head">
      <div><h2 id="discovery-heading">Discover jobs</h2><p>Senior C#/.NET listings from Jobicy and selected employer career feeds.</p></div>
      <button className="button button-outline" disabled={busy} onClick={() => void refresh(true)}><RefreshCw size={15} />{busy ? 'Checking feeds…' : 'Refresh listings'}</button>
    </div>
    <div className="workspace-controls">
      <div className="filters" role="group" aria-label="Filter discovered jobs by location">
        {filters.map(([id, label]) => <button key={id} type="button" aria-pressed={location === id} onClick={() => setLocation(id)}>{label}</button>)}
      </div>
      <label className="search"><Search size={17} /><input type="search" aria-label="Search discovered jobs" placeholder="Search discovered jobs" value={query} onChange={event => setQuery(event.target.value)} /></label>
    </div>
    <div className="discovery-status" role="status">
      <span>{results.length} {results.length === 1 ? 'listing' : 'listings'}{busy ? ' · Checking feeds' : cache.lastChecked ? ` · Checked ${timeLabel.format(cache.lastChecked)}` : ''}</span>
      {message && <span>{message}</span>}
      {!!failed.length && <span>Couldn’t refresh {failed.map(feed => feed.label).join(', ')}. Recent cached results may still appear.</span>}
    </div>
    {saveError && <p className="load-note" role="alert">{saveError}</p>}
    {!results.length && <div className="card empty">
      <Search size={24} />
      <h3>{busy ? 'Checking job feeds' : failed.length === feeds.length ? 'Job feeds unavailable' : 'No matching listings'}</h3>
      <p>{busy ? 'Results will appear here as soon as the check finishes.' : location !== 'all' || query ? 'Try another location or keyword.' : failed.length === feeds.length ? 'Try refreshing when the feeds are available again.' : 'The connected sources have no matching listings right now.'}</p>
    </div>}
    <div className="discovery-grid">
      {results.map(({ listing, fit }) => {
        const { role, published, titleMatch, cached } = listing;
        const saved = roles.find(item => sameListing(item, role));
        return <article className="card discovery-card" key={role.id}>
          <div className="discovery-card-heading">
            <div><p className="discovery-company">{role.company}</p><h3>{role.title}</h3></div>
            {fit !== null && <span className="fit-value good" aria-label={`Estimated experience match ${fit}%`}>{fit}% fit</span>}
          </div>
          <div className="discovery-location"><MapPin size={14} /><span>{role.location || 'Location unconfirmed'} · {arrangementLabels[role.arrangement]}</span></div>
          <p className="discovery-summary">{role.summary || 'Open the listing for the full description.'}</p>
          <div className="discovery-skills">
            <span className={`stage-pill ${titleMatch ? 'stage-ready' : 'stage-verify'}`}>{titleMatch ? 'C#/.NET in title' : 'C#/.NET mentioned'}</span>
            {role.requirements.slice(1, 6).map(item => <span className="stage-pill" key={item.name}>{item.name}</span>)}
          </div>
          <div className="discovery-meta"><span>{role.source}{published > 0 ? ` · ${dateLabel.format(published)}` : ''}{cached ? ' · Cached' : ''}</span>{role.salary && <span>{role.salary}</span>}</div>
          <div className="discovery-actions">
            <a href={role.url} target="_blank" rel="noopener noreferrer" className="button button-outline">Open listing <ArrowUpRight size={14} /></a>
            {saved
              ? <button className="button button-outline" onClick={() => onOpen(saved)}><Check size={15} /> View in shortlist</button>
              : <button className="button button-submit" disabled={!canSave || saving !== null} onClick={() => void save(listing)}><Plus size={15} />{saving === role.id ? 'Saving…' : 'Save to shortlist'}</button>}
          </div>
        </article>;
      })}
    </div>
    <p className="discovery-note">Check the listing for current availability and exact requirements. Fit scores use technologies detected in the advert and your local match profile.</p>
  </section>;
}
