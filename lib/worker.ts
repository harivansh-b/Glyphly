import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createInterface } from "node:readline";

/** A problem the person can fix. Its message is safe to show. */
export class UserError extends Error {
  // Checked by name: the startup hook and the routes are bundled apart, so `instanceof` can miss.
  name = "UserError";
}

type Reply = { id: string; ok: boolean; result?: unknown; error?: string; user?: boolean };
type Job = { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout };
type Worker = { child: ChildProcessWithoutNullStreams; jobs: Map<string, Job> };

const TIMEOUT = 30_000;
const MAX_WAITING = 12;

// Loading OpenCV takes over a second, so one Python process stays up between requests.
const store = globalThis as typeof globalThis & { glyphlyWorker?: Worker };

function start(): Worker {
  const python = process.env.PYTHON_BIN || (process.platform === "win32" ? "python" : "python3");
  const script = path.join(process.cwd(), "scripts", "generate_font.py");
  const child = spawn(/* turbopackIgnore: true */ python, [script, "--serve"], {
    windowsHide: true,
    env: { ...process.env, OPENAI_API_KEY: "" },
  });
  const worker: Worker = { child, jobs: new Map() };

  const fail = (reason: string) => {
    if (store.glyphlyWorker === worker) store.glyphlyWorker = undefined;
    for (const job of worker.jobs.values()) {
      clearTimeout(job.timer);
      job.reject(new Error(reason));
    }
    worker.jobs.clear();
  };
  child.on("error", (error) => {
    console.error("glyphly: could not start Python.", error.message);
    fail("worker failed to start");
  });
  child.on("exit", (code) => fail(`worker exited (${code})`));
  child.stdin.on("error", () => fail("worker input closed"));
  child.stderr.on("data", (chunk) => console.error(String(chunk).trimEnd()));

  createInterface({ input: child.stdout }).on("line", (line) => {
    let reply: Reply;
    try {
      reply = JSON.parse(line);
    } catch {
      return;
    }
    const job = worker.jobs.get(reply.id);
    if (!job) return;
    worker.jobs.delete(reply.id);
    clearTimeout(job.timer);
    if (reply.ok) job.resolve(reply.result);
    else job.reject(reply.user ? new UserError(reply.error) : new Error(reply.error));
  });
  return worker;
}

export function runWorker<T>(request: Record<string, unknown>): Promise<T> {
  const worker = (store.glyphlyWorker ??= start());
  if (worker.jobs.size >= MAX_WAITING)
    return Promise.reject(new UserError("Glyphly is busy right now. Try again in a moment."));
  return new Promise<T>((resolve, reject) => {
    const id = randomUUID();
    const timer = setTimeout(() => {
      worker.jobs.delete(id);
      reject(new UserError("That photo took too long. Crop it to just the lettering and try again."));
      worker.child.kill();
    }, TIMEOUT);
    worker.jobs.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
    worker.child.stdin.write(JSON.stringify({ ...request, id }) + "\n");
  });
}

export function warmWorker() {
  store.glyphlyWorker ??= start();
}
