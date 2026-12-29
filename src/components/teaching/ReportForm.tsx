import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { REPORT_REASONS, type ReportReason } from '../../../convex/teaching/model';
import { useAuthz } from '@/auth/useAuthz';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { REASON_LABELS, useText } from './labels';
import { Field, NativeSelect } from './ui';
import { useSubmit } from './useAction';

export function ReportForm({ targetType, targetId }: { targetType: 'course' | 'scholar'; targetId: string }) {
  const tr = useText();
  const { pathname } = useLocation();
  const { isAuthenticated } = useAuthz();
  const file = useMutation(api.teaching.reports.file);
  const { busy, submit } = useSubmit();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>('conduct');
  const [details, setDetails] = useState('');

  const label = tr({ en: 'Report a problem', fr: 'Signaler un problème' });
  if (!isAuthenticated) {
    return (
      <Link to="/login" state={{ from: pathname }} className="inline-block text-sm text-muted-foreground underline">
        {label}
      </Link>
    );
  }
  if (!open) {
    return (
      <button type="button" className="text-sm text-muted-foreground underline" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <form
      className="space-y-3 rounded-xl border border-border p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const sent = await submit(() => file({ targetType, targetId, reason, details }), {
          en: 'Thank you. The team will look at it.',
          fr: 'Merci. L’équipe va l’examiner.',
        });
        if (sent) {
          setOpen(false);
          setDetails('');
        }
      }}
    >
      <Field label={tr({ en: 'What is this about?', fr: 'De quoi s’agit-il ?' })}>
        <NativeSelect value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
          {REPORT_REASONS.map((r) => (
            <option key={r} value={r}>{tr(REASON_LABELS[r])}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field
        label={tr({ en: 'What happened?', fr: 'Que s’est-il passé ?' })}
        hint={tr({ en: 'Only the XamSaDine team reads this.', fr: 'Seule l’équipe XamSaDine le lit.' })}
      >
        <Textarea required minLength={5} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{tr({ en: 'Send', fr: 'Envoyer' })}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{tr({ en: 'Close', fr: 'Fermer' })}</Button>
      </div>
    </form>
  );
}
