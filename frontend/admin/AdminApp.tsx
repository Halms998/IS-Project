import { FormEvent, useEffect, useState } from 'react';

// The admin interface for creating elections and handing out voter tokens.
//
// Security: the admin API key is NEVER written into this source file or the built bundle.
// The administrator pastes it into the field below; it is held only in React state (memory),
// is sent solely on the admin requests this page makes, and is gone on reload. The separate
// voter page (index.html) does not use this page and never sees the key.

const API = '/api';

type Election = {
  id: number;
  name: string;
  candidates: string[];
  numVoters: number;
  status: 'open' | 'tallied';
  createdAt: string;
};

type ElectionSummary = Election & {
  tokensIssued: number;
  tokensUsed: number;
  ballotCount: number;
};

type CreateResult = { election: Election; tokens: string[] };

// Calls the API. When adminKey is given, it is sent in the x-admin-key header for that one request.
async function apiRequest<T>(path: string, options: RequestInit = {}, adminKey?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers as Record<string, string>) };
  if (adminKey) {
    headers['x-admin-key'] = adminKey;
  }
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error?.message || `Request failed (${response.status})`);
  }
  return data as T;
}

function tokensToCsv(tokens: string[]): string {
  const rows = ['voter_number,token', ...tokens.map((token, index) => `${index + 1},${token}`)];
  return rows.join('\r\n') + '\r\n';
}

function downloadCsv(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function AdminApp() {
  const [adminKey, setAdminKey] = useState('');
  const [name, setName] = useState('');
  const [candidates, setCandidates] = useState<string[]>(['', '']);
  const [numVoters, setNumVoters] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CreateResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [elections, setElections] = useState<ElectionSummary[]>([]);

  // Load the list of existing elections. This route is public, so no key is needed.
  async function refreshElections() {
    try {
      const data = await apiRequest<{ elections: Election[] }>('/elections');
      const summaries = await Promise.all(
        data.elections.map((election) => apiRequest<ElectionSummary>(`/elections/${election.id}`)),
      );
      setElections(summaries.reverse());
    } catch {
      // Leave the list as it is; the create form still works.
    }
  }

  useEffect(() => {
    refreshElections();
  }, []);

  function setCandidate(index: number, value: string) {
    setCandidates((current) => current.map((candidate, i) => (i === index ? value : candidate)));
  }

  function addCandidate() {
    setCandidates((current) => [...current, '']);
  }

  function removeCandidate(index: number) {
    setCandidates((current) => (current.length > 2 ? current.filter((_, i) => i !== index) : current));
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError('');
    setResult(null);
    setCopied(false);

    const trimmedKey = adminKey.trim();
    if (!trimmedKey) {
      setError('Enter the admin API key before creating an election.');
      return;
    }
    const cleanCandidates = candidates.map((candidate) => candidate.trim()).filter((candidate) => candidate.length > 0);
    if (cleanCandidates.length < 2) {
      setError('Enter at least two candidate names.');
      return;
    }
    if (new Set(cleanCandidates).size !== cleanCandidates.length) {
      setError('Candidate names must be unique.');
      return;
    }
    const voters = Number(numVoters);
    if (!Number.isInteger(voters) || voters < 2) {
      setError('The number of voters must be a whole number of at least 2.');
      return;
    }

    setBusy(true);
    try {
      const created = await apiRequest<CreateResult>(
        '/elections',
        { method: 'POST', body: JSON.stringify({ name: name.trim(), candidates: cleanCandidates, numVoters: voters }) },
        trimmedKey,
      );
      setResult(created);
      setName('');
      setCandidates(['', '']);
      setNumVoters('10');
      refreshElections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the election.');
    } finally {
      setBusy(false);
    }
  }

  async function copyTokens() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.tokens.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy to the clipboard. Use Download CSV instead.');
    }
  }

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div>
          <p className="eyebrow">SECURE BALLOT</p>
          <h1>Election administration</h1>
        </div>
        <a className="voter-link" href="/">Voter page →</a>
      </header>

      <section className="key-card">
        <label>
          Admin API key
          <input
            type="password"
            value={adminKey}
            onChange={(event) => setAdminKey(event.target.value)}
            placeholder="Paste the ADMIN_API_KEY"
            autoComplete="off"
          />
        </label>
        <p className="key-note">
          Held in memory only for this browser tab. It is never saved, never built into the
          page, and never shown on the voter page. Reloading clears it.
        </p>
      </section>

      <div className="admin-grid">
        <section className="panel">
          <h2>Create an election</h2>
          <form onSubmit={handleCreate}>
            <label>
              Election name
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Class Representative 2026" />
            </label>

            <fieldset>
              <legend>Candidates</legend>
              {candidates.map((candidate, index) => (
                <div className="candidate-row" key={index}>
                  <input
                    value={candidate}
                    onChange={(event) => setCandidate(index, event.target.value)}
                    placeholder={`Candidate ${index + 1}`}
                  />
                  <button
                    type="button"
                    className="remove"
                    onClick={() => removeCandidate(index)}
                    disabled={candidates.length <= 2}
                    aria-label={`Remove candidate ${index + 1}`}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button type="button" className="add" onClick={addCandidate}>+ Add candidate</button>
            </fieldset>

            <label>
              Number of voters
              <input
                type="number"
                min={2}
                value={numVoters}
                onChange={(event) => setNumVoters(event.target.value)}
              />
              <small>One token is generated per voter. Set this a little higher than the real count so a lost token can be reissued.</small>
            </label>

            {error && <p className="error" role="alert">{error}</p>}

            <button type="submit" className="primary" disabled={busy}>
              {busy ? 'Generating keys and tokens…' : 'Create election'}
            </button>
          </form>
        </section>

        <section className="panel">
          <h2>Voter tokens</h2>
          {result ? (
            <>
              <div className="tokens-banner">
                <strong>“{result.election.name}” created (election #{result.election.id}).</strong>
                <span>
                  These {result.tokens.length} tokens are shown <b>once</b>. The server keeps only
                  their hashes and cannot show them again. Save them now and give each voter exactly one.
                </span>
              </div>

              <div className="token-actions">
                <button type="button" onClick={() => downloadCsv(`election-${result.election.id}-tokens.csv`, tokensToCsv(result.tokens))}>
                  Download CSV
                </button>
                <button type="button" onClick={copyTokens}>{copied ? 'Copied ✓' : 'Copy all'}</button>
              </div>

              <ol className="token-list">
                {result.tokens.map((token, index) => (
                  <li key={index}><span className="token-number">{index + 1}</span><code>{token}</code></li>
                ))}
              </ol>
            </>
          ) : (
            <p className="muted">Create an election to generate voter tokens. They appear here once and are never shown again.</p>
          )}
        </section>
      </div>

      <section className="panel">
        <h2>Existing elections</h2>
        {elections.length === 0 ? (
          <p className="muted">No elections yet, or the API is not reachable. Start the backend and create one above.</p>
        ) : (
          <div className="election-table">
            <div className="election-head">
              <span>#</span><span>Name</span><span>Candidates</span><span>Tokens used</span><span>Ballots</span><span>Status</span>
            </div>
            {elections.map((election) => (
              <div className="election-row" key={election.id}>
                <span>{election.id}</span>
                <span>{election.name}</span>
                <span>{election.candidates.length}</span>
                <span>{election.tokensUsed}/{election.tokensIssued}</span>
                <span>{election.ballotCount}</span>
                <span className={election.status === 'tallied' ? 'status closed' : 'status open'}>{election.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
