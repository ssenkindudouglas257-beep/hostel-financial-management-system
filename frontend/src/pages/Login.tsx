import { useState } from 'react';
export type Session = { id: string; name: string; role: 'owner' | 'accountant' };
export function Login({ onSignIn }: { onSignIn: (s: Session) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) });
      if (res.ok) onSignIn(await res.json());
      else setError(res.status === 401 ? 'Incorrect email or password.' : res.status === 429 ? 'Too many attempts. Wait 15 minutes.' : 'Sign in failed. Try again.');
    } catch { setError('Cannot reach the server. Check your connection.'); }
    finally { setBusy(false); }
  }
  return (
    <main className="mx-auto max-w-sm p-4 pt-20">
      <form className="panel space-y-4" onSubmit={submit}>
        <h1 className="text-2xl font-semibold">Sign in to Hostel Finance</h1>
        <label className="block">Email<input className="field" name="email" type="email" autoComplete="username" required /></label>
        <label className="block">Password<input className="field" name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p role="alert" className="text-unpaid">{error}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>);
}
