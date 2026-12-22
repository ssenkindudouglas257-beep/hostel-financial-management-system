import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { PageHeader } from './components/ui';
import { Login, type Session } from './pages/Login';
import './index.css';
function App() {
  const [session, setSession] = useState<Session | null>();
  const [error, setError] = useState('');
  useEffect(() => { fetch('/api/auth/me').then(async r => setSession(r.ok ? await r.json() : null)).catch(() => setSession(null)); }, []);
  if (session === undefined) return <p className="p-8" role="status">Loading…</p>;
  if (!session) return <Login onSignIn={setSession} />;
  async function signOut() {
    const r = await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    if (r?.ok || r?.status === 401) setSession(null); else setError('Sign out failed. Try again.');
  }
  return (
    <BrowserRouter><Routes><Route element={<AppShell name={session.name} role={session.role} onSignOut={signOut} />}>
      <Route path="*" element={<><PageHeader title={`Welcome, ${session.name}`} /><p>You are signed in as {session.role}.</p>{error && <p role="alert">{error}</p>}</>} />
    </Route></Routes></BrowserRouter>);
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
