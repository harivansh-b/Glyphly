/** Start the Python worker with the server, so the first photo isn't the slow one. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { warmWorker } = await import("./lib/worker");
  warmWorker();
}
