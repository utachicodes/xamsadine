// Plain, light building blocks: no images or animation, for phones on slow data.
import type { ReactNode, SelectHTMLAttributes } from 'react';
import { Badge } from '@/components/ui/badge';
import AppShell from '@/components/layout/AppShell';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuthz } from '@/auth/useAuthz';
import { STATUS_LABELS, useText } from './labels';

/** Signed-in users keep their app navigation; visitors get the public header. */
export function TeachingLayout({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuthz();
  return isAuthenticated ? (
    <DashboardLayout>{children}</DashboardLayout>
  ) : (
    <AppShell>
      <div className="pt-16">{children}</div>
    </AppShell>
  );
}

// ph-no-capture: these pages show meeting links, children's names, phone numbers
// and receipt numbers, none of which belong in analytics or session replay.
export function Page({ children }: { children: ReactNode }) {
  return <div className="ph-no-capture mx-auto w-full max-w-3xl px-4 py-6 pb-24 md:py-10 space-y-6">{children}</div>;
}

export function Section({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 md:p-5 space-y-3">
      {title && <h2 className="text-lg font-semibold text-foreground">{title}</h2>}
      {children}
    </section>
  );
}

export function Loading() {
  const tr = useText();
  return (
    <p role="status" className="py-10 text-center text-sm text-muted-foreground">
      {tr({ en: 'Loading…', fr: 'Chargement…' })}
    </p>
  );
}

export function Status({ value }: { value: string }) {
  const tr = useText();
  const bad = ['suspended', 'rejected', 'refunded', 'payment_rejected'].includes(value);
  return <Badge variant={bad ? 'destructive' : 'secondary'}>{STATUS_LABELS[value] ? tr(STATUS_LABELS[value]) : value}</Badge>;
}

/** A wrapping <label> ties the caption to the control without needing ids. */
export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm font-medium text-foreground">
      <span>{label}</span>
      {children}
      {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function NativeSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal"
    />
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-3 py-1 [@media(pointer:coarse)]:min-h-11 text-sm text-foreground">
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}
