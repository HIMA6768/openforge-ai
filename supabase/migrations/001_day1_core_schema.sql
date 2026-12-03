-- ============================================================================
-- OpenForge AI (v3.0) — Stage 2 Day-1 API-Ready Core Schema
-- Layer 1 Non-Profit Public Digital Infrastructure (Strict $0.00/mo Free Tier)
-- ZERO billing, escrow, commission, or commercial payment tables permitted.
-- ============================================================================

-- Shared trigger helper to maintain updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. LEARNER PROFILES (Public Identity Layer — separated from external OAuth)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.learner_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  handle TEXT UNIQUE,
  display_name TEXT NOT NULL DEFAULT 'OpenForge Learner',
  avatar_color TEXT NOT NULL DEFAULT '#0EA5E9',
  is_public BOOLEAN NOT NULL DEFAULT false,
  preferred_model TEXT NOT NULL DEFAULT 'auto',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT learner_handle_format CHECK (
    handle IS NULL OR handle ~ '^[a-z0-9][a-z0-9_-]{2,31}$'
  )
);

DROP TRIGGER IF EXISTS trg_learner_profiles_updated_at ON public.learner_profiles;
CREATE TRIGGER trg_learner_profiles_updated_at
  BEFORE UPDATE ON public.learner_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.learner_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners read own or public profiles" ON public.learner_profiles;
CREATE POLICY "Learners read own or public profiles"
  ON public.learner_profiles
  FOR SELECT
  USING (auth.uid() = id OR is_public = true);

DROP POLICY IF EXISTS "Learners insert own profile" ON public.learner_profiles;
CREATE POLICY "Learners insert own profile"
  ON public.learner_profiles
  FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Learners update own profile" ON public.learner_profiles;
CREATE POLICY "Learners update own profile"
  ON public.learner_profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 2. OAUTH CONSENT GRANTS (Strictly isolated for Phase 2 External Layer-2 Apps)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.oauth_consent_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id UUID NOT NULL REFERENCES public.learner_profiles(id) ON DELETE CASCADE,
  client_app_id TEXT NOT NULL,
  client_app_name TEXT NOT NULL,
  granted_scopes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  granted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  revoked_at TIMESTAMPTZ,
  CONSTRAINT oauth_scopes_non_empty CHECK (cardinality(granted_scopes) > 0)
);

CREATE INDEX IF NOT EXISTS idx_oauth_grants_learner
  ON public.oauth_consent_grants (learner_id, revoked_at);

ALTER TABLE public.oauth_consent_grants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners read own OAuth grants only" ON public.oauth_consent_grants;
CREATE POLICY "Learners read own OAuth grants only"
  ON public.oauth_consent_grants
  FOR SELECT
  USING (auth.uid() = learner_id);

DROP POLICY IF EXISTS "Learners create own OAuth grants" ON public.oauth_consent_grants;
CREATE POLICY "Learners create own OAuth grants"
  ON public.oauth_consent_grants
  FOR INSERT
  WITH CHECK (auth.uid() = learner_id);

DROP POLICY IF EXISTS "Learners revoke own OAuth grants" ON public.oauth_consent_grants;
CREATE POLICY "Learners revoke own OAuth grants"
  ON public.oauth_consent_grants
  FOR UPDATE
  USING (auth.uid() = learner_id)
  WITH CHECK (auth.uid() = learner_id);

-- ----------------------------------------------------------------------------
-- 3. STANDARDIZED TELEMETRY EVENTS (Append-Only Flight Recorder & Proof-of-Work)
-- Feeds Cognitive Weakness Graph, Flight Recorder, Digibot, and Phase 2 API
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.telemetry_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schema_version TEXT NOT NULL DEFAULT '1.0',
  learner_id UUID REFERENCES public.learner_profiles(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  arena TEXT NOT NULL DEFAULT 'studio',
  event_type TEXT NOT NULL,
  file_path TEXT,
  mistake_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT telemetry_event_type_valid CHECK (
    event_type IN (
      'file_created',
      'file_renamed',
      'file_deleted',
      'file_opened',
      'edit_diff',
      'test_run',
      'ai_relay_call',
      'guardrail_check',
      'layout_changed'
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_telemetry_session_time
  ON public.telemetry_events (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_telemetry_learner_time
  ON public.telemetry_events (learner_id, created_at DESC);

ALTER TABLE public.telemetry_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners read own telemetry events" ON public.telemetry_events;
CREATE POLICY "Learners read own telemetry events"
  ON public.telemetry_events
  FOR SELECT
  USING (auth.uid() = learner_id);

DROP POLICY IF EXISTS "Learners append own telemetry events" ON public.telemetry_events;
CREATE POLICY "Learners append own telemetry events"
  ON public.telemetry_events
  FOR INSERT
  WITH CHECK (auth.uid() = learner_id);

-- Note: No UPDATE or DELETE policies on telemetry_events to preserve
-- append-only anti-gaming Flight Recorder integrity.

-- ----------------------------------------------------------------------------
-- 4. WORKSPACE SNAPSHOTS (Modular JSON Layout + Virtual Multi-Folder Files)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspace_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id UUID NOT NULL REFERENCES public.learner_profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Untitled Workspace',
  layout_json JSONB NOT NULL,
  files_json JSONB NOT NULL,
  active_file TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_workspace_snapshots_learner
  ON public.workspace_snapshots (learner_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_workspace_snapshots_updated_at ON public.workspace_snapshots;
CREATE TRIGGER trg_workspace_snapshots_updated_at
  BEFORE UPDATE ON public.workspace_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.workspace_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Learners manage own workspace snapshots" ON public.workspace_snapshots;
CREATE POLICY "Learners manage own workspace snapshots"
  ON public.workspace_snapshots
  FOR ALL
  USING (auth.uid() = learner_id)
  WITH CHECK (auth.uid() = learner_id);