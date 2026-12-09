import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isWorkerOwner, resetWorkerOwner } from "@/server/worker-owner";
import { jobHeartbeat, noteJobRun, registerJob, resetJobHeartbeats } from "@/server/health/jobs";
import { CONFLICT_GRACE_MS, lastingConflict } from "@/server/telegram/bot";

describe("background worker owner (updates without a gap)", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "crypy-owner-"));
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    resetWorkerOwner();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("without an instance port (PC, tests, the old single service) the process is the owner", () => {
    vi.stubEnv("CRYPY_INSTANCE_PORT", "");
    writeFileSync(join(dir, ".crypy-worker"), "3001\n");
    expect(isWorkerOwner()).toBe(true);
  });

  it("without the file the process is the owner", () => {
    vi.stubEnv("CRYPY_INSTANCE_PORT", "3000");
    expect(isWorkerOwner()).toBe(true);
  });

  it("only the process whose port the file names runs the worker, and follows the hand-over", () => {
    vi.stubEnv("CRYPY_INSTANCE_PORT", "3000");
    writeFileSync(join(dir, ".crypy-worker"), "3000\n");
    expect(isWorkerOwner(1_000)).toBe(true);
    writeFileSync(join(dir, ".crypy-worker"), "3001\n");
    // Read at most every 5 s.
    expect(isWorkerOwner(2_000)).toBe(true);
    expect(isWorkerOwner(6_001)).toBe(false);
  });
});

describe("background worker as its own service (S4)", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "crypy-owner-"));
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    resetWorkerOwner();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("the worker service runs the jobs while the file names it; the website instances don't", () => {
    writeFileSync(join(dir, ".crypy-worker"), "worker\n");
    vi.stubEnv("CRYPY_ROLE", "worker");
    vi.stubEnv("CRYPY_INSTANCE_PORT", "");
    expect(isWorkerOwner(1_000)).toBe(true);
    resetWorkerOwner();
    vi.stubEnv("CRYPY_ROLE", "web");
    vi.stubEnv("CRYPY_INSTANCE_PORT", "3000");
    expect(isWorkerOwner(1_000)).toBe(false);
  });

  it("if the worker doesn't start, update.sh names the live website instance and it takes over", () => {
    vi.stubEnv("CRYPY_ROLE", "web");
    vi.stubEnv("CRYPY_INSTANCE_PORT", "3001");
    writeFileSync(join(dir, ".crypy-worker"), "worker\n");
    expect(isWorkerOwner(1_000)).toBe(false);
    writeFileSync(join(dir, ".crypy-worker"), "3001\n");
    expect(isWorkerOwner(7_000)).toBe(true);
  });

  it("a process taking over the work starts its job heartbeats afresh (site health 2026-12-09)", () => {
    resetJobHeartbeats();
    vi.stubEnv("CRYPY_INSTANCE_PORT", "3000");
    writeFileSync(join(dir, ".crypy-worker"), "worker\n");
    registerJob("checker", 60_000, 0);
    expect(isWorkerOwner(1_000)).toBe(false);
    writeFileSync(join(dir, ".crypy-worker"), "3000\n");
    expect(isWorkerOwner(10_000_000)).toBe(true);
    expect(jobHeartbeat("checker")?.startedAt).toBe(10_000_000);
    noteJobRun("checker", null, 10_000_100);
    expect(jobHeartbeat("checker")?.lastOkAt).toBe(10_000_100);
  });
});

describe("Telegram bot conflicts", () => {
  it("a short conflict (an update's switch) isn't a problem; a lasting one is", () => {
    expect(lastingConflict(undefined, 1_000)).toBe(false);
    expect(lastingConflict(0, CONFLICT_GRACE_MS)).toBe(false);
    expect(lastingConflict(0, CONFLICT_GRACE_MS + 1)).toBe(true);
  });
});
