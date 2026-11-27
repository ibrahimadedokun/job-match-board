import { emptyRole, type Arrangement, type Region, type Requirement, type Role } from './match';

export type Listing = { role: Role; published: number; titleMatch: boolean };
type Format = 'greenhouse' | 'lever' | 'jobicy';
type Feed = { key: string; label: string; format: Format; endpoint: string };

function greenhouse(key: string, label: string): Feed {
  return { key, label, format: 'greenhouse', endpoint: `https://boards-api.greenhouse.io/v1/boards/${key}/jobs?content=true` };
}

export const feeds: Feed[] = [
  { key: 'jobicy', label: 'Jobicy', format: 'jobicy', endpoint: 'https://jobicy.com/api/jobs?count=100&geo=uk&industry=engineering' },
  { key: 'zopa', label: 'Zopa', format: 'lever', endpoint: 'https://api.lever.co/v0/postings/zopa?mode=json' },
  greenhouse('xdesign', 'CreateFuture'),
  greenhouse('trgscreen', 'TRG Screen'),
  greenhouse('connectwise', 'ConnectWise'),
  greenhouse('joblogic', 'Joblogic'),
  greenhouse('nexgencloud', 'NexGen Cloud'),
  greenhouse('beauhurst', 'Beauhurst'),
];

const dotnet = /\bc#(?![a-z0-9])|(?<![a-z0-9])\.net\b|\bdotnet\b|\basp\.net\b/i;
const seniorTitle = /\b(senior|sr\.?|lead|staff|principal)\b/i;
const softwareTitle = /\b(software|back[- ]?end|full[- ]?stack|developers?|programmers?|\.net|dotnet)\b|c#|\bplatform engineer\b/i;
const excludedTitle = /\b(junior|graduate|internship|intern|trainee|apprentice)\b/i;
const midlands = /\b(midlands|nottingham(?:shire)?|derby(?:shire)?|leicester(?:shire)?|birmingham|coventry|wolverhampton|solihull|warwick(?:shire)?|stafford(?:shire)?|stoke-on-trent|worcester(?:shire)?|northampton(?:shire)?|lincoln(?:shire)?|rutland|shropshire|telford|hereford(?:shire)?|dudley|walsall|burton upon trent)\b/i;
const foreignPlace = /\b(united states|usa|alabama|al|ontario|canada|australia|nsw)\b/i;
const explicitUK = /\b(uk|united kingdom|great britain|england|scotland|wales|northern ireland)\b/i;
const uk = /\b(uk|united kingdom|great britain|england|scotland|wales|northern ireland|belfast|london|manchester|glasgow|edinburgh|leeds|cardiff|bristol|newcastle|cambridge|oxford|liverpool|sheffield|reading|milton keynes|brighton|southampton|bournemouth|bath|york|aberdeen)\b/i;
const hybridDescription = /\bhybrid[- ](?:working|work(?:place|ing)? model|working arrangements?|role|schedule|environment|approach|basis)\b|\b(?:this (?:is|role is)|we (?:operate|offer|follow)|location:)\s+(?:on\s+)?(?:a\s+)?hybrid\b|\b[1-5]\s+days?\s+(?:a|per|each)\s+week\s+in\s+(?:our|the)\s+office\b/i;
const remoteDescription = /\b(?:fully|100%)\s+remote\b|\bremote[- ]first\b|\b(?:remote\s*(?:within|in|across|[-,:(])\s*(?:the\s+)?(?:uk|united kingdom)|uk[- ]remote)\b/i;

type RawJob = {
  identifier: string; title: string; company: string; location: string; country: string;
  workplace: string; description: string; excerpt: string; salary: string;
  url: string; level: string; published: number; deadline?: number;
};

type Fields = Record<string, unknown>;
const fieldMap = (value: unknown): Fields => typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Fields : {};
const string = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const identifier = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : string(value);
function date(value: unknown) {
  const parsed = typeof value === 'number' ? value : Date.parse(string(value));
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 8.64e15 ? parsed : 0;
}

const entities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', pound: '£' };
function decodeEntities(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] !== '#') return Object.hasOwn(entities, code.toLowerCase()) ? entities[code.toLowerCase()] : entity;
    const point = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

