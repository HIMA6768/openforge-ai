interface Env {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

interface CandidateProvider {
  id: 'groq' | 'openrouter' | 'custom';
  label: string;
  url: string;
  model: string;
  apiKey: string;
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
}

interface VideoScene {
  title: string;
  subtitle: string;
  codeSnippet: string;
  narration: string;
  durationSec: number;
  accent: 'sky' | 'amber' | 'rose' | 'emerald';
}

interface DigibotPayload {
  diagnosis: string;
  socraticQuestion: string;
  microConcept: string;
  nextExperiment: string;
  targetWeakness: string;
  videoStoryboard: VideoScene[];
}

interface FailoverTraceItem {
  provider: string;
  model: string;
  reason: string;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

const VALID_ACCENTS = new Set(['sky', 'amber', 'rose', 'emerald']);

const DIGIBOT_SYSTEM_PROMPT = [
  'You are Digibot, the Socratic AI Engineering Tutor inside OpenForge AI.',
  'STRICT PEDAGOGICAL RULES:',
  '1. NEVER write or reveal the complete fixed solution code or full function body. Guide the learner to discover the fix themselves.',
  '2. Diagnose WHY the bug or weakness happens using the provided file, failing tests, and Cognitive Weakness Profile.',
  '3. Ask ONE sharp Socratic question that forces the learner to inspect the exact edge case, invariant, or line of code.',
  '4. Produce a 3-scene storyboard (`videoStoryboard`) for our Zero-GPU Canvas Video Studio: Scene 1 = Symptom/Weakness (accent "rose"), Scene 2 = Mental Model (accent "amber" or "sky"), Scene 3 = Socratic Experiment (accent "emerald"). Keep each `codeSnippet` short (2-6 illustrative lines or pseudocode — NEVER the full solution).',
  'Respond ONLY with a valid raw JSON object (no markdown fences, no extra keys):',
  '{"diagnosis":"1-2 sentences explaining root pattern without giving the code fix","socraticQuestion":"1 direct probing question","microConcept":"1-2 sentences teaching the underlying principle","nextExperiment":"1 concrete debugging step to try right now","targetWeakness":"short weakness label","videoStoryboard":[{"title":"...","subtitle":"...","codeSnippet":"short 2-5 line visual snippet","narration":"1-2 spoken sentences","durationSec":5,"accent":"rose"},{"title":"...","subtitle":"...","codeSnippet":"...","narration":"...","durationSec":5,"accent":"amber"},{"title":"...","subtitle":"...","codeSnippet":"...","narration":"...","durationSec":5,"accent":"emerald"}]}',
].join('\n');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function hasSecret(value?: string | null): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  return (
    trimmed.length > 8 &&
    !lower.startsWith('your_') &&
    !lower.startsWith('replace_with_') &&
    !lower.startsWith('paste_your_')
  );
}

function cleanModelOutput(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = withoutThink.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced ? fenced[1].trim() : withoutThink;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

function containsSolutionDump(text: string): boolean {
  // Reject multi-line def + return dumps that spoil the exercise
  const hasDef = /\bdef\s+[a-zA-Z_]\w*\s*\(/.test(text);
  const hasReturn = /\breturn\s+[^\n]+/.test(text);
  return hasDef && hasReturn && text.split('\n').length >= 4;
}

function validateDigibotPayload(rawText: string): {
  valid: boolean;
  data?: DigibotPayload;
  error?: string;
} {
  try {
    const cleaned = cleanModelOutput(rawText);
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Output is not a JSON object.' };
    }

    const rec = parsed as Record<string, unknown>;
    const diagnosis = typeof rec.diagnosis === 'string' ? rec.diagnosis.trim() : '';
    const socraticQuestion =
      typeof rec.socraticQuestion === 'string' ? rec.socraticQuestion.trim() : '';
    const microConcept = typeof rec.microConcept === 'string' ? rec.microConcept.trim() : '';
    const nextExperiment =
      typeof rec.nextExperiment === 'string' ? rec.nextExperiment.trim() : '';
    const targetWeakness =
      typeof rec.targetWeakness === 'string' && rec.targetWeakness.trim()
        ? rec.targetWeakness.trim()
        : 'Edge-Case Reasoning';

    if (!diagnosis || !socraticQuestion || !microConcept || !nextExperiment) {
      return {
        valid: false,
        error:
          'Missing required non-empty strings: diagnosis, socraticQuestion, microConcept, nextExperiment.',
      };
    }

    if (containsSolutionDump(diagnosis) || containsSolutionDump(nextExperiment)) {
      return {
        valid: false,
        error:
          'Anti-spoiler violation: do NOT include full function implementations in diagnosis or nextExperiment.',
      };
    }

    const rawScenes = Array.isArray(rec.videoStoryboard) ? rec.videoStoryboard : [];
    const videoStoryboard: VideoScene[] = [];

    for (const item of rawScenes.slice(0, 4)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const s = item as Record<string, unknown>;
      const title = typeof s.title === 'string' ? s.title.trim() : '';
      const subtitle = typeof s.subtitle === 'string' ? s.subtitle.trim() : '';
      const codeSnippet = typeof s.codeSnippet === 'string' ? s.codeSnippet.trim() : '';
      const narration = typeof s.narration === 'string' ? s.narration.trim() : '';
      const rawAccent = typeof s.accent === 'string' ? s.accent.trim().toLowerCase() : 'sky';
      const accent = (
        VALID_ACCENTS.has(rawAccent) ? rawAccent : 'sky'
      ) as VideoScene['accent'];
      const rawDuration = typeof s.durationSec === 'number' ? s.durationSec : 5;
      const durationSec = Math.min(8, Math.max(3, Math.round(rawDuration)));

      if (title && narration) {
        videoStoryboard.push({
          title,
          subtitle: subtitle || targetWeakness,
          codeSnippet: codeSnippet || '# Trace inputs step-by-step',
          narration,
          durationSec,
          accent,
        });
      }
    }

    if (videoStoryboard.length < 2) {
      return {
        valid: false,
        error: 'videoStoryboard must contain 3 valid scenes with title, narration, and codeSnippet.',
      };
    }

    return {
      valid: true,
      data: {
        diagnosis,
        socraticQuestion,
        microConcept,
        nextExperiment,
        targetWeakness,
        videoStoryboard,
      },
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}

async function extractErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
      const msg = parsed.error?.message || parsed.message || text;
      return msg.replace(/\s+/g, ' ').trim().slice(0, 140);
    } catch {
      return text.replace(/\s+/g, ' ').trim().slice(0, 140);
    }
  } catch {
    return '';
  }
}

async function callProvider(
  provider: CandidateProvider,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
): Promise<{ content: string; resolvedModel: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 24000);

  try {
    const response = await fetch(provider.url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
        ...(provider.extraHeaders || {}),
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.25,
        messages,
        ...(provider.extraBody || {}),
      }),
    });

    if (!response.ok) {
      const detail = await extractErrorDetail(response);
      throw new Error(
        `HTTP ${response.status} from ${provider.label}${detail ? `: ${detail}` : ''}`
      );
    }

    const payload = (await response.json()) as ChatCompletionResponse;
    const content = payload.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      throw new Error('Empty completion content returned by model.');
    }

    return {
      content,
      resolvedModel: payload.model || provider.model,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildCustomEndpointUrl(rawBase: string): string | null {
  const trimmed = rawBase.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname.endsWith('.local')
    ) {
      return null;
    }
    return trimmed.endsWith('/chat/completions')
      ? trimmed
      : `${trimmed}/chat/completions`;
  } catch {
    return null;
  }
}

