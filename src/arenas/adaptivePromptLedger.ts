import type { CurriculumArena } from '@/types/curriculum';

export interface AdaptivePromptRule {
  id: string;
  arena: CurriculumArena;
  rule: string;
  triggerError: string;
  source: 'monitor_agent' | 'deterministic_healer';
  createdAt: string;
  hits: number;
}

type AdaptiveLedgerStore = Partial<Record<CurriculumArena, AdaptivePromptRule[]>>;

const STORAGE_KEY = 'openforge_adaptive_prompt_rules_v1';
const MAX_RULES_PER_ARENA = 8;

function makeRuleId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `rule_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function normalizeRuleKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function loadAdaptiveLedger(): AdaptiveLedgerStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as AdaptiveLedgerStore;
  } catch {
    return {};
  }
}

function saveAdaptiveLedger(store: AdaptiveLedgerStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

function isHallucinatedRule(rule: string): boolean {
  return /generic type syntax|typing module aliases|list\[int\]|python 3\.8|invisible unicode|non-ascii dash/i.test(rule);
}
export function getArenaAdaptiveRules(arena: CurriculumArena): AdaptivePromptRule[] {
  const store = loadAdaptiveLedger();
  const list = store[arena];
  return Array.isArray(list) ? list.filter((r) => !isHallucinatedRule(r.rule)) : [];
}

export function getAdaptiveRuleStrings(arena: CurriculumArena): string[] {
  return getArenaAdaptiveRules(arena)
    .map((item) => item.rule.trim())
    .filter(Boolean)
    .slice(0, MAX_RULES_PER_ARENA);
}

/**
 * Saves a newly learned Monitor directive into the arena's ring buffer.
 * Deduplicates identical/near-identical directives by incrementing `hits`.
 */
export function recordAdaptiveRule(
  arena: CurriculumArena,
  rawRule: string,
  triggerError: string,
  source: 'monitor_agent' | 'deterministic_healer' = 'monitor_agent'
): AdaptivePromptRule[] {
  const cleanedRule = rawRule.replace(/\s+/g, ' ').trim().slice(0, 220);
  if (cleanedRule.length < 12 || isHallucinatedRule(cleanedRule)) {
    return getArenaAdaptiveRules(arena);
  }

  const store = loadAdaptiveLedger();
  const existing = Array.isArray(store[arena]) ? [...store[arena]!] : [];
  const normKey = normalizeRuleKey(cleanedRule);

  const duplicateIdx = existing.findIndex(
    (entry) => normalizeRuleKey(entry.rule) === normKey
  );

  if (duplicateIdx >= 0) {
    const bumped: AdaptivePromptRule = {
      ...existing[duplicateIdx],
      hits: existing[duplicateIdx].hits + 1,
      triggerError: triggerError.slice(0, 180),
      createdAt: new Date().toISOString(),
    };
    existing.splice(duplicateIdx, 1);
    const updated = [bumped, ...existing].slice(0, MAX_RULES_PER_ARENA);
    store[arena] = updated;
    saveAdaptiveLedger(store);
    return updated;
  }

  const entry: AdaptivePromptRule = {
    id: makeRuleId(),
    arena,
    rule: cleanedRule,
    triggerError: triggerError.slice(0, 180),
    source,
    createdAt: new Date().toISOString(),
    hits: 1,
  };

  const updated = [entry, ...existing].slice(0, MAX_RULES_PER_ARENA);
  store[arena] = updated;
  saveAdaptiveLedger(store);
  return updated;
}

export function removeAdaptiveRule(
  arena: CurriculumArena,
  ruleId: string
): AdaptivePromptRule[] {
  const store = loadAdaptiveLedger();
  const existing = Array.isArray(store[arena]) ? store[arena]! : [];
  const updated = existing.filter((item) => item.id !== ruleId);
  store[arena] = updated;
  saveAdaptiveLedger(store);
  return updated;
}

export function clearArenaAdaptiveRules(arena: CurriculumArena): void {
  const store = loadAdaptiveLedger();
  delete store[arena];
  saveAdaptiveLedger(store);
}