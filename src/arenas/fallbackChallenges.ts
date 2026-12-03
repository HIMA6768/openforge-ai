import type { ArenaChallenge, ArenaDifficulty } from '@/types/arena';

export const ARENA_1_TOPICS: string[] = [
  'Sliding Windows',
  'State Machines',
  'Data Parsing',
  'Graph & Grid Traversal',
  'Financial Rounding',
];

export const ARENA_2_TOPICS: string[] = [
  'Tiered Pricing & Rounding',
  'Mutable Shared State',
  'Boundary & Off-by-One Logic',
  'Cache Invalidation',
  'Date & Interval Merging',
];

const ARENA_1_FALLBACKS: ArenaChallenge[] = [
  {
    id: 'fb_a1_sliding_window',
    arena: 'arena_1_bare_metal',
    title: 'Peak Burst Throughput Window',
    topic: 'Sliding Windows',
    difficulty: 'intermediate',
    brief:
      'Implement max_window_sum(readings, window_size) to return the maximum sum across any contiguous slice of length window_size. Handle all-negative telemetry arrays accurately and raise ValueError for invalid window sizes.',
    entryFile: 'src/solution.py',
    folders: ['src', 'tests'],
    hints: [
      'Avoid initializing your running maximum to 0 — all-negative input arrays have negative answers.',
      'Validate window_size <= 0 or window_size > len(readings) before computing the first window.',
      'Compute the initial window sum once, then slide in O(n) by adding the incoming element and subtracting the outgoing element.',
    ],
    source: 'fallback_bank',
    files: {
      'src/solution.py': `"""Arena 1 (Bare-Metal) — Peak Burst Throughput Window."""


def max_window_sum(readings: list[int], window_size: int) -> int:
    """Return the maximum sum of any contiguous sublist of length window_size.

    Requirements:
    - Raise ValueError if window_size <= 0 or window_size > len(readings).
    - Must work when all values in readings are negative.
    - Target O(n) time complexity using a sliding window.
    """
    raise NotImplementedError("Implement max_window_sum")
`,
      'tests/test_train.py': `"""Public Train Suite — Peak Burst Throughput Window."""

from src.solution import max_window_sum


def test_basic_window() -> None:
    assert max_window_sum([2, 1, 5, 1, 3, 2], 3) == 9


def test_single_element_window() -> None:
    assert max_window_sum([4, 9, 2], 1) == 9
`,
      'tests/test_hidden_audit.py': `"""Hidden Edge-Case Suite — Peak Burst Throughput Window."""

import pytest
from src.solution import max_window_sum


def test_all_negative_readings() -> None:
    assert max_window_sum([-8, -3, -6, -2, -5], 2) == -7


def test_window_equals_full_length() -> None:
    assert max_window_sum([3, -1, 4], 3) == 6


def test_invalid_window_sizes_raise() -> None:
    with pytest.raises(ValueError):
        max_window_sum([1, 2], 3)
    with pytest.raises(ValueError):
        max_window_sum([1, 2], 0)
`,
    },
  },
  {
    id: 'fb_a1_state_machine',
    arena: 'arena_1_bare_metal',
    title: 'Deterministic Token-Bucket Limiter',
    topic: 'State Machines',
    difficulty: 'intermediate',
    brief:
      'Implement evaluate_requests(timestamps, capacity, refill_per_sec) simulating a token-bucket rate limiter starting full at capacity. For each incoming non-decreasing timestamp, refill tokens based on elapsed time (capped at capacity) and consume 1 token if available.',
    entryFile: 'src/solution.py',
    folders: ['src', 'tests'],
    hints: [
      'Start with tokens = float(capacity) and track last_ts = timestamps[0] for non-empty inputs.',
      'Before checking availability, compute tokens = min(float(capacity), tokens + (ts - last_ts) * refill_per_sec).',
      'Only deduct 1.0 token when tokens >= 1.0; rejected requests leave remaining fractional tokens intact.',
    ],
    source: 'fallback_bank',
    files: {
      'src/solution.py': `"""Arena 1 (Bare-Metal) — Deterministic Token-Bucket Limiter."""


def evaluate_requests(
    timestamps: list[int],
    capacity: int,
    refill_per_sec: float,
) -> list[bool]:
    """Return a list of booleans indicating whether each request is allowed.

    Requirements:
    - The bucket starts completely full (tokens = float(capacity)).
    - timestamps are non-decreasing integer seconds.
    - On each request, add (ts - prev_ts) * refill_per_sec capped at capacity.
    - Allow (True) and subtract 1.0 if tokens >= 1.0; otherwise reject (False).
    - Return an empty list if timestamps is empty.
    """
    raise NotImplementedError("Implement evaluate_requests")
`,
      'tests/test_train.py': `"""Public Train Suite — Token-Bucket Limiter."""

from src.solution import evaluate_requests


def test_burst_within_capacity() -> None:
    assert evaluate_requests([0, 0, 0], 3, 1.0) == [True, True, True]


def test_steady_refill_allows_all() -> None:
    assert evaluate_requests([0, 0, 1, 2], 2, 1.0) == [True, True, True, True]
`,
      'tests/test_hidden_audit.py': `"""Hidden Edge-Case Suite — Token-Bucket Limiter."""

from src.solution import evaluate_requests


def test_rejects_excess_burst_then_recovers() -> None:
    assert evaluate_requests([0, 0, 0, 1], 2, 1.0) == [True, True, False, True]


def test_capacity_cap_prevents_over_accumulation() -> None:
    assert evaluate_requests([0, 10, 10, 10], 2, 1.0) == [True, True, True, False]


def test_empty_timestamps() -> None:
    assert evaluate_requests([], 2, 1.0) == []
`,
    },
  },
  {
    id: 'fb_a1_data_parsing',
    arena: 'arena_1_bare_metal',
    title: 'Structured Key-Value Log Parser',
    topic: 'Data Parsing',
    difficulty: 'foundations',
    brief:
      'Implement parse_kv_records(lines) to convert whitespace-delimited key=value log lines into dictionaries while ignoring blank lines and # comment lines, preserving = characters inside values, and raising ValueError on malformed tokens.',
    entryFile: 'src/solution.py',
    folders: ['src', 'tests'],
    hints: [
      'Strip each line; skip it if empty or if it starts with "#".',
      'Use token.split("=", 1) so URLs or base64 values containing extra "=" characters stay intact.',
      'Raise ValueError when a token has no "=" or has an empty key.',
    ],
    source: 'fallback_bank',
    files: {
      'src/solution.py': `"""Arena 1 (Bare-Metal) — Structured Key-Value Log Parser."""


def parse_kv_records(lines: list[str]) -> list[dict[str, str]]:
    """Parse whitespace-separated key=value log lines into dicts.

    Requirements:
    - Skip blank/whitespace-only lines and lines starting with '#'.
    - Preserve '=' characters that appear inside values (split only on first '=').
    - Raise ValueError if any token lacks '=' or has an empty key.
    """
    raise NotImplementedError("Implement parse_kv_records")
`,
      'tests/test_train.py': `"""Public Train Suite — Structured Key-Value Log Parser."""

from src.solution import parse_kv_records


def test_basic_records() -> None:
    result = parse_kv_records(["level=INFO user=ada", "level=WARN user=linus"])
    assert result == [
        {"level": "INFO", "user": "ada"},
        {"level": "WARN", "user": "linus"},
    ]


def test_skips_blank_lines() -> None:
    assert parse_kv_records(["", "   ", "status=ok"]) == [{"status": "ok"}]
`,
      'tests/test_hidden_audit.py': `"""Hidden Edge-Case Suite — Structured Key-Value Log Parser."""

import pytest
from src.solution import parse_kv_records


def test_preserves_equals_inside_values() -> None:
    assert parse_kv_records(["url=https://a.io?x=1&y=2"]) == [
        {"url": "https://a.io?x=1&y=2"}
    ]


def test_ignores_comment_lines() -> None:
    assert parse_kv_records(["# generated header", "a=1 b=2"]) == [
        {"a": "1", "b": "2"}
    ]


def test_malformed_token_raises() -> None:
    with pytest.raises(ValueError):
        parse_kv_records(["missing_equals_sign"])
`,
    },
  },
];

