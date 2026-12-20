import { runLayout, type LayoutInput } from './layout';

self.onmessage = (e: MessageEvent<LayoutInput & { job: number }>) => {
  const out = runLayout(e.data);
  (self as unknown as Worker).postMessage({ job: e.data.job, ...out }, [out.x.buffer, out.y.buffer]);
};
