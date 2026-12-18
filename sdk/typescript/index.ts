import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

export type Status = 'open' | 'escalated' | 'reviewed';
export type Decision = {
  claim: string;
  status: Status;
  revision: number;
  note: string;
  updated: string;
  actor: string;
};
export type Value = {
  status: 'supported' | 'contradicted' | 'insufficient_evidence';
  value: string | null;
  exact: string | null;
  date: string;
};
export type Finding = {
  id: string;
  before: Value;
  after: Value;
  timeline: Value[];
  review: boolean;
  flips: number;
  impact: 'unchanged' | 'value_changed' | 'conclusion_changed' | 'indeterminate';
};
export type Report = {
  version: 2;
  input_sha256: string;
  findings: Finding[];
  period: string;
  published: string;
  as_of: string;
};
type Saved = { digest: string; created: boolean; attention: number };
type Summary = { digest: string; title: string; actor: string; created: string; attention: number };
const sha = (raw: string) => createHash('sha256').update(raw).digest('hex');

export function check(panel: string, binary = 'veribind'): Report {
  const js = binary.endsWith('.cjs');
  const raw = execFileSync(
    js ? process.execPath : binary,
    js ? [binary, '--report'] : ['check', '-', '--json'],
    {
      input: panel,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 30000,
      stdio: 'pipe',
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
      },
    },
  );
  const r = JSON.parse(raw);
  if (r.version !== 2 || r.input_sha256 !== sha(panel)) throw new Error('Expected a matching v2 report');
  return r;
}

export class TeamError extends Error {
  constructor(readonly status: number) {
    super(`Veribind Team request failed (HTTP ${status})`);
  }
}
function id(s: string) {
  if (!/^[a-z0-9][a-z0-9_.-]*$/i.test(s)) throw new Error('Invalid path component');
  return s;
}
export class Team {
  #root: string;
  #token: string;
  constructor(origin: string, token: string, workspace: string) {
    const u = new URL(origin);
    if (
      u.username ||
      u.password ||
      u.pathname !== '/' ||
      u.search ||
      u.hash ||
      /[\\\s]/.test(origin) ||
      !(
        u.protocol === 'https:' ||
        (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname))
      )
    )
      throw new Error('Use HTTPS or a loopback HTTP origin');
    this.#root = u.origin + '/v1/workspaces/' + id(workspace);
    this.#token = token;
  }
  async #send<T>(path: string, method = 'GET', body?: object): Promise<T> {
    const r = await fetch(this.#root + path, {
      method,
      body: JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + this.#token, 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) {
      await r.body?.cancel();
      throw new TeamError(r.status);
    }
    return (await r.json()) as T;
  }
  async submit(panel: string) {
    const result = await this.#send<Saved>('/reports', 'POST', { panel });
    if (result.digest !== sha(panel)) throw new Error('Digest mismatch');
    return result;
  }
  reports(offset = 0) {
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid offset');
    return this.#send<Summary[]>('/reports?offset=' + offset);
  }
  report(digest: string) {
    return this.#send<{ panel: string; report: Report; decisions: Decision[] }>('/reports/' + id(digest));
  }
  decide(digest: string, claim: string, revision: number, status: Status, note = '') {
    return this.#send<Decision>('/reports/' + id(digest) + '/claims/' + id(claim), 'PUT', {
      revision,
      status,
      note,
    });
  }
  audit() {
    return this.#send<{ valid: boolean; events?: number; head?: string; first_bad?: number }>(
      '/audit/verify',
    );
  }
}
