export type WorkerStatus = 'idle' | 'loading' | 'ready' | 'running' | 'error';

export type TestSuiteKind = 'train' | 'hidden';

export type ExecutionMode = 'file' | 'tests';

export interface TestCaseResult {
  id: string;
  filePath: string;
  name: string;
  suite: TestSuiteKind;
  status: 'pass' | 'fail' | 'error';
  durationMs: number;
  message?: string;
  traceback?: string;
}

export interface RunRequestOptions {
  mode: ExecutionMode;
  files: Record<string, string>;
  folders: string[];
  entryFile?: string;
  suiteFilter?: 'all' | TestSuiteKind;
}

export interface ExecutionRunResult {
  runId: string;
  mode: ExecutionMode;
  targetFile?: string;
  ok: boolean;
  timedOut: boolean;
  killedManually: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
  errorSummary?: string;
  tests: TestCaseResult[];
  passedCount: number;
  failedCount: number;
  trainPassed: number;
  trainTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  finishedAt: string;
}

export interface FlightSnapshot {
  id: string;
  timestamp: string;
  label: string;
  eventType:
    | 'init'
    | 'edit_diff'
    | 'file_created'
    | 'file_renamed'
    | 'file_deleted'
    | 'test_run';
  activeFilePath: string | null;
  changedFilePath?: string;
  files: Record<string, string>;
  folders: string[];
  testSummary?: {
    passed: number;
    failed: number;
    timedOut: boolean;
    mode: ExecutionMode;
  };
}