// Feed descriptions may contain HTML or escaped HTML. Only plain text is rendered.
export function plainText(value: unknown) {
  return decodeEntities(decodeEntities(string(value).slice(0, 60000)))
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)\s*>/gi, ' ')
    .replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function listingKey(value: string) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || ['gh_src', 'lever-source', 'ref'].includes(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.host + url.pathname.replace(/\/$/, '') + url.search;
  } catch {
    return '';
  }
}

export function sameListing(a: Role, b: Role) {
  const key = listingKey(a.url);
  return a.id === b.id || Boolean(key && key === listingKey(b.url));
}

function safeUrl(value: unknown, jobicy: boolean) {
  const url = string(value);
  if (url.length > 2048 || !url.startsWith('https://') || !listingKey(url)) return '';
  if (jobicy && new URL(url).hostname !== 'jobicy.com') return '';
  return url;
}

function salaryLabel(item: Fields) {
  const low = typeof item.salaryMin === 'number' && item.salaryMin > 0 ? item.salaryMin : null;
  const high = typeof item.salaryMax === 'number' && item.salaryMax > 0 ? item.salaryMax : null;
  const currency = string(item.salaryCurrency);
  if (!/^[A-Z]{3}$/.test(currency) || (low === null && high === null)) return '';
  const format = new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 0 });
  const range = low !== null && high !== null && high !== low ? `${format.format(low)}–${format.format(high)}` : format.format((low ?? high)!);
  const qualifier = high === null ? 'From ' : low === null ? 'Up to ' : '';
  const period = string(item.salaryPeriod).slice(0, 20);
  return `${qualifier}${range}${period ? ` ${period}` : ''}`;
}

function readJob(value: unknown, feed: Feed): RawJob | null {
  const item = fieldMap(value);
  const base = { identifier: identifier(item.id), country: '', workplace: '', excerpt: '', salary: '', level: '' };
  if (feed.format === 'jobicy') return {
    ...base, title: plainText(item.jobTitle), company: plainText(item.companyName),
    location: plainText(item.jobGeo), workplace: 'remote', description: plainText(item.jobDescription),
    excerpt: plainText(item.jobExcerpt), salary: salaryLabel(item), level: string(item.jobLevel),
    url: safeUrl(item.url, true), published: date(item.pubDate),
  };
  if (feed.format === 'lever') return {
    ...base, title: plainText(item.text), company: feed.label,
    location: plainText(fieldMap(item.categories).location), country: string(item.country),
    workplace: string(item.workplaceType), description: plainText([
      item.openingPlain, item.descriptionBodyPlain || item.descriptionPlain,
      ...(Array.isArray(item.lists) ? item.lists.map(list => fieldMap(list).content) : []), item.additionalPlain,
    ].map(string).filter(Boolean).join(' ')),
    url: safeUrl(item.hostedUrl, false), published: date(item.createdAt),
  };
  if (item.internal_job_id === null) return null;
  return {
    ...base, title: plainText(item.title), company: feed.label, location: plainText(fieldMap(item.location).name),
    description: plainText(item.content), url: safeUrl(item.absolute_url, false), published: date(item.first_published),
    deadline: date(item.application_deadline),
  };
}

