import type { ReactNode } from 'react';
import { BRAND } from '../../shared/config';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="center-page">
      <aside className="art">
        <div className="brand">{BRAND.name}</div>
        <blockquote>Your clinical work, presented like a published book. Add cases, paste photographs, publish one live link.</blockquote>
        <p className="faint small">For dental professionals. Private clinical content is encrypted on your device before upload.</p>
      </aside>
      <main className="panel"><div className="stack">{children}</div></main>
    </div>
  );
}

export function ErrorNote({ text }: { text: string | null }) {
  return text ? <p className="notice error" role="alert">{text}</p> : null;
}
