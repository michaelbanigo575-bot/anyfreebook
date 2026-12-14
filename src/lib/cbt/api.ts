import type { CbtApi } from './shared';

async function call<T>(body: object): Promise<T> {
  const res = await fetch('/api/cbt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.code || 'cbt:failed');
  return data.data as T;
}

export const siteCbtApi: CbtApi = {
  bank: () => call({ action: 'bank' }),
  start: input => call({ action: 'start', ...input }),
  submit: (id, answers) => call({ action: 'submit', id, answers }),
  report: question => call({ action: 'report', question }),
};
