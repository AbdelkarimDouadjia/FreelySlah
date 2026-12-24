// Runs an agent's calculation in its own thread. A big table keeps a processor busy for seconds: on the
// main thread it would hold up every other request, and the timer meant to stop it could not even
// fire. A thread can be ended at any moment, so cancel and timeout really stop the work.
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";

const WORK = {
  table: async () => (await import("./dataAnalyst.js")).analyzeTable,
  document: async () => (await import("./documentReader.js")).readDocument,
};

/** Resolves with the result of WORK[name](input); an aborted signal ends the thread. */
export const compute = (name, input, { signal } = {}) =>
  new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { name, input }, resourceLimits: { maxOldGenerationSizeMb: 160 } });
    const stop = () => {
      reject(signal.reason);
      worker.terminate();
    };
    signal?.addEventListener("abort", stop, { once: true });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", () => {
      signal?.removeEventListener("abort", stop);
      reject(new Error("The calculation ended without a result.")); // no effect after a result
    });
  });

if (!isMainThread && workerData?.name in WORK) {
  const work = await WORK[workerData.name]();
  parentPort.postMessage(work(workerData.input));
}
