import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { visibleNav, type Role } from '../lib/nav';
export function AppShell({ name, role, onSignOut }: { name: string; role: Role; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="md:flex md:min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
      <button className="btn-quiet m-3 md:hidden" aria-expanded={open} onClick={() => setOpen(!open)}><Menu aria-hidden className="inline" /> Menu</button>
      <nav aria-label="Main" className={`${open ? 'block' : 'hidden'} bg-ink p-4 text-white md:block md:w-60 md:shrink-0`}>
        <p className="mb-6 font-semibold">Hostel Finance</p>
        {visibleNav(role).map(i => <NavLink key={i.to} to={i.to} end onClick={() => setOpen(false)}
          className={({ isActive }) => `block rounded-md px-3 py-2 ${isActive ? 'bg-brand' : ''}`}>{i.label}</NavLink>)}
        <p className="mt-6 px-3">{name}</p><button className="px-3 py-2 underline" onClick={onSignOut}>Sign out</button>
      </nav>
      <main id="main" className="min-w-0 flex-1 p-4 md:p-8"><Outlet /></main>
    </div>);
}
