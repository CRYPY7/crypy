import "server-only";

/**
 * Phase timings for slow server reads (Portfolio history, P&L). Silent unless CRYPY_PROFILE=1, then one JSON line per
 * read on the server log: {"profile":"history","chain":"bsc","range":"30d","ms":{"blocks":120,...},"total":900}.
 * Never logs wallet addresses.
 */
export function profiler(name: string, context: Record<string, string | number> = {}) {
  const start = performance.now();
  let last = start;
  const ms: Record<string, number> = {};
  return {
    mark(phase: string) {
      const now = performance.now();
      ms[phase] = Math.round((ms[phase] ?? 0) + now - last);
      last = now;
    },
    done(extra: Record<string, string | number> = {}) {
      if (process.env.CRYPY_PROFILE !== "1") return;
      console.log(
        JSON.stringify({ profile: name, ...context, ...extra, ms, total: Math.round(performance.now() - start) }),
      );
    },
  };
}
