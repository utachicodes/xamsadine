import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import { MAX_FEE_BPS, OPERATORS, type Operator, type ReportReason } from '../../../convex/teaching/model';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { OPERATOR_LABELS, REASON_LABELS, useFormat, useText, type Text } from '@/components/teaching/labels';
import { Field, Loading, NativeSelect, Page, Section, Status } from '@/components/teaching/ui';
import { useSubmit } from '@/components/teaching/useAction';

type Overview = FunctionReturnType<typeof api.teaching.admin.overview>;

const TABS = {
  payments: { en: 'Payments', fr: 'Paiements' },
  scholars: { en: 'Scholars', fr: 'Enseignants' },
  courses: { en: 'Courses', fr: 'Cours' },
  reports: { en: 'Reports', fr: 'Signalements' },
  settings: { en: 'Settings', fr: 'Réglages' },
  audit: { en: 'History', fr: 'Historique' },
} satisfies Record<string, Text>;

export default function ManageTeaching() {
  const tr = useText();
  const data = useQuery(api.teaching.admin.overview, {});
  const [tab, setTab] = useState<keyof typeof TABS>('scholars');

  if (!data) return <Page><Loading /></Page>;
  const waiting = {
    payments: data.payments.filter((p) => p.status === 'submitted' || p.refundDue).length,
    scholars: data.scholars.filter((s) => s.status === 'pending').length,
    reports: data.reports.length,
  } as Partial<Record<keyof typeof TABS, number>>;

  return (
    <Page>
      <h1 className="text-2xl font-bold">{tr({ en: 'Teaching portal', fr: 'Portail d’enseignement' })}</h1>
      {!data.callsConfigured && (
        <p role="alert" className="rounded-lg border border-destructive p-3 text-sm">
          {tr({
            en: 'Calls are not set up: nobody can join a session. Set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET on the server (see DEPLOYMENT.md).',
            fr: 'Les appels ne sont pas configurés : personne ne peut rejoindre une séance. Définissez LIVEKIT_URL, LIVEKIT_API_KEY et LIVEKIT_API_SECRET sur le serveur (voir DEPLOYMENT.md).',
          })}
        </p>
      )}
      <div className="flex gap-2 overflow-x-auto" role="tablist">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((key) => (
          <Button key={key} role="tab" aria-selected={tab === key} size="sm" variant={tab === key ? 'default' : 'outline'} onClick={() => setTab(key)}>
            {tr(TABS[key])}
            {waiting[key] ? ` (${waiting[key]})` : ''}
          </Button>
        ))}
      </div>
      {tab === 'payments' && <Payments payments={data.payments} />}
      {tab === 'scholars' && <Scholars scholars={data.scholars} />}
      {tab === 'courses' && <Courses courses={data.courses} />}
      {tab === 'reports' && <Reports reports={data.reports} />}
      {tab === 'settings' && <Settings settings={data.settings} />}
      {tab === 'audit' && <History audit={data.audit} />}
    </Page>
  );
}

function Empty() {
  const tr = useText();
  return <p className="py-6 text-center text-muted-foreground">{tr({ en: 'Nothing here.', fr: 'Rien pour le moment.' })}</p>;
}

/** An action that must be justified: the note is stored in the audit history. */
function NoteAction({
  label,
  placeholder,
  destructive,
  run,
}: {
  label: string;
  placeholder: string;
  destructive?: boolean;
  run: (note: string) => Promise<unknown>;
}) {
  const [note, setNote] = useState('');
  const { busy, submit } = useSubmit();
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await submit(() => run(note), { en: 'Done.', fr: 'Fait.' })) setNote('');
      }}
    >
      <Input required minLength={3} maxLength={500} aria-label={placeholder} placeholder={placeholder} value={note} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" size="sm" variant={destructive ? 'destructive' : 'default'} disabled={busy}>{label}</Button>
    </form>
  );
}

function Payments({ payments }: { payments: Overview['payments'] }) {
  const tr = useText();
  if (payments.length === 0) return <Empty />;
  const urgent = (p: Overview['payments'][number]) => p.status === 'submitted' || p.refundDue;
  const ordered = [...payments].sort((a, b) => Number(urgent(b)) - Number(urgent(a)));
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {tr({
          en: 'Confirm only after you see the money in the mobile money account. A message or screenshot from the payer is not proof.',
          fr: 'Ne confirmez qu’après avoir vu l’argent sur le compte mobile money. Un message ou une capture d’écran du payeur n’est pas une preuve.',
        })}
      </p>
      {ordered.map((p) => <Payment key={p._id} payment={p} />)}
    </>
  );
}

