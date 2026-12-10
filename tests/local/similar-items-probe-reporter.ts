import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type {
  Reporter,
  TestError,
  TestResult,
} from "playwright/types/testReporter";

export type TimeoutProbeReport = {
  errors: string[];
  results: { status: TestResult["status"]; errors: string[] }[];
};

function message(error: TestError) {
  return error.message ?? error.value ?? "";
}

export default class SimilarItemsProbeReporter implements Reporter {
  private report: TimeoutProbeReport = { errors: [], results: [] };

  onError(error: TestError) {
    this.report.errors.push(message(error));
  }

  onTestEnd(_test: unknown, result: TestResult) {
    this.report.results.push({
      status: result.status,
      errors: result.errors.map(message),
    });
  }

  async onEnd() {
    // The cancellation case opens IPC and holds stdin until fixture teardown.
    if (process.send) {
      process.stdin.resume();
      const released = once(process.stdin, "end", {
        signal: AbortSignal.timeout(15000),
      });
      process.send("probe awaiting teardown");
      await released;
    }

    const path = process.env.QUERINO_SIMILAR_ITEMS_PROBE_REPORT;
    if (!path) throw new Error("Missing Similar Items probe report path");
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(this.report));
  }
}
