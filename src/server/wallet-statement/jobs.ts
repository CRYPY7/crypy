import "server-only";
import { randomBytes } from "node:crypto";
import type { StatementJobAnswer, StatementProblem, StatementStep, StatementView } from "@/lib/statement/view";

/**
 * Wallet Statement jobs: two at once, one per person, the rest in line. Everything lives in this process's memory and
 * is deleted 24 hours after the statement was made (sooner if many large ones are kept); wallet addresses are never
 * logged or saved. A job's id is random and only its maker gets it, so it also works after signing in.
 * Plain code with its work passed in, so it is unit-tested.
 */
export const MAX_RUNNING = 2;
export const MAX_QUEUED = 10;
export const KEEP_MS = 24 * 3_600_000;
/** Most rows kept over all finished statements (about 60 MB): the oldest are dropped first. */
export const MAX_KEPT_ROWS = 120_000;

export interface JobControl {
  signal: AbortSignal;
  step: (step: StatementStep, found?: number) => void;
}

export type JobOutcome = { view: StatementView } | { problem: StatementProblem; transactions?: number };

interface Job {
  id: string;
  subject: string;
  status: StatementJobAnswer["status"];
  step: StatementStep;
  found: number | null;
  outcome: JobOutcome | null;
  work: (control: JobControl) => Promise<JobOutcome>;
  /** Gives the day's use back; called once when no statement was made. */
  giveBack: () => Promise<void>;
  controller: AbortController;
  finishedAt: number | null;
}

export class StatementJobs {
  private jobs = new Map<string, Job>();

  constructor(private now: () => number = Date.now) {}

  activeOf(subject: string): string | null {
    for (const j of this.jobs.values())
      if (j.subject === subject && (j.status === "queued" || j.status === "running")) return j.id;
    return null;
  }

  full(): boolean {
    return [...this.jobs.values()].filter((j) => j.status === "queued").length >= MAX_QUEUED;
  }

  start(subject: string, work: Job["work"], giveBack: Job["giveBack"]): string {
    this.prune();
    const id = randomBytes(16).toString("hex");
    this.jobs.set(id, {
      id,
      subject,
      status: "queued",
      step: "queued",
      found: null,
      outcome: null,
      work,
      giveBack,
      controller: new AbortController(),
      finishedAt: null,
    });
    this.pump();
    return id;
  }

  answer(id: string): StatementJobAnswer | null {
    this.prune();
    const job = this.jobs.get(id);
    if (!job) return null;
    const waiting = [...this.jobs.values()].filter((j) => j.status === "queued");
    const problem = job.outcome && "problem" in job.outcome ? job.outcome : null;
    return {
      id,
      status: job.status,
      step: job.step,
      found: job.found,
      position: job.status === "queued" ? waiting.indexOf(job) + 1 : null,
      problem: problem?.problem ?? null,
      transactions: problem?.transactions ?? null,
      view: job.outcome && "view" in job.outcome ? job.outcome.view : null,
    };
  }

  /** Stops a job and gives the day's use back. A finished one stays as it is. */
  cancel(id: string): boolean {
    const job = this.jobs.get(id);
    if (!job || job.finishedAt !== null || job.status === "cancelled") return false;
    const waiting = job.status === "queued";
    job.controller.abort();
    job.status = "cancelled";
    void job.giveBack().catch(() => {});
    // A running one keeps its place until its last read ends (see run).
    if (waiting) job.finishedAt = this.now();
    this.pump();
    return true;
  }

  private running = 0;

  private pump() {
    for (const job of this.jobs.values()) {
      if (this.running >= MAX_RUNNING) return;
      if (job.status !== "queued") continue;
      job.status = "running";
      job.step = "blocks";
      this.running++;
      void this.run(job).finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  private async run(job: Job) {
    let outcome: JobOutcome;
    try {
      outcome = await job.work({
        signal: job.controller.signal,
        step: (step, found) => {
          job.step = step;
          if (found !== undefined) job.found = found;
        },
      });
    } catch {
      outcome = { problem: "error" };
    }
    job.finishedAt = this.now();
    if (job.controller.signal.aborted) return;
    job.outcome = outcome;
    job.status = "view" in outcome ? "done" : "failed";
    if (job.status === "failed") await job.giveBack().catch(() => {});
  }

  private prune() {
    const now = this.now();
    let rows = 0;
    const finished = [...this.jobs.values()]
      .filter((j) => j.finishedAt !== null)
      .sort((a, b) => b.finishedAt! - a.finishedAt!);
    for (const job of finished) {
      rows += job.outcome && "view" in job.outcome ? job.outcome.view.rows.length : 0;
      if (now - job.finishedAt! > KEEP_MS || rows > MAX_KEPT_ROWS) this.jobs.delete(job.id);
    }
  }
}

const memory = globalThis as unknown as { __crypyStatementJobs?: StatementJobs };
export const statementJobs = (memory.__crypyStatementJobs ??= new StatementJobs());
