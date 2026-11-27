export const stages = ['verify', 'ready', 'applied', 'interviewing', 'closed'] as const;
export const arrangements = ['unknown', 'remote-uk', 'hybrid', 'onsite', 'remote-other'] as const;
export const regions = ['unknown', 'midlands', 'other-uk', 'outside-uk', 'uk-unspecified'] as const;
export const levels = ['direct', 'related', 'unverified'] as const;

export type Stage = typeof stages[number];
export type Arrangement = typeof arrangements[number];
export type Region = typeof regions[number];
export type Level = typeof levels[number];
export type Weight = 1 | 2 | 3;

export type Requirement = {
  name: string;
  weight: Weight;
  level?: Level;
};

export type RoleDetails = {
  company: string;
  title: string;
  location: string;
  arrangement: Arrangement;
  region: Region;
  stage: Stage;
  url: string;
  salary: string;
  summary: string;
  notes: string;
  requirements: Requirement[];
};

export type Role = RoleDetails & {
  id: string;
  source: string;
  version: number;
};

export const stageLabels: Record<Stage, string> = {
  verify: 'To verify', ready: 'Ready to apply', applied: 'Applied',
  interviewing: 'Interviewing', closed: 'Closed',
};

export const arrangementLabels: Record<Arrangement, string> = {
  unknown: 'Work setup unconfirmed', 'remote-uk': 'UK remote', hybrid: 'Hybrid',
  onsite: 'On-site', 'remote-other': 'Remote · UK eligibility unconfirmed',
};

export const regionLabels: Record<Region, string> = {
  unknown: 'Region unconfirmed', midlands: 'Midlands', 'other-uk': 'Other UK region',
  'outside-uk': 'Outside the UK', 'uk-unspecified': 'UK · region unspecified',
};

export const levelLabels: Record<Level, string> = {
  direct: 'Direct match', related: 'Transferable', unverified: 'Evidence needed',
};

export const weightLabels: Record<Weight, string> = { 3: 'Core', 2: 'Supporting', 1: 'Desirable' };

export type Evidence = { level: Level; description: string; aliases?: string[] };
export type MatchProfile = {
  areas: [string, string][];
  evidence: Record<string, Evidence>;
};

export const emptyProfile: MatchProfile = { areas: [], evidence: {} };

export const suggestedRequirements = [
  'C# / .NET', 'Backend APIs', 'Microservices', 'Azure', 'AWS', 'GCP',
  'Kubernetes', 'CI/CD', 'Terraform', 'SQL', 'Event-driven systems', 'Automated testing / TDD',
];

export function normaliseName(name: string) {
  return name.toLowerCase().trim().replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ');
}

export function indexEvidence(profile: MatchProfile) {
  return new Map(
    Object.entries(profile.evidence).flatMap(([name, entry]) =>
      [name, ...(entry.aliases ?? [])].map(alias => [normaliseName(alias), entry] as const),
    ),
  );
}

export function assess(requirement: Requirement, evidenceByName: Map<string, Evidence>) {
  const entry = evidenceByName.get(normaliseName(requirement.name));
  return {
    ...requirement,
    match: requirement.level ?? entry?.level ?? 'unverified',
    description: requirement.level && requirement.level !== entry?.level
      ? 'Match level set in your role review.'
      : entry?.description ?? 'There is no experience recorded for this requirement in the board profile.',
  };
}

export function score(role: RoleDetails, evidenceByName: Map<string, Evidence>) {
  const rows = role.requirements.map(requirement => assess(requirement, evidenceByName));
  const total = rows.reduce((sum, item) => sum + item.weight, 0);
  const points = rows.reduce((sum, item) => sum + item.weight * ({ direct: 1, related: 0.5, unverified: 0 }[item.match]), 0);
  return {
    rows,
    value: total ? Math.round(points / total * 100) : null,
    direct: rows.filter(item => item.match === 'direct').length,
    related: rows.filter(item => item.match === 'related').length,
    unverified: rows.filter(item => item.match === 'unverified').length,
  };
}

export function missingDetails(role: RoleDetails) {
  const missing = [];
  if (role.stage === 'verify') missing.push('Current vacancy status');
  if (role.arrangement === 'unknown') missing.push('Working arrangement');
  if (role.arrangement === 'remote-other') missing.push('UK remote eligibility');
  if (!role.location && role.region === 'unknown') missing.push('Location');
  if (!role.requirements.length) missing.push('Technical requirements');
  if (!role.salary) missing.push('Salary');
  if (!role.url) missing.push('Listing link');
  return missing;
}

export function locationMatch(role: RoleDetails, filter: string) {
  switch (filter) {
    case 'remote-uk': return role.arrangement === 'remote-uk';
    case 'midlands': return role.region === 'midlands';
    case 'hybrid': return role.arrangement === 'hybrid';
    case 'unknown': return ['unknown', 'remote-other'].includes(role.arrangement)
      || (role.arrangement !== 'remote-uk' && role.region === 'unknown');
    default: return true;
  }
}

export function includesQuery(role: RoleDetails, query: string) {
  const fields = [role.company, role.title, role.location, role.summary, ...role.requirements.map(item => item.name)];
  return query.toLowerCase().trim().split(/\s+/).every(term =>
    fields.some(field => field.toLowerCase().includes(term)),
  );
}

const stageOrder: Record<Stage, number> = { ready: 0, verify: 1, interviewing: 2, applied: 3, closed: 4 };

export function rankRoles(roles: Role[], sort: string, evidenceByName: Map<string, Evidence>) {
  return roles.map(role => ({ role, fit: score(role, evidenceByName) })).sort((a, b) => {
    const priority = sort === 'priority' ? stageOrder[a.role.stage] - stageOrder[b.role.stage] : 0;
    const alphabetical = sort === 'company' ? a.role.company.localeCompare(b.role.company) : 0;
    const fit = (b.fit.value ?? -1) - (a.fit.value ?? -1);
    return priority || alphabetical || fit || b.fit.rows.length - a.fit.rows.length || a.role.company.localeCompare(b.role.company);
  });
}

export const emptyRole: RoleDetails = {
  company: '', title: '', location: '', arrangement: 'unknown', region: 'unknown',
  stage: 'verify', url: '', salary: '', summary: '', notes: '', requirements: [],
};