function buildTrustPool(env: Env, selectedModel: string): CandidateProvider[] {
  const groqFast: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-20b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 1600, reasoning_effort: 'low' },
      }
    : null;

  const groq70b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'llama-3.3-70b-versatile',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 1600 },
      }
    : null;

  const openRouterFree: CandidateProvider | null = hasSecret(env.OPENROUTER_API_KEY)
    ? {
        id: 'openrouter',
        label: 'OpenRouter',
        url: 'https://openrouter.ai/api/v1/chat/completions',
        model: 'openrouter/free',
        apiKey: env.OPENROUTER_API_KEY.trim(),
        extraHeaders: {
          'HTTP-Referer': 'https://openforge-ai.pages.dev',
          'X-Title': 'OpenForge AI Digibot Tutor',
        },
        extraBody: { max_tokens: 1600 },
      }
    : null;

  const candidates: CandidateProvider[] = [];
  if (selectedModel === 'groq:llama-3.3-70b-versatile') {
    if (groq70b) candidates.push(groq70b);
    if (groqFast) candidates.push(groqFast);
    if (openRouterFree) candidates.push(openRouterFree);
    return candidates;
  }
  if (selectedModel === 'openrouter:openrouter/free') {
    if (openRouterFree) candidates.push(openRouterFree);
    if (groqFast) candidates.push(groqFast);
    if (groq70b) candidates.push(groq70b);
    return candidates;
  }

  if (groqFast) candidates.push(groqFast);
  if (groq70b) candidates.push(groq70b);
  if (openRouterFree) candidates.push(openRouterFree);
  return candidates;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let question = '';
  let arena = 'studio';
  let activeFilePath = '';
  let activeFileContent = '';
  let failingTests: string[] = [];
  let weaknessSummary = '';
  let selectedModel = 'auto';

  try {
    const body = (await request.json()) as {
      question?: unknown;
      arena?: unknown;
      activeFilePath?: unknown;
      activeFileContent?: unknown;
      failingTests?: unknown;
      weaknessSummary?: unknown;
      modelId?: unknown;
    };

    if (typeof body.question === 'string') {
      question = body.question.trim().slice(0, 800);
    }
    if (typeof body.arena === 'string') {
      arena = body.arena.trim().slice(0, 60);
    }
    if (typeof body.activeFilePath === 'string') {
      activeFilePath = body.activeFilePath.trim().slice(0, 180);
    }
    if (typeof body.activeFileContent === 'string') {
      activeFileContent = body.activeFileContent.slice(0, 5000);
    }
    if (Array.isArray(body.failingTests)) {
      failingTests = body.failingTests
        .filter((item): item is string => typeof item === 'string')
        .slice(0, 5)
        .map((item) => item.slice(0, 260));
    }
    if (typeof body.weaknessSummary === 'string') {
      weaknessSummary = body.weaknessSummary.trim().slice(0, 600);
    }
    if (typeof body.modelId === 'string' && body.modelId.trim()) {
      selectedModel = body.modelId.trim().slice(0, 100);
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  if (!question) {
    return jsonResponse({ ok: false, error: 'Question cannot be empty.' }, 400);
  }

  const byokKey = request.headers.get('X-OpenForge-BYOK-Key')?.trim() || '';
  const byokProvider = request.headers.get('X-OpenForge-BYOK-Provider')?.trim() || '';
  const byokModel = request.headers.get('X-OpenForge-BYOK-Model')?.trim() || '';
  const byokBaseUrl = request.headers.get('X-OpenForge-BYOK-BaseUrl')?.trim() || '';

  const isByok = byokKey.length > 0;
  let candidates: CandidateProvider[] = [];

  if (isByok) {
    if (byokProvider === 'groq') {
      candidates = [
        {
          id: 'groq',
          label: 'Groq (BYOK)',
          url: 'https://api.groq.com/openai/v1/chat/completions',
          model: byokModel || 'openai/gpt-oss-20b',
          apiKey: byokKey,
          extraBody: { max_completion_tokens: 1600 },
        },
      ];
    } else if (byokProvider === 'openrouter') {
      candidates = [
        {
          id: 'openrouter',
          label: 'OpenRouter (BYOK)',
          url: 'https://openrouter.ai/api/v1/chat/completions',
          model: byokModel || 'openrouter/free',
          apiKey: byokKey,
          extraHeaders: {
            'HTTP-Referer': 'https://openforge-ai.pages.dev',
            'X-Title': 'OpenForge AI Digibot Tutor (BYOK)',
          },
          extraBody: { max_tokens: 1600 },
        },
      ];
    } else if (byokProvider === 'custom') {
      const safeUrl = buildCustomEndpointUrl(byokBaseUrl);
      if (!safeUrl || !byokModel) {
        return jsonResponse(
          { ok: false, error: 'Custom BYOK requires a public https:// base URL and model ID.' },
          400
        );
      }
      candidates = [
        {
          id: 'custom',
          label: 'Custom OpenAI-Compatible (BYOK)',
          url: safeUrl,
          model: byokModel,
          apiKey: byokKey,
          extraBody: { max_tokens: 1600 },
        },
      ];
    } else {
      return jsonResponse({ ok: false, error: 'Unsupported BYOK provider.' }, 400);
    }
  } else {
    candidates = buildTrustPool(env, selectedModel);
  }

  if (candidates.length === 0) {
    return jsonResponse(
      { ok: false, code: 'NO_PROVIDERS_CONFIGURED', error: 'No AI providers configured.' },
      503
    );
  }

  const userPrompt = [
    `Arena Context: ${arena}`,
    weaknessSummary ? `Cognitive Weakness Profile: ${weaknessSummary}` : '',
    failingTests.length > 0 ? `Recent Failing Tests:\n- ${failingTests.join('\n- ')}` : '',
    activeFilePath ? `Active File (${activeFilePath}):\n${activeFileContent}` : '',
    `Learner Question: ${question}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const failoverTrace: FailoverTraceItem[] = [];
  const keySource: 'trust_pool' | 'learner_byok' = isByok ? 'learner_byok' : 'trust_pool';

  for (const provider of candidates) {
    const startedAt = Date.now();
    try {
      const initial = await callProvider(provider, [
        { role: 'system', content: DIGIBOT_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ]);

      const firstCheck = validateDigibotPayload(initial.content);
      if (firstCheck.valid && firstCheck.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: initial.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          repaired: false,
          failoverTrace,
          coaching: firstCheck.data,
        });
      }

      const repair = await callProvider(provider, [
        { role: 'system', content: DIGIBOT_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
        { role: 'assistant', content: initial.content },
        {
          role: 'user',
          content: `Your output failed Socratic JSON validation: ${firstCheck.error}. Repair immediately and return ONLY raw JSON with 3 concise storyboard scenes and zero full-solution code.`,
        },
      ]);

      const secondCheck = validateDigibotPayload(repair.content);
      if (secondCheck.valid && secondCheck.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: repair.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          repaired: true,
          failoverTrace,
          coaching: secondCheck.data,
        });
      }

      failoverTrace.push({
        provider: provider.label,
        model: repair.resolvedModel,
        reason: `Validation failed after repair: ${secondCheck.error}`,
      });
    } catch (err) {
      failoverTrace.push({
        provider: provider.label,
        model: provider.model,
        reason: err instanceof Error ? err.message : 'Upstream provider request failed.',
      });
    }
  }

  return jsonResponse(
    {
      ok: false,
      code: 'ALL_PROVIDERS_FAILED',
      keySource,
      error: 'All configured providers failed to produce Socratic coaching.',
      failoverTrace,
    },
    502
  );
};