function classifyLocation(job: RawJob, feed: Feed): { region: Region; arrangement: Arrangement } | null {
  const label = job.location.trim();
  const explicit = explicitUK.test(label) || /^(GB|UK)$/i.test(job.country);
  const cityEligible = explicit || (!job.country && !foreignPlace.test(label));
  const inMidlands = cityEligible && midlands.test(label) && !/\bbirmingham[, ]+(?:alabama|al)\b/i.test(label);
  const inUK = explicit || (cityEligible && (inMidlands || uk.test(label)));
  const globalJobicy = feed.format === 'jobicy' && /^(anywhere|worldwide|global)$/i.test(label);
  if (!inUK && !globalJobicy) return null;

  const workplace = job.workplace.toLowerCase();
  const header = `${job.title} ${label}`;
  let arrangement: Arrangement = 'unknown';
  if (workplace === 'hybrid' || /\bhybrid\b/i.test(header)) arrangement = 'hybrid';
  else if (workplace === 'on-site' || workplace === 'onsite' || /\bon[- ]site\b/i.test(header)) arrangement = 'onsite';
  else if (workplace === 'remote' || /\bremote\b/i.test(header)) arrangement = 'remote-uk';
  else if (hybridDescription.test(job.description)) arrangement = 'hybrid';
  else if (remoteDescription.test(job.description)) arrangement = 'remote-uk';

  return { arrangement, region: inMidlands ? 'midlands' : /^(United Kingdom|UK|Great Britain|England)$/i.test(label) || globalJobicy ? 'uk-unspecified' : 'other-uk' };
}

const technology: [string, RegExp][] = [
  ['Backend APIs', /\b(?:rest(?:ful)?\s+apis?|backend apis?|web apis?)\b/i],
  ['Microservices', /\bmicroservices?\b/i],
  ['Azure', /\bazure\b(?!\s+devops\b)/i],
  ['AWS', /\b(?:aws|amazon web services)\b/i],
  ['GCP', /\b(?:gcp|google cloud)\b/i],
  ['Kubernetes', /\b(?:kubernetes|k8s)\b/i],
  ['CI/CD', /\b(?:ci\s*\/\s*cd|continuous (?:integration|delivery|deployment)|azure devops)\b/i],
  ['SQL', /\b(?:sql(?: server)?|postgres(?:ql)?|mysql)\b/i],
  ['Event-driven systems', /\b(?:event[- ]driven|asynchronous messaging)\b/i],
  ['Automated testing / TDD', /\b(?:automated testing|test[- ]driven development|tdd)\b/i],
  ['React', /\breact(?:\.js|js)?\b/i],
  ['TypeScript', /\btypescript\b/i],
  ['Terraform', /\bterraform\b/i],
  ['Java', /\bjava\b/i],
  ['Kotlin', /\bkotlin\b/i],
];

function buildListing(job: RawJob, feed: Feed): Listing | null {
  if (job.deadline && job.deadline < Date.now()) return null;
  const titleMatch = dotnet.test(job.title);
  const senior = seniorTitle.test(job.title) || /\b(senior|lead|staff|principal)\b/i.test(job.level);
  if (!job.identifier || !job.url || !job.title || !job.company || !senior || excludedTitle.test(job.title)
    || !(titleMatch || softwareTitle.test(job.title)) || !(titleMatch || dotnet.test(job.description))) return null;
  const location = classifyLocation(job, feed);
  if (!location) return null;

  const requirements: Requirement[] = [{ name: 'C# / .NET', weight: titleMatch ? 3 : 2 }];
  const posting = `${job.title} ${job.description}`;
  for (const [name, pattern] of technology) {
    if (pattern.test(posting)) requirements.push({ name, weight: pattern.test(job.title) ? 3 : 1 });
  }
  return {
    role: {
      ...emptyRole, ...location, requirements,
      id: `live-${feed.key}-${job.identifier.replace(/[^a-z\d-]/gi, '').slice(0, 72)}`,
      company: job.company.slice(0, 120), title: job.title.slice(0, 150),
      location: job.location.slice(0, 120), url: job.url, salary: job.salary.slice(0, 120),
      summary: (job.excerpt || job.description).slice(0, 800),
      notes: 'Technology matches were inferred from mentions in the listing. Review the original advert for requirements and current vacancy status.',
      source: feed.format === 'jobicy' ? 'Jobicy' : `${feed.label} careers · ${feed.format === 'lever' ? 'Lever' : 'Greenhouse'}`,
      version: 0,
    },
    published: job.published,
    titleMatch,
  };
}

