import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import {
  MAX_CAPACITY,
  MAX_PRICE_XOF,
  MAX_SLOTS_AT_ONCE,
  splitFee,
  SUBJECTS,
  TEACHING_LANGUAGES,
  type Subject,
  type TeachingLanguage,
} from '../../../convex/teaching/model';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { LANGUAGE_LABELS, OPERATOR_LABELS, SUBJECT_LABELS, useFormat, useText } from '@/components/teaching/labels';
import { JoinLink } from '@/components/teaching/JoinLink';
import { Check, Field, Loading, NativeSelect, Section, Status } from '@/components/teaching/ui';
import { useNow } from '@/components/teaching/useNow';
import { useSubmit } from '@/components/teaching/useAction';

type Dashboard = NonNullable<FunctionReturnType<typeof api.teaching.scholars.dashboard>>;
type Course = Dashboard['courses'][number];

export function TeacherDashboard() {
  const tr = useText();
  const format = useFormat();
  const data = useQuery(api.teaching.scholars.dashboard, {});
  const [creating, setCreating] = useState(false);

  if (data === undefined) return <Loading />;
  if (data === null) return null;
  const { totals } = data;
  const canEdit = data.scholar.status === 'approved';
  const courses = data.courses.filter((c) => c.kind === 'course');
  const consultations = data.courses.filter((c) => c.kind === 'consultation');
  const figures = [
    [tr({ en: 'Paid by learners', fr: 'Payé par les apprenants' }), totals.grossXof],
    [tr({ en: 'Platform fee', fr: 'Frais de plateforme' }), totals.platformFeeXof],
    [tr({ en: 'Your earnings', fr: 'Vos revenus' }), totals.netXof],
    [tr({ en: 'Already sent to you', fr: 'Déjà versé' }), totals.paidOutXof],
    [tr({ en: 'Still owed to you', fr: 'Reste à vous verser' }), totals.balanceXof],
  ] as const;

  return (
    <>
      <Section title={tr({ en: 'Earnings', fr: 'Revenus' })}>
        <p className="text-sm text-muted-foreground">
          {tr({ en: 'Current platform fee on new enrolments', fr: 'Frais de plateforme actuels sur les nouvelles inscriptions' })} :{' '}
          <strong>{format.percent(data.platformFeeBps)}</strong>
        </p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {figures.map(([label, amount]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-semibold">{format.money(amount)}</dd>
            </div>
          ))}
        </dl>
        {data.ledger.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm underline">{tr({ en: 'Each payment', fr: 'Détail de chaque paiement' })}</summary>
            <ul className="divide-y divide-border">
              {data.ledger.map((l) => (
                <li key={l.enrolmentId} className="py-2 text-sm">
                  <p>{l.courseTitle} {l.status === 'refunded' && <Status value="refunded" />}</p>
                  <p className="text-muted-foreground">
                    {format.date(l.at)} · {format.money(l.priceXof)} − {format.money(l.platformFeeXof)} ({format.percent(l.feeBps)}) ={' '}
                    {format.money(l.scholarNetXof)}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
        {data.payouts.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm underline">{tr({ en: 'Money sent to you', fr: 'Versements reçus' })}</summary>
            <ul className="divide-y divide-border">
              {data.payouts.map((p) => (
                <li key={p._id} className="py-2 text-sm">
                  {format.date(p.createdAt)} · {format.money(p.amountXof)} · {tr(OPERATOR_LABELS[p.operator])} {p.reference}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      <Consultations slots={consultations} canEdit={canEdit} feeBps={data.platformFeeBps} />

      <h2 className="text-lg font-semibold">{tr({ en: 'My courses', fr: 'Mes cours' })}</h2>
      {courses.map((course) => (
        <CourseCard key={course._id} course={course} canEdit={canEdit} feeBps={data.platformFeeBps} />
      ))}
      {canEdit &&
        (creating ? (
          <Section title={tr({ en: 'New course', fr: 'Nouveau cours' })}>
            <CourseForm feeBps={data.platformFeeBps} onDone={() => setCreating(false)} />
          </Section>
        ) : (
          <Button className="w-full" onClick={() => setCreating(true)}>{tr({ en: 'Create a course', fr: 'Créer un cours' })}</Button>
        ))}
    </>
  );
}

function Consultations({ slots, canEdit, feeBps }: { slots: Course[]; canEdit: boolean; feeBps: number }) {
  const tr = useText();
  const format = useFormat();
  const now = useNow(60_000);
  const cancel = useMutation(api.teaching.consultations.cancel);
  const { busy, submit } = useSubmit();
  const [adding, setAdding] = useState(false);
  const upcoming = slots
    .flatMap((slot) => slot.sessions.map((session) => ({ slot, session })))
    .filter(({ session }) => !session.cancelled && session.closesAt > now)
    .sort((a, b) => a.session.startsAt - b.session.startsAt);

  return (
    <Section title={tr({ en: 'Private consultations', fr: 'Consultations privées' })}>
      {upcoming.length === 0 && <p className="text-sm text-muted-foreground">{tr({ en: 'No upcoming time slot.', fr: 'Aucun créneau à venir.' })}</p>}
      <ul className="divide-y divide-border">
        {upcoming.map(({ slot, session }) => {
          const guest = slot.learners[0];
          return (
            <li key={session._id} className="space-y-1 py-2 text-sm">
              <p className="font-medium">
                {format.date(session.startsAt)} · {session.durationMinutes} min ·{' '}
                {slot.priceXof === 0 ? tr({ en: 'Free', fr: 'Gratuit' }) : format.money(slot.priceXof)}
              </p>
              <p className="text-muted-foreground">
                {guest
                  ? `${tr({ en: 'Booked by', fr: 'Réservé par' })} ${guest.firstName}`
                  : slot.awaitingPayment > 0
                    ? tr({ en: 'Awaiting payment', fr: 'En attente de paiement' })
                    : tr({ en: 'Not booked yet', fr: 'Pas encore réservé' })}
              </p>
              {guest?.bookingNote && <p className="whitespace-pre-line rounded-lg bg-muted p-2">{guest.bookingNote}</p>}
              {canEdit && (
                <div className="flex flex-wrap items-center gap-3">
                  {guest && <JoinLink session={session} host />}
                  <button
                    type="button"
                    className="text-destructive underline"
                    disabled={busy}
                    onClick={() => {
                      const question = tr({ en: 'Withdraw this time? Anyone who booked it will be told.', fr: 'Retirer ce créneau ? La personne qui l’a réservé sera prévenue.' });
                      if (window.confirm(question)) void submit(() => cancel({ sessionId: session._id }), { en: 'Withdrawn.', fr: 'Retiré.' });
                    }}
                  >
                    {tr({ en: 'Withdraw', fr: 'Retirer' })}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {canEdit &&
        (adding ? (
          <SlotForm feeBps={feeBps} onDone={() => setAdding(false)} />
        ) : (
          <Button variant="outline" onClick={() => setAdding(true)}>{tr({ en: 'Open time slots', fr: 'Ouvrir des créneaux' })}</Button>
        ))}
    </Section>
  );
}

function SlotForm({ feeBps, onDone }: { feeBps: number; onDone: () => void }) {
  const tr = useText();
  const format = useFormat();
  const open = useMutation(api.teaching.consultations.open);
  const { busy, submit } = useSubmit();
  const [when, setWhen] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [count, setCount] = useState('1');
  const [price, setPrice] = useState('0');
  const [language, setLanguage] = useState<TeachingLanguage>('wolof');
  const split = splitFee(Number(price) || 0, feeBps);

  return (
    <form
      className="space-y-3 rounded-lg border border-border p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const saved = await submit(
          () =>
            open({
              startsAt: new Date(when).getTime(),
              durationMinutes: Number(minutes),
              count: Number(count),
              priceXof: Number(price),
              language,
            }),
          { en: 'Open for booking.', fr: 'Ouvert à la réservation.' },
        );
        if (saved) onDone();
      }}
    >
      <Field label={tr({ en: 'First slot starts', fr: 'Début du premier créneau' })} hint={Intl.DateTimeFormat().resolvedOptions().timeZone}>
        <Input required type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
      </Field>
      <Field label={tr({ en: 'Length of each slot (minutes)', fr: 'Durée de chaque créneau (minutes)' })}>
        <Input required type="number" min={15} max={120} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </Field>
      <Field label={tr({ en: 'How many slots in a row', fr: 'Nombre de créneaux à la suite' })}>
        <Input required type="number" min={1} max={MAX_SLOTS_AT_ONCE} value={count} onChange={(e) => setCount(e.target.value)} />
      </Field>
      <Field label={tr({ en: 'Language', fr: 'Langue' })}>
        <NativeSelect value={language} onChange={(e) => setLanguage(e.target.value as TeachingLanguage)}>
          {TEACHING_LANGUAGES.map((l) => <option key={l} value={l}>{tr(LANGUAGE_LABELS[l])}</option>)}
        </NativeSelect>
      </Field>
      <Field
        label={tr({ en: 'Price per slot (FCFA, 0 = free)', fr: 'Prix par créneau (FCFA, 0 = gratuit)' })}
        hint={
          Number(price) > 0
            ? `${tr({ en: 'You receive', fr: 'Vous recevez' })} ${format.money(split.scholarNetXof)}. ${tr({ en: 'Paid slots close 12 hours ahead, so that the payment can be checked.', fr: 'Les créneaux payants ferment 12 heures avant, le temps de vérifier le paiement.' })}`
            : undefined
        }
      >
        <Input required type="number" inputMode="numeric" min={0} max={MAX_PRICE_XOF} step={1} value={price} onChange={(e) => setPrice(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{tr({ en: 'Open', fr: 'Ouvrir' })}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>{tr({ en: 'Close', fr: 'Fermer' })}</Button>
      </div>
    </form>
  );
}

function CourseCard({ course, canEdit, feeBps }: { course: Course; canEdit: boolean; feeBps: number }) {
  const tr = useText();
  const format = useFormat();
  const publish = useMutation(api.teaching.courses.publish);
  const archive = useMutation(api.teaching.courses.archive);
  const cancelSession = useMutation(api.teaching.courses.cancelSession);
  const { busy, submit } = useSubmit();
  const [editing, setEditing] = useState(false);
  const [sessionId, setSessionId] = useState<Course['sessions'][number]['_id'] | 'new' | null>(null);
  const editable = canEdit && course.status !== 'suspended';

  return (
    <Section title={course.title}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Status value={course.status} />
        <span>{course.priceXof === 0 ? tr({ en: 'Free', fr: 'Gratuit' }) : format.money(course.priceXof)}</span>
        <Link to={`/live-courses/${course._id}`} className="underline">{tr({ en: 'View page', fr: 'Voir la page' })}</Link>
      </div>
      <p className="text-sm text-muted-foreground">
        {course.learners.length}/{course.capacity} {tr({ en: 'confirmed', fr: 'confirmés' })}
        {course.awaitingPayment > 0 && ` · ${course.awaitingPayment} ${tr({ en: 'awaiting payment', fr: 'en attente de paiement' })}`}
      </p>
      {course.learners.length > 0 && (
        <p className="text-sm">
          {course.learners
            .map((l) => (l.childAge === null ? l.firstName : `${l.firstName} (${tr({ en: 'child', fr: 'enfant' })}, ~${l.childAge})`))
            .join(', ')}
        </p>
      )}

      <ul className="divide-y divide-border">
        {course.sessions.map((s) => (
          <li key={s._id} className="py-2 text-sm">
            <p className={s.cancelled ? 'line-through text-muted-foreground' : ''}>
              {s.title} · {format.date(s.startsAt)} · {s.durationMinutes} min
            </p>
            {!s.cancelled && (
              <div className="flex flex-wrap items-center gap-3">
                {canEdit && course.status !== 'draft' && <JoinLink session={s} host />}
                {editable && (
                  <>
                    <button type="button" className="underline" onClick={() => setSessionId(s._id)}>{tr({ en: 'Change', fr: 'Modifier' })}</button>
                    <button type="button" className="text-destructive underline" disabled={busy} onClick={() => void submit(() => cancelSession({ sessionId: s._id }))}>
                      {tr({ en: 'Cancel session', fr: 'Annuler la séance' })}
                    </button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {editable && (
        <>
          {sessionId ? (
            <SessionForm
              key={sessionId}
              courseId={course._id}
              session={course.sessions.find((s) => s._id === sessionId)}
              onDone={() => setSessionId(null)}
            />
          ) : (
            <Button variant="outline" onClick={() => setSessionId('new')}>{tr({ en: 'Add a live session', fr: 'Ajouter une séance' })}</Button>
          )}
          <div className="flex flex-wrap gap-2">
            {course.status !== 'published' ? (
              <Button disabled={busy} onClick={() => void submit(() => publish({ courseId: course._id }), { en: 'Published.', fr: 'Publié.' })}>
                {tr({ en: 'Publish', fr: 'Publier' })}
              </Button>
            ) : (
              <Button variant="outline" disabled={busy} onClick={() => void submit(() => archive({ courseId: course._id }))}>
                {tr({ en: 'Close to new learners', fr: 'Fermer les inscriptions' })}
              </Button>
            )}
            <Button variant="ghost" onClick={() => setEditing((v) => !v)}>{tr({ en: 'Edit course', fr: 'Modifier le cours' })}</Button>
          </div>
          {editing && <CourseForm course={course} feeBps={feeBps} onDone={() => setEditing(false)} />}
        </>
      )}
    </Section>
  );
}

function CourseForm({ course, feeBps, onDone }: { course?: Course; feeBps: number; onDone: () => void }) {
  const tr = useText();
  const format = useFormat();
  const create = useMutation(api.teaching.courses.create);
  const update = useMutation(api.teaching.courses.update);
  const { busy, submit } = useSubmit();
  const [title, setTitle] = useState(course?.title ?? '');
  const [description, setDescription] = useState(course?.description ?? '');
  const [subject, setSubject] = useState((course?.subject ?? 'quran') as Subject);
  const [language, setLanguage] = useState((course?.language ?? 'wolof') as TeachingLanguage);
  const [price, setPrice] = useState(String(course?.priceXof ?? ''));
  const [capacity, setCapacity] = useState(String(course?.capacity ?? 20));
  const [openToChildren, setOpenToChildren] = useState(course?.openToChildren ?? false);
  const split = splitFee(Number(price) || 0, feeBps);

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const values = { title, description, subject, language, priceXof: Number(price), capacity: Number(capacity), openToChildren };
        const saved = await submit(() => (course ? update({ courseId: course._id, ...values }) : create(values)), {
          en: 'Saved.',
          fr: 'Enregistré.',
        });
        if (saved) onDone();
      }}
    >
      <Field label={tr({ en: 'Title', fr: 'Titre' })}>
        <Input required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={tr({ en: 'Description', fr: 'Description' })} hint={tr({ en: 'At least 20 characters.', fr: 'Au moins 20 caractères.' })}>
        <Textarea required minLength={20} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label={tr({ en: 'Subject', fr: 'Matière' })}>
        <NativeSelect value={subject} onChange={(e) => setSubject(e.target.value as Subject)}>
          {SUBJECTS.map((s) => <option key={s} value={s}>{tr(SUBJECT_LABELS[s])}</option>)}
        </NativeSelect>
      </Field>
      <Field label={tr({ en: 'Language', fr: 'Langue' })}>
        <NativeSelect value={language} onChange={(e) => setLanguage(e.target.value as TeachingLanguage)}>
          {TEACHING_LANGUAGES.map((l) => <option key={l} value={l}>{tr(LANGUAGE_LABELS[l])}</option>)}
        </NativeSelect>
      </Field>
      <Field
        label={tr({ en: 'Price per learner for the whole course (FCFA, 0 = free)', fr: 'Prix par apprenant pour tout le cours (FCFA, 0 = gratuit)' })}
        hint={`${tr({ en: 'You receive', fr: 'Vous recevez' })} ${format.money(split.scholarNetXof)} · ${tr({ en: 'platform fee', fr: 'frais de plateforme' })} ${format.money(split.platformFeeXof)} (${format.percent(feeBps)})`}
      >
        <Input required type="number" inputMode="numeric" min={0} max={MAX_PRICE_XOF} step={1} value={price} onChange={(e) => setPrice(e.target.value)} />
      </Field>
      <Field label={tr({ en: 'Places', fr: 'Nombre de places' })}>
        <Input required type="number" inputMode="numeric" min={1} max={MAX_CAPACITY} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
      </Field>
      <Check checked={openToChildren} onChange={setOpenToChildren}>
        {tr({ en: 'Parents may enrol children in this course', fr: 'Les parents peuvent inscrire des enfants à ce cours' })}
      </Check>
      <Button type="submit" className="w-full" disabled={busy}>{tr({ en: 'Save course', fr: 'Enregistrer le cours' })}</Button>
    </form>
  );
}

/** Value for <input type="datetime-local">, in the browser's own time zone. */
function localInputValue(ms: number) {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

function SessionForm({
  courseId,
  session,
  onDone,
}: {
  courseId: Course['_id'];
  session?: Course['sessions'][number];
  onDone: () => void;
}) {
  const tr = useText();
  const add = useMutation(api.teaching.courses.addSession);
  const update = useMutation(api.teaching.courses.updateSession);
  const { busy, submit } = useSubmit();
  const [title, setTitle] = useState(session?.title ?? '');
  const [when, setWhen] = useState(session ? localInputValue(session.startsAt) : '');
  const [minutes, setMinutes] = useState(String(session?.durationMinutes ?? 60));

  return (
    <form
      className="space-y-3 rounded-lg border border-border p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const values = { title, startsAt: new Date(when).getTime(), durationMinutes: Number(minutes) };
        const saved = await submit(
          () => (session ? update({ sessionId: session._id, ...values }) : add({ courseId, ...values })),
          { en: 'Saved.', fr: 'Enregistré.' },
        );
        if (saved) onDone();
      }}
    >
      <Field label={tr({ en: 'Session title', fr: 'Titre de la séance' })}>
        <Input required minLength={2} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={tr({ en: 'Date and time', fr: 'Date et heure' })} hint={Intl.DateTimeFormat().resolvedOptions().timeZone}>
        <Input required type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
      </Field>
      <Field label={tr({ en: 'Length in minutes', fr: 'Durée en minutes' })}>
        <Input required type="number" min={15} max={240} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </Field>
      <p className="text-xs text-muted-foreground">
        {tr({ en: 'The session takes place here, on XamSaDine. No link to share.', fr: 'La séance se déroule ici, sur XamSaDine. Aucun lien à partager.' })}
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{tr({ en: 'Save session', fr: 'Enregistrer la séance' })}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>{tr({ en: 'Close', fr: 'Fermer' })}</Button>
      </div>
    </form>
  );
}
