export interface PartitionedMissionFiles {
  /** Files visible in Explorer & Monaco (src/** + read-only tests/test_train.py) */
  visibleFiles: Record<string, string>;
  /** Visible folders only */
  visibleFolders: string[];
  /** Hidden grading suites (tests/test_hidden*.py) kept out of UI state */
  hiddenTestFiles: Record<string, string>;
  /** Combined test map (train + hidden) used to compute the SHA-256 digest */
  allTestFiles: Record<string, string>;
}

const HIDDEN_TEST_RX = /(?:^|\/)test_hidden[^/]*\.py$/i;
const LOCKED_TEST_RX = /(?:^|\/)test_[^/]+\.py$/i;

export function isHiddenTestPath(filePath: string): boolean {
  return HIDDEN_TEST_RX.test(filePath.trim());
}

export function isLockedTestPath(filePath: string): boolean {
  return LOCKED_TEST_RX.test(filePath.trim());
}

export function partitionMissionFilesSync(
  rawFiles: Record<string, string>,
  rawFolders: string[]
): PartitionedMissionFiles {
  const visibleFiles: Record<string, string> = {};
  const hiddenTestFiles: Record<string, string> = {};
  const allTestFiles: Record<string, string> = {};

  for (const [path, content] of Object.entries(rawFiles)) {
    if (isHiddenTestPath(path)) {
      hiddenTestFiles[path] = content;
      allTestFiles[path] = content;
    } else {
      visibleFiles[path] = content;
      if (isLockedTestPath(path)) {
        allTestFiles[path] = content;
      }
    }
  }

  const visiblePaths = Object.keys(visibleFiles);
  const visibleFolders = rawFolders.filter((folder) => {
    const prefix = `${folder}/`;
    return visiblePaths.some((fp) => fp.startsWith(prefix));
  });

  return {
    visibleFiles,
    visibleFolders,
    hiddenTestFiles,
    allTestFiles,
  };
}

export async function computeTestSuiteHash(
  allTestFiles: Record<string, string>
): Promise<string> {
  const sortedPaths = Object.keys(allTestFiles)
    .filter((p) => LOCKED_TEST_RX.test(p))
    .sort();

  const canonical = sortedPaths
    .map((path) => {
      const normalized = (allTestFiles[path] ?? '').replace(/\r\n/g, '\n');
      return `FILE:${path}\nLEN:${normalized.length}\n${normalized}`;
    })
    .join('\n---NK-TEST-BOUNDARY---\n');

  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyTestSuiteIntegrity(
  expectedHash: string | null,
  visibleFiles: Record<string, string>,
  hiddenTestFiles: Record<string, string>
): Promise<{ valid: boolean; actualHash: string }> {
  if (!expectedHash) {
    return { valid: true, actualHash: '' };
  }

  const combinedTests: Record<string, string> = { ...hiddenTestFiles };
  for (const [path, content] of Object.entries(visibleFiles)) {
    if (isLockedTestPath(path)) {
      combinedTests[path] = content;
    }
  }

  const actualHash = await computeTestSuiteHash(combinedTests);
  return {
    valid: actualHash === expectedHash,
    actualHash,
  };
}