function Payment({ payment: p }: { payment: Overview['payments'][number] }) {
  const tr = useText();
  const format = useFormat();
  const confirm = useMutation(api.teaching.admin.confirmPayment);
  const reject = useMutation(api.teaching.admin.rejectPayment);
  const refund = useMutation(api.teaching.admin.refundPayment);
  const { busy, submit } = useSubmit();
  const [received, setReceived] = useState('');
  const [refundReference, setRefundReference] = useState('');

  return (
    <Section title={`${format.money(p.amountXof)} · ${p.courseTitle}`}>
      <Status value={p.status} />
      <p className="text-sm">
        {p.operator && tr(OPERATOR_LABELS[p.operator])} <span className="select-all font-mono">{p.reference}</span>
        {p.payerPhone && ` · ${p.payerPhone}`}
      </p>
      <p className="text-sm text-muted-foreground">
        {p.payer.name} · {p.payer.email}
        {p.submittedAt && ` · ${format.date(p.submittedAt)}`}
      </p>
      {p.sessionAt && <p className="text-sm">{tr({ en: 'Consultation on', fr: 'Consultation le' })} {format.date(p.sessionAt)}</p>}
      {p.refundDue && <p role="alert" className="text-sm text-destructive">{tr({ en: 'The teacher withdrew this time: refund this payment.', fr: 'L’enseignant a retiré ce créneau : remboursez ce paiement.' })}</p>}
      {p.duplicateReference && <p role="alert" className="text-sm text-destructive">{tr({ en: 'This receipt number was already used.', fr: 'Ce numéro de transaction a déjà servi.' })}</p>}
      {p.status === 'submitted' && !p.refundDue && !p.courseAvailable && <p role="alert" className="text-sm text-destructive">{tr({ en: 'The course is closed: refund this payment.', fr: 'Le cours est fermé : remboursez ce paiement.' })}</p>}
      {p.status === 'submitted' && p.courseFull && <p role="alert" className="text-sm text-destructive">{tr({ en: 'The course is full: refund this payment.', fr: 'Le cours est complet : remboursez ce paiement.' })}</p>}

      {p.status === 'submitted' && (
        <>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(() => confirm({ paymentId: p._id, receivedAmountXof: Number(received) }), { en: 'Confirmed.', fr: 'Confirmé.' });
            }}
          >
            <Input required type="number" inputMode="numeric" aria-label={tr({ en: 'Amount received (FCFA)', fr: 'Montant reçu (FCFA)' })} placeholder={tr({ en: 'Amount received (FCFA)', fr: 'Montant reçu (FCFA)' })} value={received} onChange={(e) => setReceived(e.target.value)} />
            <Button type="submit" size="sm" disabled={busy}>{tr({ en: 'Money received', fr: 'Argent reçu' })}</Button>
          </form>
          <NoteAction
            destructive
            label={tr({ en: 'Reject', fr: 'Rejeter' })}
            placeholder={tr({ en: 'Reason shown to the payer', fr: 'Motif affiché au payeur' })}
            run={(note) => reject({ paymentId: p._id, note })}
          />
        </>
      )}

      <details>
        <summary className="cursor-pointer text-sm underline">{tr({ en: 'Refund', fr: 'Rembourser' })}</summary>
        <div className="space-y-2 pt-2">
          <p className="text-xs text-muted-foreground">{tr({ en: 'Send the money back first, then record it here.', fr: 'Renvoyez d’abord l’argent, puis enregistrez-le ici.' })}</p>
          <Input aria-label={tr({ en: 'Refund transaction number', fr: 'Numéro de transaction du remboursement' })} placeholder={tr({ en: 'Refund transaction number', fr: 'Numéro de transaction du remboursement' })} value={refundReference} onChange={(e) => setRefundReference(e.target.value)} />
          <NoteAction
            destructive
            label={tr({ en: 'Record refund', fr: 'Enregistrer le remboursement' })}
            placeholder={tr({ en: 'Reason shown to the payer', fr: 'Motif affiché au payeur' })}
            run={(note) => refund({ paymentId: p._id, refundReference, note })}
          />
        </div>
      </details>
    </Section>
  );
}

function Scholars({ scholars }: { scholars: Overview['scholars'] }) {
  if (scholars.length === 0) return <Empty />;
  const ordered = [...scholars].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
  return <>{ordered.map((s) => <ScholarRow key={s._id} scholar={s} />)}</>;
}

