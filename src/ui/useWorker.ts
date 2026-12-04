import { useEffect, useRef, useState } from 'react';

/** Spouští výpočty ve web workeru, aby aplikace mezitím reagovala. */
export function useWorker<R>() {
  const ref = useRef<Worker | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; best?: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => ref.current?.terminate(), []);
  const run = (msg: unknown, onResult: (r: R) => void) => {
    ref.current?.terminate();
    const w = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
    ref.current = w;
    setRunning(true);
    setError(null);
    setProgress({ done: 0, total: 1 });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') setProgress({ done: m.done, total: m.total, best: m.best });
      else if (m.type === 'result') {
        setRunning(false);
        setProgress(null);
        onResult(m.result as R);
        w.terminate();
      } else if (m.type === 'error') {
        setRunning(false);
        setError(m.error);
        w.terminate();
      }
    };
    w.onerror = (e) => {
      setRunning(false);
      setError(String(e.message));
    };
    w.postMessage(msg);
  };
  const cancel = () => {
    ref.current?.terminate();
    setRunning(false);
    setProgress(null);
  };
  return { run, cancel, running, progress, error };
}
