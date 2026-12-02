// Opt-in probe (?detect=debugger). A worker runs `debugger;` and reports how long that took.
// With DevTools closed the statement is a no-op (< 1 ms). With DevTools open it pauses *this
// worker thread* until the user resumes it, so the elapsed time is huge. The page's own
// thread is never paused, but the DevTools user will see "Paused in debugger" for the worker:
// that is why this is off by default.
self.onmessage = () => {
  const t0 = performance.now();
  debugger; // eslint-disable-line no-debugger
  self.postMessage({ ms: performance.now() - t0 });
};
