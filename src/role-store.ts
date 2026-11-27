import { z } from 'zod';
import { arrangements, emptyProfile, levels, normaliseName, regions, stages, type MatchProfile, type Role, type RoleDetails } from './match';

import { sameListing } from './job-discovery';

export const storageKey = 'dotnet-job-match-board:v1';
const text = (max: number) => z.string().trim().max(max);
const roleSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,100}$/i),
  version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1),
  source: text(400),
  company: text(120).min(1),
  title: text(150).min(1),
  location: text(120),
  arrangement: z.enum(arrangements),
  region: z.enum(regions),
  stage: z.enum(stages),
  url: text(2048).refine(url => {
    if (!url) return true;
    try {
      return /^https?:\/\//i.test(url) && ['https:', 'http:'].includes(new URL(url).protocol);
    } catch {
      return false;
    }
  }),
  salary: text(120),
  summary: text(2000),
  notes: text(3000),
  requirements: z.array(z.object({
    name: text(100).min(1),
    weight: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    level: z.enum(levels).optional(),
  })).max(25).refine(items => new Set(items.map(item => normaliseName(item.name))).size === items.length),
}).refine(role => role.arrangement !== 'remote-uk' || role.region !== 'outside-uk');

const rolesSchema = z.array(roleSchema).refine(roles => new Set(roles.map(role => role.id)).size === roles.length);
const profileSchema = z.object({
  areas: z.array(z.tuple([text(100).min(1), text(1200)])).max(50),
  evidence: z.record(text(100).min(1), z.object({
    level: z.enum(levels),
    description: text(1200),
    aliases: z.array(text(100).min(1)).max(50).optional(),
  })),
});

const boardSchema = z.object({ roles: rolesSchema, profile: profileSchema });
const backupSchema = boardSchema.partial({ profile: true }).extend({
  format: z.literal('dotnet-job-match-board').optional(),
  schemaVersion: z.union([z.literal(1), z.literal(2)]).optional(),
});
export type BoardData = z.infer<typeof boardSchema>;

function readJSON(raw: string): unknown {
  return JSON.parse(raw);
}

export function loadBoard(): BoardData {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return { roles: [], profile: emptyProfile };
  const saved = readJSON(raw);
  const parsed = boardSchema.safeParse(Array.isArray(saved) ? { roles: saved, profile: emptyProfile } : saved);
  if (!parsed.success) throw new Error('The saved board data could not be read.');
  return parsed.data;
}

function mutate<T>(operation: () => T): Promise<T> {
  return navigator.locks?.request(storageKey, operation) ?? Promise.resolve().then(operation);
}

export function saveRole(id: string, version: number, details: RoleDetails) {
  return mutate(() => {
    const data = loadBoard();
    const existing = data.roles.find(role => role.id === id);
    if ((existing?.version ?? 0) !== version) {
      throw new Error('This role changed in another tab. Copy your unsaved notes, then reopen the role.');
    }
    const result = roleSchema.safeParse({
      ...details, id, version: version + 1, source: existing?.source ?? 'Added by you',
    });
    if (!result.success) throw new Error('Check the role details, listing link and technology requirements.');
    const next = { ...data, roles: [...data.roles.filter(role => role.id !== id), result.data] };
    localStorage.setItem(storageKey, JSON.stringify(next));
    return { role: result.data, data: next };
  });
}

export function saveDiscoveredRole(role: Role) {
  return mutate(() => {
    const data = loadBoard();
    const existing = data.roles.find(item => sameListing(item, role));
    if (existing) return { role: existing, data, added: false };
    const checked = roleSchema.parse({ ...role, version: 1 });
    const next = { ...data, roles: [...data.roles, checked] };
    localStorage.setItem(storageKey, JSON.stringify(next));
    return { role: checked, data: next, added: true };
  });
}

export function hasProfile(profile: MatchProfile) {
  return profile.areas.length > 0 || Object.keys(profile.evidence).length > 0;
}

export function exportBoard() {
  return JSON.stringify({ format: 'dotnet-job-match-board', schemaVersion: 2, ...loadBoard() }, null, 2);
}

export async function importBoard(input: string) {
  let raw: unknown;
  try {
    raw = readJSON(input);
  } catch {
    throw new Error('Choose a valid JSON backup file.');
  }
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) throw new Error('This file is not a supported job board backup.');
  const incoming = parsed.data;

  return mutate(() => {
    const current = loadBoard();
    const saved = new Map(current.roles.map(role => [role.id, role]));
    let imported = 0;
    let conflicts = 0;
    for (const role of incoming.roles) {
      const local = saved.get(role.id);
      if (local && (local.version > 0 || role.version === 0)) {
        if (JSON.stringify(local) !== JSON.stringify(role)) conflicts += 1;
        continue;
      }
      saved.set(role.id, role);
      imported += 1;
    }
    const profileImported = Boolean(incoming.profile && hasProfile(incoming.profile) && !hasProfile(current.profile));
    const profileConflict = Boolean(incoming.profile && hasProfile(incoming.profile) && hasProfile(current.profile)
      && JSON.stringify(incoming.profile) !== JSON.stringify(current.profile));
    const data = { roles: [...saved.values()], profile: profileImported ? incoming.profile! : current.profile };
    if (imported || profileImported) localStorage.setItem(storageKey, JSON.stringify(data));
    return { data, imported, conflicts, profileImported, profileConflict };
  });
}