const ARENA_2_FALLBACKS: ArenaChallenge[] = [
  {
    id: 'fb_a2_discount_cap',
    arena: 'arena_2_hallucination_lab',
    title: 'Multi-Tier Cart Discount Engine',
    topic: 'Tiered Pricing & Rounding',
    difficulty: 'intermediate',
    brief:
      'An AI assistant generated this two-module discount calculator across src/billing.py and src/utils/rules.py. All public train tests pass, yet production audits report mispriced 5-item carts, uncapped nonprofit discounts, and unrejected negative prices.',
    bugSymptom:
      'Train tests pass 100%, but Hidden Audit tests fail on boundary item counts (exactly 5 items), combined discount capping (30% max), and negative price guards.',
    hallucinationCategory: 'boundary_and_policy_drift',
    entryFile: 'src/utils/rules.py',
    folders: ['src', 'src/utils', 'tests'],
    hints: [
      'Compare the docstring in src/utils/rules.py against the actual conditional operator for item_count.',
      'Check whether resolve_discount_rate enforces the documented 30% maximum cap.',
      'Inspect src/billing.py to see if negative item prices raise a ValueError as documented.',
    ],
    source: 'fallback_bank',
    files: {
      'src/utils/rules.py': `"""Tiered discount policy helpers."""

TIER_RATES: dict[str, float] = {
    "standard": 0.0,
    "student": 0.15,
    "nonprofit": 0.25,
}


def resolve_discount_rate(tier: str, item_count: int) -> float:
    """Return total discount rate: tier rate + 10% bulk bonus for 5+ items, capped at 30%."""
    base = TIER_RATES.get(tier.strip().lower(), 0.0)
    bulk = 0.10 if item_count > 5 else 0.0
    return round(base + bulk, 4)
`,
      'src/billing.py': `"""Order subtotal and discount calculation pipeline."""

from src.utils.rules import resolve_discount_rate


def compute_final_total(prices: list[float], tier: str = "standard") -> float:
    """Compute final payable amount rounded to 2 decimal places.

    Raises ValueError if any price in prices is negative.
    """
    if not prices:
        return 0.0
    subtotal = sum(prices)
    rate = resolve_discount_rate(tier, len(prices))
    return round(subtotal * (1.0 - rate), 2)
`,
      'tests/test_train.py': `"""Public Train Suite — passes on initial AI-generated code."""

from src.billing import compute_final_total


def test_standard_small_cart() -> None:
    assert compute_final_total([20.0, 30.0], "standard") == 50.0


def test_student_small_cart() -> None:
    assert compute_final_total([40.0, 60.0], "student") == 85.0


def test_standard_six_item_bulk_cart() -> None:
    assert compute_final_total([10.0] * 6, "standard") == 54.0
`,
      'tests/test_hidden_audit.py': `"""Hidden Audit Suite — exposes silent policy and boundary hallucinations."""

import pytest
from src.billing import compute_final_total


def test_exact_five_items_receives_bulk_bonus() -> None:
    assert compute_final_total([20.0] * 5, "standard") == 90.0


def test_nonprofit_bulk_respects_30_percent_cap() -> None:
    assert compute_final_total([10.0] * 6, "nonprofit") == 42.0


def test_negative_price_raises_value_error() -> None:
    with pytest.raises(ValueError):
        compute_final_total([15.0, -5.0], "standard")
`,
    },
  },
  {
    id: 'fb_a2_shared_state',
    arena: 'arena_2_hallucination_lab',
    title: 'Service Config Loader State Leak',
    topic: 'Mutable Shared State',
    difficulty: 'intermediate',
    brief:
      'An AI assistant split configuration loading across src/config_loader.py and src/utils/defaults.py. Single-call train tests pass, but consecutive calls on the same loader instance leak tags across unrelated service configurations.',
    bugSymptom:
      'Train tests pass 100%, but Hidden Audit tests detect cross-request state contamination in the nested tags list.',
    hallucinationCategory: 'shallow_copy_mutation',
    entryFile: 'src/utils/defaults.py',
    folders: ['src', 'src/utils', 'tests'],
    hints: [
      'Inspect what .copy() does to nested lists inside self._template in src/utils/defaults.py.',
      'Look at tags.extend(extra_tags) inside src/config_loader.py — which list object is being mutated?',
      'Use copy.deepcopy (or construct a fresh list copy) so every returned config is completely isolated.',
    ],
    source: 'fallback_bank',
    files: {
      'src/utils/defaults.py': `"""Baseline service configuration template holder."""


class ConfigTemplate:
    """Stores default service settings and returns isolated copies."""

    def __init__(self) -> None:
        self._template: dict[str, object] = {
            "retries": 3,
            "timeout_sec": 10,
            "tags": ["core"],
        }

    def snapshot(self) -> dict[str, object]:
        """Return a fresh independent copy of the default configuration."""
        return self._template.copy()
`,
      'src/config_loader.py': `"""Merges user overrides onto a baseline ConfigTemplate."""

from src.utils.defaults import ConfigTemplate


class ServiceConfigLoader:
    """Builds per-service configurations from a shared template."""

    def __init__(self) -> None:
        self._defaults = ConfigTemplate()

    def build(
        self,
        retries: int | None = None,
        extra_tags: list[str] | None = None,
    ) -> dict[str, object]:
        """Create an isolated config dict with optional retry override and extra tags."""
        cfg = self._defaults.snapshot()
        if retries is not None:
            cfg["retries"] = retries
        if extra_tags:
            tags = cfg["tags"]
            assert isinstance(tags, list)
            tags.extend(extra_tags)
        return cfg
`,
      'tests/test_train.py': `"""Public Train Suite — passes on initial AI-generated code."""

from src.config_loader import ServiceConfigLoader


def test_default_values() -> None:
    loader = ServiceConfigLoader()
    cfg = loader.build()
    assert cfg["retries"] == 3
    assert cfg["timeout_sec"] == 10
    assert cfg["tags"] == ["core"]


def test_override_retries() -> None:
    loader = ServiceConfigLoader()
    cfg = loader.build(retries=5)
    assert cfg["retries"] == 5
    assert cfg["timeout_sec"] == 10


def test_single_call_extra_tag() -> None:
    loader = ServiceConfigLoader()
    cfg = loader.build(extra_tags=["ml"])
    assert cfg["tags"] == ["core", "ml"]
`,
      'tests/test_hidden_audit.py': `"""Hidden Audit Suite — exposes cross-call mutable state pollution."""

from src.config_loader import ServiceConfigLoader


def test_consecutive_configs_stay_isolated() -> None:
    loader = ServiceConfigLoader()
    first = loader.build(extra_tags=["alpha"])
    second = loader.build(extra_tags=["beta"])
    assert first["tags"] == ["core", "alpha"]
    assert second["tags"] == ["core", "beta"]


def test_default_config_unpolluted_after_override() -> None:
    loader = ServiceConfigLoader()
    _ = loader.build(extra_tags=["temp"])
    clean = loader.build()
    assert clean["tags"] == ["core"]
`,
    },
  },
];

export function pickFallbackChallenge(
  arena: 'arena_1_bare_metal' | 'arena_2_hallucination_lab',
  topic: string,
  difficulty: ArenaDifficulty
): ArenaChallenge {
  const bank = arena === 'arena_1_bare_metal' ? ARENA_1_FALLBACKS : ARENA_2_FALLBACKS;
  const lowerTopic = topic.toLowerCase();

  const exactMatch = bank.find(
    (item) =>
      item.topic.toLowerCase().includes(lowerTopic) ||
      lowerTopic.includes(item.topic.toLowerCase())
  );

  const selected = exactMatch ?? bank[Math.floor(Math.random() * bank.length)];

  return {
    ...selected,
    id: `${selected.id}_${Date.now().toString(36)}`,
    difficulty,
    files: { ...selected.files },
    folders: [...selected.folders],
    hints: [...selected.hints],
  };
}