export function normaliseFeed(payload: unknown, feed: Feed) {
  const envelope = fieldMap(payload);
  const entries = feed.format === 'lever' ? payload : envelope.jobs;
  if (!Array.isArray(entries) || envelope.success === false) throw new Error('Unexpected feed response');
  return entries.flatMap(entry => {
    const job = readJob(entry, feed);
    const listing = job && buildListing(job, feed);
    return listing ? [listing] : [];
  });
}

type Result = { listings: Listing[]; updated: number; retryAt: number; failed: boolean };
export type DiscoveryCache = { lastChecked: number; results: Record<string, Result> };
export const emptyDiscoveryCache: DiscoveryCache = { lastChecked: 0, results: {} };
export const discoveryKey = 'dotnet-job-match-board:discovery:v1';
export const refreshInterval = 30 * 60 * 1000;
export const manualInterval = 60 * 1000;
const retention = 24 * 60 * 60 * 1000;

export function readDiscoveryCache(): DiscoveryCache {
  try {
    const value = JSON.parse(localStorage.getItem(discoveryKey) || 'null') as DiscoveryCache | null;
    if (value && Number.isFinite(value.lastChecked) && value.results
      && Object.values(value.results).every(result => Array.isArray(result.listings) && Number.isFinite(result.updated))) {
      return value;
    }
  } catch {
    // Discovery remains available when browser storage is blocked or full.
  }
  return emptyDiscoveryCache;
}

function retryTime(value: string | null, now: number) {
  if (!value) return now + manualInterval;
  const seconds = Number(value);
  const retry = Number.isFinite(seconds) ? now + seconds * 1000 : Date.parse(value);
  return Math.max(now + manualInterval, Number.isFinite(retry) ? retry : 0);
}

async function checkFeed(feed: Feed, previous?: Result): Promise<Result> {
  if (previous && previous.retryAt > Date.now()) return previous;
  const fallback = { listings: previous?.listings ?? [], updated: previous?.updated ?? 0, failed: true };
  try {
    const response = await fetch(feed.endpoint, {
      signal: AbortSignal.timeout(12_000), credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (response.status === 429) return { ...fallback, retryAt: retryTime(response.headers.get('Retry-After'), Date.now()) };
    if (!response.ok) return { ...fallback, retryAt: 0 };
    return { listings: normaliseFeed(await response.json(), feed), updated: Date.now(), retryAt: 0, failed: false };
  } catch {
    return { ...fallback, retryAt: 0 };
  }
}

export async function refreshDiscovery(previous: DiscoveryCache) {
  const results: [string, Result][] = [];
  // Small batches limit concurrent traffic to any provider.
  for (let i = 0; i < feeds.length; i += 2) {
    if (i > 0) await new Promise(resolve => setTimeout(resolve, 500));
    const batch = await Promise.all(feeds.slice(i, i + 2).map(async feed =>
      [feed.key, await checkFeed(feed, previous.results[feed.key])] as [string, Result],
    ));
    results.push(...batch);
  }
  const cache = { lastChecked: Date.now(), results: Object.fromEntries(results) };
  try { localStorage.setItem(discoveryKey, JSON.stringify(cache)); } catch { /* memory stays usable */ }
  return cache;
}

export function availableListings(cache: DiscoveryCache, now = Date.now()) {
  const unique = new Map<string, Listing & { cached: boolean }>();
  const ids = new Set<string>();
  for (const feed of feeds) {
    const result = cache.results[feed.key];
    if (!result || now - result.updated > retention) continue;
    for (const listing of result.listings) {
      const key = listingKey(listing.role.url);
      if (key && !unique.has(key) && !ids.has(listing.role.id)) {
        unique.set(key, { ...listing, cached: result.failed });
        ids.add(listing.role.id);
      }
    }
  }
  return [...unique.values()];
}
