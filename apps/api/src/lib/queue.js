// Job queues behind one interface: BullMQ when REDIS_URL is set, otherwise an in-process queue with the same
// behaviour (attempts, exponential backoff, concurrency, progress callbacks). Processors throw `Unrecoverable`
// for failures that a retry can't fix (e.g. an unreadable file).
import { config, isTest } from '../config.js';
import { logger } from './logger.js';
import { recordEvent } from './ops.js';

export class Unrecoverable extends Error {}

const queues = new Map();
const DEFAULTS = { attempts: 3, concurrency: 2 };

function memoryQueue(name) {
  const pending = [];
  let running = 0;
  let waiting = 0; // jobs sleeping before a retry
  let failedCount = 0;
  let handler = null;
  let opts = DEFAULTS;
  const idle = new Set();
  const settle = () => { if (!running && !waiting && !pending.length) for (const r of idle) { idle.delete(r); r(); } };

  const runOne = async (job) => {
    running += 1;
    try {
      job.attemptsMade += 1;
      await handler(job);
    } catch (err) {
      const retry = !(err instanceof Unrecoverable) && job.attemptsMade < job.opts.attempts;
      logger[retry ? 'warn' : 'error']({ queue: name, jobId: job.id, attempt: job.attemptsMade, code: err.code, err: err.message }, retry ? 'Job failed, will retry' : 'Job failed');
      if (!retry) recordEvent('error', `queue:${name}`, err.message);
      if (retry) {
        running -= 1; waiting += 1;
        setTimeout(() => { waiting -= 1; pending.push(job); pump(); }, config.QUEUE_BACKOFF_MS * 2 ** (job.attemptsMade - 1));
        return;
      }
      failedCount += 1;
      await opts.onFailed?.(job, err);
    }
    running -= 1;
    pump();
  };
  function pump() {
    while (handler && running < opts.concurrency && pending.length) runOne(pending.shift());
    settle();
  }
  let seq = 0;
  return {
    driver: 'memory',
    async add(data, jobOpts = {}) {
      const job = { id: `${name}-${++seq}`, name, data, attemptsMade: 0, opts: { attempts: jobOpts.attempts ?? opts.attempts } };
      pending.push(job);
      setImmediate(pump);
      return { id: job.id };
    },
    process(fn, o = {}) { handler = fn; opts = { ...DEFAULTS, ...o }; pump(); },
    stats: async () => ({ waiting: pending.length + waiting, active: running, failed: failedCount }),
    // Resolves when nothing is queued or running (tests).
    drained: () => new Promise((r) => { idle.add(r); setImmediate(settle); }),
    async close() {},
  };
}

async function bullQueue(name) {
  const { Queue, Worker, UnrecoverableError } = await import('bullmq');
  const connection = { url: config.REDIS_URL, maxRetriesPerRequest: null };
  const queue = new Queue(name, { connection: { ...connection } });
  let worker = null;
  return {
    driver: 'bullmq',
    add: (data, o = {}) => queue.add(name, data, { attempts: o.attempts ?? DEFAULTS.attempts, backoff: { type: 'exponential', delay: config.QUEUE_BACKOFF_MS }, removeOnComplete: 1000, removeOnFail: 5000 }),
    process(fn, o = {}) {
      worker = new Worker(name, async (job) => {
        try { return await fn(job); } catch (err) {
          if (err instanceof Unrecoverable) throw new UnrecoverableError(err.message);
          throw err;
        }
      }, { connection: { ...connection }, concurrency: o.concurrency ?? DEFAULTS.concurrency });
      worker.on('failed', (job, err) => {
        if (job && (job.attemptsMade >= (job.opts.attempts || 1) || err?.name === 'UnrecoverableError')) o.onFailed?.(job, err);
      });
    },
    stats: async () => { const c = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed'); return { waiting: (c.waiting || 0) + (c.delayed || 0), active: c.active || 0, failed: c.failed || 0 }; },
    drained: async () => {},
    async close() { await worker?.close(); await queue.close(); },
  };
}

// One queue object per name and process.
export async function getQueue(name) {
  if (!queues.has(name)) queues.set(name, config.REDIS_URL && !isTest ? bullQueue(name) : Promise.resolve(memoryQueue(name)));
  return queues.get(name);
}

export async function queueStats() {
  const out = [];
  for (const [name, q] of queues) {
    try { const queue = await q; out.push({ name, driver: queue.driver, ...(await queue.stats()) }); } catch (err) { out.push({ name, error: err.message }); }
  }
  return out;
}

export async function closeQueues() {
  for (const q of queues.values()) await (await q).close();
  queues.clear();
}
