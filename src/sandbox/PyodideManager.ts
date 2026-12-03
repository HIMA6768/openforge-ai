import type {
  ExecutionRunResult,
  RunRequestOptions,
  TestCaseResult,
  WorkerStatus,
} from '@/types/runner';

export const EXECUTION_TIMEOUT_MS = 5000;
const WORKER_BOOT_TIMEOUT_MS = 45000;
const WORKER_SCRIPT_URL = '/workers/pyodide.worker.js';

interface WorkerRawResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  errorSummary?: string | null;
  tests: TestCaseResult[];
  durationMs: number;
}

interface WorkerInboundMessage {
  type: 'status' | 'result';
  status?: WorkerStatus;
  message?: string;
  runId?: string;
  result?: WorkerRawResult;
}

interface ActiveRunHandle {
  runId: string;
  mode: RunRequestOptions['mode'];
  targetFile?: string;
  startedAt: number;
  timerId: number;
  resolve: (result: ExecutionRunResult) => void;
}

type StatusListener = (status: WorkerStatus, message: string) => void;

function makeRunId(): string {
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function summarizeTestCounts(tests: TestCaseResult[]) {
  let passedCount = 0;
  let failedCount = 0;
  let trainPassed = 0;
  let trainTotal = 0;
  let hiddenPassed = 0;
  let hiddenTotal = 0;

  for (const test of tests) {
    const passed = test.status === 'pass';
    if (passed) passedCount += 1;
    else failedCount += 1;

    if (test.suite === 'hidden') {
      hiddenTotal += 1;
      if (passed) hiddenPassed += 1;
    } else {
      trainTotal += 1;
      if (passed) trainPassed += 1;
    }
  }

  return {
    passedCount,
    failedCount,
    trainPassed,
    trainTotal,
    hiddenPassed,
    hiddenTotal,
  };
}

class PyodideManager {
  private worker: Worker | null = null;
  private status: WorkerStatus = 'idle';
  private statusMessage = 'Python WebAssembly idle';
  private listeners = new Set<StatusListener>();
  private readyPromise: Promise<void> | null = null;
  private resolveReady: (() => void) | null = null;
  private rejectReady: ((err: Error) => void) | null = null;
  private activeRun: ActiveRunHandle | null = null;

  public getStatus(): { status: WorkerStatus; message: string } {
    return { status: this.status, message: this.statusMessage };
  }

  public subscribeStatus(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.status, this.statusMessage);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitStatus(status: WorkerStatus, message: string) {
    this.status = status;
    this.statusMessage = message;
    for (const listener of this.listeners) {
      listener(status, message);
    }
  }

  public warmup(): void {
    if (!this.worker) {
      this.spawnWorker();
    }
  }

  private spawnWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    const worker = new Worker(WORKER_SCRIPT_URL);
    this.worker = worker;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });

    const bootTimeoutId = window.setTimeout(() => {
      if (this.status === 'loading' || this.status === 'idle') {
        const err = new Error('Timed out while downloading Python WebAssembly runtime.');
        this.emitStatus('error', err.message);
        this.rejectReady?.(err);
        this.rejectReady = null;
        this.resolveReady = null;
      }
    }, WORKER_BOOT_TIMEOUT_MS);

    worker.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
      if (this.worker !== worker) return;
      const payload = event.data;
      if (!payload) return;

      if (payload.type === 'status' && payload.status) {
        const nextMsg = payload.message || '';
        this.emitStatus(payload.status, nextMsg);

        if (payload.status === 'ready') {
          window.clearTimeout(bootTimeoutId);
          this.resolveReady?.();
          this.resolveReady = null;
          this.rejectReady = null;
        } else if (payload.status === 'error') {
          window.clearTimeout(bootTimeoutId);
          this.rejectReady?.(new Error(nextMsg || 'Pyodide worker failed to initialize.'));
          this.rejectReady = null;
          this.resolveReady = null;
        }
        return;
      }

      if (payload.type === 'result' && payload.runId && payload.result) {
        if (!this.activeRun || this.activeRun.runId !== payload.runId) return;
        const handle = this.activeRun;
        this.activeRun = null;
        window.clearTimeout(handle.timerId);

        const raw = payload.result;
        const tests = Array.isArray(raw.tests) ? raw.tests : [];
        const counts = summarizeTestCounts(tests);

        handle.resolve({
          runId: handle.runId,
          mode: handle.mode,
          targetFile: handle.targetFile,
          ok: Boolean(raw.ok),
          timedOut: false,
          killedManually: false,
          durationMs: raw.durationMs || Math.max(1, Date.now() - handle.startedAt),
          stdout: raw.stdout || '',
          stderr: raw.stderr || '',
          errorSummary: raw.errorSummary || undefined,
          tests,
          ...counts,
          finishedAt: new Date().toISOString(),
        });
      }
    };

    worker.onerror = (errorEvent) => {
      if (this.worker !== worker) return;
      window.clearTimeout(bootTimeoutId);
      const errMsg = errorEvent.message || 'Unhandled Web Worker crash.';
      this.emitStatus('error', errMsg);
      this.rejectReady?.(new Error(errMsg));
      this.rejectReady = null;
      this.resolveReady = null;

      if (this.activeRun) {
        const handle = this.activeRun;
        this.activeRun = null;
        window.clearTimeout(handle.timerId);
        handle.resolve({
          runId: handle.runId,
          mode: handle.mode,
          targetFile: handle.targetFile,
          ok: false,
          timedOut: false,
          killedManually: false,
          durationMs: Math.max(1, Date.now() - handle.startedAt),
          stdout: '',
          stderr: errMsg,
          errorSummary: errMsg,
          tests: [],
          passedCount: 0,
          failedCount: 0,
          trainPassed: 0,
          trainTotal: 0,
          hiddenPassed: 0,
          hiddenTotal: 0,
          finishedAt: new Date().toISOString(),
        });
      }
    };

    this.emitStatus('loading', 'Loading Python WebAssembly runtime...');
    worker.postMessage({ type: 'init' });
  }

  private async ensureReady(): Promise<void> {
    if (this.status === 'ready' && this.worker) return;
    if (!this.worker || this.status === 'error') {
      this.spawnWorker();
    }
    if (this.readyPromise) {
      await this.readyPromise;
    }
  }

  public killActiveRun(reason: 'timeout' | 'manual' = 'manual'): void {
    const handle = this.activeRun;
    this.activeRun = null;

    if (handle) {
      window.clearTimeout(handle.timerId);
    }

    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    const isTimeout = reason === 'timeout';
    const summary = isTimeout
      ? `Execution terminated by hard ${(EXECUTION_TIMEOUT_MS / 1000).toFixed(1)}s infinite-loop kill switch.`
      : 'Execution stopped manually by user.';

    if (handle) {
      handle.resolve({
        runId: handle.runId,
        mode: handle.mode,
        targetFile: handle.targetFile,
        ok: false,
        timedOut: isTimeout,
        killedManually: !isTimeout,
        durationMs: isTimeout
          ? EXECUTION_TIMEOUT_MS
          : Math.max(1, Date.now() - handle.startedAt),
        stdout: '',
        stderr: summary,
        errorSummary: summary,
        tests: [],
        passedCount: 0,
        failedCount: 0,
        trainPassed: 0,
        trainTotal: 0,
        hiddenPassed: 0,
        hiddenTotal: 0,
        finishedAt: new Date().toISOString(),
      });
    }

    // Immediately respawn a clean worker in the background so the next run is instant
    this.spawnWorker();
  }

  public async run(options: RunRequestOptions): Promise<ExecutionRunResult> {
    if (this.activeRun) {
      this.killActiveRun('manual');
    }

    const runId = makeRunId();

    try {
      await this.ensureReady();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Python WebAssembly failed to initialize.';
      return {
        runId,
        mode: options.mode,
        targetFile: options.entryFile,
        ok: false,
        timedOut: false,
        killedManually: false,
        durationMs: 0,
        stdout: '',
        stderr: message,
        errorSummary: message,
        tests: [],
        passedCount: 0,
        failedCount: 0,
        trainPassed: 0,
        trainTotal: 0,
        hiddenPassed: 0,
        hiddenTotal: 0,
        finishedAt: new Date().toISOString(),
      };
    }

    if (!this.worker) {
      return {
        runId,
        mode: options.mode,
        targetFile: options.entryFile,
        ok: false,
        timedOut: false,
        killedManually: false,
        durationMs: 0,
        stdout: '',
        stderr: 'Python Web Worker is unavailable.',
        errorSummary: 'Python Web Worker is unavailable.',
        tests: [],
        passedCount: 0,
        failedCount: 0,
        trainPassed: 0,
        trainTotal: 0,
        hiddenPassed: 0,
        hiddenTotal: 0,
        finishedAt: new Date().toISOString(),
      };
    }

    return new Promise<ExecutionRunResult>((resolve) => {
      const startedAt = Date.now();
      const timerId = window.setTimeout(() => {
        this.killActiveRun('timeout');
      }, EXECUTION_TIMEOUT_MS);

      this.activeRun = {
        runId,
        mode: options.mode,
        targetFile: options.entryFile,
        startedAt,
        timerId,
        resolve,
      };

      this.emitStatus(
        'running',
        options.mode === 'file' ? 'Executing Python file...' : 'Running test suite...'
      );

      this.worker?.postMessage({
        type: 'run',
        runId,
        mode: options.mode,
        files: options.files,
        folders: options.folders,
        entryFile: options.entryFile,
        suiteFilter: options.suiteFilter || 'all',
      });
    });
  }
}

export const pyodideManager = new PyodideManager();