function ScholarRow({ scholar: s }: { scholar: Overview['scholars'][number] }) {
  const tr = useText();
  const format = useFormat();
  const review = useMutation(api.teaching.admin.reviewScholar);
  const suspend = useMutation(api.teaching.admin.setScholarSuspended);
  const payout = useMutation(api.teaching.admin.recordPayout);
  const { busy, submit } = useSubmit();
  const [amount, setAmount] = useState('');
  const [operator, setOperator] = useState<Operator>('wave');
  const [reference, setReference] = useState('');
  const decide = (decision: 'approved' | 'rejected') => (note: string) =>
    review({ scholarId: s._id, decision, note, seenUpdatedAt: s.updatedAt });

  return (
    <Section title={s.displayName}>
      <Status value={s.status} />
      <p className="text-sm text-muted-foreground">{s.account.name} · {s.account.email} · {s.phone} · {s.city}</p>
      <details open={s.status === 'pending'}>
        <summary className="cursor-pointer text-sm underline">{tr({ en: 'Application', fr: 'Candidature' })}</summary>
        <div className="space-y-2 pt-2 text-sm whitespace-pre-line">
          <p><strong>{tr({ en: 'Studies', fr: 'Parcours' })} :</strong> {s.qualifications}</p>
          <p><strong>{tr({ en: 'About', fr: 'Présentation' })} :</strong> {s.bio}</p>
          <p><strong>{tr({ en: 'References', fr: 'Garants' })} :</strong> {s.references}</p>
          {s.reviewNote && <p><strong>{tr({ en: 'Last note', fr: 'Dernière note' })} :</strong> {s.reviewNote}</p>}
        </div>
      </details>

      {s.status === 'pending' && (
        <>
          <NoteAction label={tr({ en: 'Approve', fr: 'Approuver' })} placeholder={tr({ en: 'Who vouched, how it was checked', fr: 'Qui s’est porté garant, comment c’est vérifié' })} run={decide('approved')} />
          <NoteAction destructive label={tr({ en: 'Reject', fr: 'Refuser' })} placeholder={tr({ en: 'Reason shown to the applicant', fr: 'Motif affiché au candidat' })} run={decide('rejected')} />
        </>
      )}
      {(s.status === 'approved' || s.status === 'suspended') && (
        <NoteAction
          destructive={s.status === 'approved'}
          label={s.status === 'approved' ? tr({ en: 'Suspend', fr: 'Suspendre' }) : tr({ en: 'Reinstate', fr: 'Rétablir' })}
          placeholder={tr({ en: 'Reason', fr: 'Motif' })}
          run={(note) => suspend({ scholarId: s._id, suspended: s.status === 'approved', note })}
        />
      )}

      <p className="text-sm">{tr({ en: 'Owed to this scholar', fr: 'Dû à cet enseignant' })} : <strong>{format.money(s.balanceXof)}</strong></p>
      {s.status === 'approved' && s.balanceXof > 0 && (
        <details>
          <summary className="cursor-pointer text-sm underline">{tr({ en: 'Record a payout', fr: 'Enregistrer un versement' })}</summary>
          <form
            className="space-y-2 pt-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const done = await submit(() => payout({ scholarId: s._id, amountXof: Number(amount), operator, reference }), { en: 'Recorded.', fr: 'Enregistré.' });
              if (done) {
                setAmount('');
                setReference('');
              }
            }}
          >
            <p className="text-xs text-muted-foreground">{tr({ en: 'Send the money first, then record it here.', fr: 'Envoyez d’abord l’argent, puis enregistrez-le ici.' })}</p>
            <Input required type="number" min={1} max={s.balanceXof} aria-label={tr({ en: 'Amount (FCFA)', fr: 'Montant (FCFA)' })} placeholder={tr({ en: 'Amount (FCFA)', fr: 'Montant (FCFA)' })} value={amount} onChange={(e) => setAmount(e.target.value)} />
            <NativeSelect aria-label="Service" value={operator} onChange={(e) => setOperator(e.target.value as Operator)}>
              {OPERATORS.map((o) => <option key={o} value={o}>{tr(OPERATOR_LABELS[o])}</option>)}
            </NativeSelect>
            <Input required aria-label={tr({ en: 'Transaction number', fr: 'Numéro de transaction' })} placeholder={tr({ en: 'Transaction number', fr: 'Numéro de transaction' })} value={reference} onChange={(e) => setReference(e.target.value)} />
            <Button type="submit" size="sm" disabled={busy}>{tr({ en: 'Record', fr: 'Enregistrer' })}</Button>
          </form>
        </details>
      )}
    </Section>
  );
}

