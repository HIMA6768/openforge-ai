interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
  ADMIN_CONSOLE_TOKEN?: string;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

/** Constant-time string comparison to avoid token timing leaks. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function authorizeAdmin(request: Request, env: Env): Response | null {
  if (!env.DB) {
    return json({ ok: false, error: 'D1 database binding (DB) not configured.' }, 503);
  }
  const expected = (env.ADMIN_CONSOLE_TOKEN || '').trim();
  if (!expected) {
    return json({ ok: false, error: 'ADMIN_CONSOLE_TOKEN secret is not configured.' }, 503);
  }
  const provided = (request.headers.get('X-Admin-Token') || '').trim();
  if (!provided || !safeEqual(provided, expected)) {
    return json({ ok: false, error: 'Unauthorized: invalid admin token.' }, 401);
  }
  return null;
}

function csvEscape(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  const authErr = authorizeAdmin(request, env);
  if (authErr) return authErr;

  const db = env.DB!;
  const url = new URL(request.url);
  const action = (url.searchParams.get('action') || 'overview').toLowerCase();

  // 1. RESEARCH DATASET EXPORT (Zero-PII JSONL or CSV)
  if (action === 'export') {
    const format = (url.searchParams.get('format') || 'jsonl').toLowerCase();
    const arena = (url.searchParams.get('arena') || '').trim();
    const limitRaw = Number(url.searchParams.get('limit') || 5000);
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(20000, Math.round(limitRaw))) : 5000;

    const whereClause = arena ? 'WHERE t.arena = ?' : '';
    const bindings: unknown[] = arena ? [arena, limit] : [limit];

    const rows = await db
      .prepare(
        `SELECT t.id, t.subject_id, t.session_id, t.arena, t.event_type, t.difficulty,
                t.passed, t.latency_ms, t.mistake_tags_json, t.payload_json, t.created_at,
                l.locale_country, l.locale_region,
                s.telemetry_integrity, s.breadth_multiplier, s.pattern_signature, s.final_score
         FROM telemetry_events t
         LEFT JOIN learners l ON l.subject_id = t.subject_id
         LEFT JOIN leaderboard_scores s ON s.subject_id = t.subject_id
         ${whereClause}
         ORDER BY t.id DESC
         LIMIT ?`
      )
      .bind(...bindings)
      .all<Record<string, unknown>>();

    const dataset = rows.results || [];
    const dateStamp = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      const cols = [
        'id', 'subject_id', 'session_id', 'arena', 'event_type', 'difficulty',
        'passed', 'latency_ms', 'mistake_tags_json', 'locale_country', 'locale_region',
        'telemetry_integrity', 'breadth_multiplier', 'pattern_signature', 'final_score', 'created_at',
      ];
      const lines = [
        cols.join(','),
        ...dataset.map((row) => cols.map((c) => csvEscape(row[c])).join(',')),
      ];
      return new Response(lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="nikash-tarka-telemetry-${dateStamp}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const jsonl = dataset
      .map((row) =>
        JSON.stringify({
          ...row,
          mistake_tags: (() => {
            try { return JSON.parse(String(row.mistake_tags_json || '[]')); } catch { return []; }
          })(),
          payload: (() => {
            try { return JSON.parse(String(row.payload_json || '{}')); } catch { return {}; }
          })(),
          mistake_tags_json: undefined,
          payload_json: undefined,
        })
      )
      .join('\n');

    return new Response(jsonl, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Content-Disposition': `attachment; filename="nikash-tarka-telemetry-${dateStamp}.jsonl"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  // 2. ANONYMIZED TELEMETRY EVENT VIEWER
  if (action === 'telemetry') {
    const subjectId = (url.searchParams.get('subjectId') || '').trim();
    const arena = (url.searchParams.get('arena') || '').trim();
    const limitRaw = Number(url.searchParams.get('limit') || 100);
    const limit = Number.isFinite(limitRaw) ? Math.max(10, Math.min(300, Math.round(limitRaw))) : 100;

    const clauses: string[] = [];
    const bindings: unknown[] = [];
    if (subjectId) { clauses.push('subject_id = ?'); bindings.push(subjectId); }
    if (arena) { clauses.push('arena = ?'); bindings.push(arena); }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

    const events = await db
      .prepare(
        `SELECT id, subject_id, session_id, arena, event_type, difficulty,
                passed, latency_ms, mistake_tags_json, payload_json, created_at
         FROM telemetry_events
         ${whereSql}
         ORDER BY id DESC
         LIMIT ?`
      )
      .bind(...bindings, limit)
      .all<Record<string, unknown>>();

    return json({ ok: true, events: events.results || [] });
  }

  // 3. CONSENT REQUESTS LEDGER
  if (action === 'consents') {
    const consents = await db
      .prepare(
        `SELECT c.id, c.subject_id, l.public_handle, l.locale_country, l.locale_region,
                c.reason, c.status, c.disclosed_profile_json, c.requested_at, c.responded_at
         FROM consent_requests c
         LEFT JOIN learners l ON l.subject_id = c.subject_id
         ORDER BY c.id DESC
         LIMIT 100`
      )
      .all<Record<string, unknown>>();

    const formatted = (consents.results || []).map((row) => ({
      ...row,
      // Strictly gate disclosed profile behind 'granted' status
      disclosedProfile:
        row.status === 'granted' && typeof row.disclosed_profile_json === 'string'
          ? (() => { try { return JSON.parse(row.disclosed_profile_json); } catch { return null; } })()
          : null,
      disclosed_profile_json: undefined,
    }));

    return json({ ok: true, consents: formatted });
  }

  // 4. DEFAULT: OVERVIEW + LIVE PLATFORM DIAGNOSTICS
  const dbStart = Date.now();
  await db.prepare('SELECT 1 AS ping').first();
  const dbLatencyMs = Date.now() - dbStart;

  const [learnersCount, eventsCount, active24h, pendingConsents] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS cnt FROM learners').first<{ cnt: number }>(),
    db.prepare('SELECT COUNT(*) AS cnt FROM telemetry_events').first<{ cnt: number }>(),
    db
      .prepare("SELECT COUNT(*) AS cnt FROM learners WHERE last_seen_at >= datetime('now', '-1 day')")
      .first<{ cnt: number }>(),
    db
      .prepare("SELECT COUNT(*) AS cnt FROM consent_requests WHERE status = 'pending'")
      .first<{ cnt: number }>(),
  ]);

  const arenaStats = await db
    .prepare(
      `SELECT arena,
              COUNT(*) AS total_events,
              SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END) AS passed_events,
              ROUND(AVG(latency_ms), 1) AS avg_latency_ms
       FROM telemetry_events
       GROUP BY arena
       ORDER BY total_events DESC`
    )
    .all<Record<string, unknown>>();

  const recentTags = await db
    .prepare('SELECT mistake_tags_json FROM telemetry_events ORDER BY id DESC LIMIT 500')
    .all<{ mistake_tags_json: string }>();

  const tagCounts: Record<string, number> = {};
  for (const row of recentTags.results || []) {
    try {
      const tags = JSON.parse(row.mistake_tags_json) as string[];
      if (Array.isArray(tags)) {
        for (const tag of tags) {
          tagCounts[tag] = (tagCounts[tag] || 0) + 1;
        }
      }
    } catch { /* ignore */ }
  }
  const topMistakeTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([tag, count]) => ({ tag, count }));

  const recentLearners = await db
    .prepare(
      `SELECT l.subject_id, l.public_handle, l.locale_country, l.locale_region, l.last_seen_at,
              COALESCE(s.final_score, 0) AS final_score,
              COALESCE(s.telemetry_integrity, 0.5) AS telemetry_integrity,
              COALESCE(s.pattern_signature, 'INIT') AS pattern_signature,
              COALESCE(s.arena1_solved, 0) AS arena1_solved,
              COALESCE(s.arena2_solved, 0) AS arena2_solved,
              COALESCE(s.arena3_solved, 0) AS arena3_solved,
              (SELECT status FROM consent_requests c
               WHERE c.subject_id = l.subject_id
               ORDER BY c.id DESC LIMIT 1) AS consent_status
       FROM learners l
       LEFT JOIN leaderboard_scores s ON s.subject_id = l.subject_id
       ORDER BY l.last_seen_at DESC
       LIMIT 50`
    )
    .all<Record<string, unknown>>();

  return json({
    ok: true,
    diagnostics: {
      dbHealthy: true,
      dbLatencyMs,
      timestamp: new Date().toISOString(),
      counts: {
        learners: learnersCount?.cnt ?? 0,
        telemetryEvents: eventsCount?.cnt ?? 0,
        activeLast24h: active24h?.cnt ?? 0,
        pendingConsents: pendingConsents?.cnt ?? 0,
      },
    },
    arenaStats: arenaStats.results || [],
    topMistakeTags,
    recentLearners: recentLearners.results || [],
  });
};

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  const authErr = authorizeAdmin(request, env);
  if (authErr) return authErr;

  const db = env.DB!;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  const action = String(body.action || '').toLowerCase();

  // 1. Trigger Admin-to-User Consent Handshake
  if (action === 'request_consent') {
    const subjectId = String(body.subjectId || '').trim();
    const reason = String(body.reason || '').trim().slice(0, 400);
    if (!/^subj_[a-f0-9]{16,64}$/i.test(subjectId) || reason.length < 6) {
      return json({ ok: false, error: 'Valid subjectId and reason (min 6 chars) are required.' }, 400);
    }

    const existingPending = await db
      .prepare("SELECT id FROM consent_requests WHERE subject_id = ? AND status = 'pending' LIMIT 1")
      .bind(subjectId)
      .first<{ id: number }>();

    if (existingPending) {
      return json({ ok: true, alreadyPending: true, requestId: existingPending.id });
    }

    await db
      .prepare(
        `INSERT INTO consent_requests (subject_id, requested_by, reason, status)
         VALUES (?, 'admin', ?, 'pending')`
      )
      .bind(subjectId, reason)
      .run();

    return json({ ok: true, status: 'pending' });
  }

  // 2. Revoke previously granted PII disclosure (wipes stored profile JSON)
  if (action === 'revoke_consent') {
    const requestId = Number(body.requestId);
    if (!Number.isFinite(requestId) || requestId <= 0) {
      return json({ ok: false, error: 'Valid requestId is required.' }, 400);
    }

    await db
      .prepare(
        `UPDATE consent_requests
         SET status = 'revoked', disclosed_profile_json = NULL, responded_at = datetime('now')
         WHERE id = ?`
      )
      .bind(requestId)
      .run();

    return json({ ok: true, status: 'revoked' });
  }

  // 3. On-Demand Live Diagnostics Probe
  if (action === 'run_diagnostics') {
    const t0 = Date.now();
    const tables = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC")
      .all<{ name: string }>();
    const latencyMs = Date.now() - t0;

    return json({
      ok: true,
      probe: {
        timestamp: new Date().toISOString(),
        d1LatencyMs: latencyMs,
        tablesPresent: (tables.results || []).map((t) => t.name),
        bindings: {
          DB: true,
          ADMIN_CONSOLE_TOKEN: true,
        },
      },
    });
  }

  return json({ ok: false, error: `Unknown admin action: ${action}` }, 400);
};