function Courses({ courses }: { courses: Overview['courses'] }) {
  const tr = useText();
  const format = useFormat();
  const suspend = useMutation(api.teaching.admin.setCourseSuspended);
  if (courses.length === 0) return <Empty />;
  return (
    <>
      {courses.map((c) => (
        <Section key={c._id} title={c.title}>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Status value={c.status} /> {c.scholarName} · {format.money(c.priceXof)}
          </p>
          <NoteAction
            destructive={c.status !== 'suspended'}
            label={c.status === 'suspended' ? tr({ en: 'Reinstate', fr: 'Rétablir' }) : tr({ en: 'Suspend', fr: 'Suspendre' })}
            placeholder={tr({ en: 'Reason', fr: 'Motif' })}
            run={(note) => suspend({ courseId: c._id, suspended: c.status !== 'suspended', note })}
          />
        </Section>
      ))}
    </>
  );
}

function Reports({ reports }: { reports: Overview['reports'] }) {
  const tr = useText();
  const format = useFormat();
  const close = useMutation(api.teaching.admin.closeReport);
  if (reports.length === 0) return <Empty />;
  return (
    <>
      {reports.map((r) => (
        <Section key={r._id} title={`${tr(REASON_LABELS[r.reason as ReportReason])} · ${r.targetName}`}>
          <p className="text-sm text-muted-foreground">{r.reporter.name} · {r.reporter.email} · {format.date(r.createdAt)}</p>
          <p className="whitespace-pre-line text-sm">{r.details}</p>
          <NoteAction label={tr({ en: 'Resolved', fr: 'Traité' })} placeholder={tr({ en: 'What was done', fr: 'Ce qui a été fait' })} run={(resolution) => close({ reportId: r._id, status: 'resolved', resolution })} />
          <NoteAction destructive label={tr({ en: 'Dismiss', fr: 'Classer sans suite' })} placeholder={tr({ en: 'Why', fr: 'Pourquoi' })} run={(resolution) => close({ reportId: r._id, status: 'dismissed', resolution })} />
        </Section>
      ))}
    </>
  );
}

function Settings({ settings }: { settings: Overview['settings'] }) {
  const tr = useText();
  const save = useMutation(api.teaching.admin.saveSettings);
  const { busy, submit } = useSubmit();
  const [percent, setPercent] = useState(String(settings.platformFeeBps / 100));
  const [accounts, setAccounts] = useState(
    OPERATORS.map((operator) => {
      const saved = settings.collectionAccounts.find((a) => a.operator === operator);
      return { operator, number: saved?.number ?? '', accountName: saved?.accountName ?? '' };
    }),
  );
  const edit = (index: number, patch: Partial<(typeof accounts)[number]>) =>
    setAccounts((list) => list.map((a, i) => (i === index ? { ...a, ...patch } : a)));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(
          () =>
            save({
              platformFeeBps: Math.round(Number(percent) * 100),
              collectionAccounts: accounts.filter((a) => a.number.trim() || a.accountName.trim()),
            }),
          { en: 'Saved.', fr: 'Enregistré.' },
        );
      }}
    >
      <Field label={tr({ en: 'Platform fee (%)', fr: 'Frais de plateforme (%)' })} hint={tr({ en: 'Applies to new enrolments only. Teachers see it.', fr: 'S’applique aux nouvelles inscriptions. Les enseignants le voient.' })}>
        <Input required type="number" min={0} max={MAX_FEE_BPS / 100} step="0.01" value={percent} onChange={(e) => setPercent(e.target.value)} />
      </Field>
      <p className="text-sm text-muted-foreground">
        {tr({
          en: 'Where learners send money. Leave a line empty to turn that service off. With every line empty, paid enrolment is closed.',
          fr: 'Comptes où les apprenants envoient l’argent. Laissez une ligne vide pour désactiver un service. Si tout est vide, les inscriptions payantes sont fermées.',
        })}
      </p>
      {accounts.map((a, i) => (
        <Section key={a.operator} title={tr(OPERATOR_LABELS[a.operator])}>
          <Field label={tr({ en: 'Number', fr: 'Numéro' })}>
            <Input type="tel" value={a.number} onChange={(e) => edit(i, { number: e.target.value })} />
          </Field>
          <Field label={tr({ en: 'Name on the account', fr: 'Nom du compte' })}>
            <Input maxLength={80} value={a.accountName} onChange={(e) => edit(i, { accountName: e.target.value })} />
          </Field>
        </Section>
      ))}
      <Button type="submit" className="w-full" disabled={busy}>{tr({ en: 'Save settings', fr: 'Enregistrer les réglages' })}</Button>
    </form>
  );
}

function History({ audit }: { audit: Overview['audit'] }) {
  const format = useFormat();
  if (audit.length === 0) return <Empty />;
  return (
    <ul className="divide-y divide-border">
      {audit.map((a) => (
        <li key={a._id} className="py-2 text-sm">
          <p className="font-mono">{a.action}</p>
          <p className="break-words text-muted-foreground">{format.date(a.at)} · {a.detail}</p>
        </li>
      ))}
    </ul>
  );
}
