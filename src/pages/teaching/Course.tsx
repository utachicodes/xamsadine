import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import type { Operator, Subject, TeachingLanguage } from '../../../convex/teaching/model';
import { useAuthz } from '@/auth/useAuthz';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { LANGUAGE_LABELS, OPERATOR_LABELS, SUBJECT_LABELS, useFormat, useText } from '@/components/teaching/labels';
import { JoinLink } from '@/components/teaching/JoinLink';
import { ReportForm } from '@/components/teaching/ReportForm';
import { Check, Field, Loading, NativeSelect, Page, Section, Status } from '@/components/teaching/ui';
import { useSubmit } from '@/components/teaching/useAction';

type CourseData = NonNullable<FunctionReturnType<typeof api.teaching.courses.view>>;

export default function Course() {
  const tr = useText();
  const format = useFormat();
  const { courseId = '' } = useParams();
  const { isAuthenticated } = useAuthz();
  const { pathname } = useLocation();
  const course = useQuery(api.teaching.courses.view, { courseId });

  if (course === undefined) return <Page><Loading /></Page>;
  if (course === null) {
    return (
      <Page>
        <p>{tr({ en: 'This course is not available.', fr: 'Ce cours n’est pas disponible.' })}</p>
        <Link to="/live-courses" className="underline">{tr({ en: 'All courses', fr: 'Tous les cours' })}</Link>
      </Page>
    );
  }

  const free = course.priceXof === 0;
  const consultation = course.kind === 'consultation';
  const seats = course.myEnrolments.filter((e) => e.status === 'confirmed');
  const hasSelf = course.myEnrolments.some((e) => e.learnerKind === 'self' && e.status !== 'refunded');

  return (
    <Page>
      {consultation ? (
        <Link to="/consultations" className="text-sm underline">← {tr({ en: 'All times', fr: 'Tous les créneaux' })}</Link>
      ) : (
        <Link to="/live-courses" className="text-sm underline">← {tr({ en: 'All courses', fr: 'Tous les cours' })}</Link>
      )}
      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-foreground">
          {consultation ? tr({ en: 'Private consultation', fr: 'Consultation privée' }) : course.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          <Link to={`/scholars/${course.scholar._id}`} className="underline">{course.scholar.displayName}</Link>
          {!consultation && ` · ${tr(SUBJECT_LABELS[course.subject as Subject])}`}
          {' · '}{tr(LANGUAGE_LABELS[course.language as TeachingLanguage])}
        </p>
        <p className="text-xl font-semibold text-primary">
          {free ? tr({ en: 'Free', fr: 'Gratuit' }) : format.money(course.priceXof)}
        </p>
        {!free && (
          <p className="text-xs text-muted-foreground">
            {tr({ en: 'Platform fee included in the price', fr: 'Frais de plateforme inclus dans le prix' })} : {format.percent(course.platformFeeBps)}
          </p>
        )}
        {consultation && !course.available && course.myEnrolments.length === 0 && !course.isOwner && (
          <p role="alert" className="text-sm">{tr({ en: 'This time can no longer be booked.', fr: 'Ce créneau ne peut plus être réservé.' })}</p>
        )}
        {!consultation && !course.available && (
          <p role="alert" className="rounded-lg border border-destructive p-3 text-sm">
            {tr({
              en: 'This course is closed to new learners. If you have paid and cannot join, report a problem below.',
              fr: 'Ce cours est fermé aux nouvelles inscriptions. Si vous avez payé et ne pouvez pas y accéder, signalez-le ci-dessous.',
            })}
          </p>
        )}
      </header>

      {consultation ? (
        <p>
          {tr({
            en: 'A one-to-one call with the teacher, by video or audio only. It takes place on this site, and nobody else can join.',
            fr: 'Un appel individuel avec l’enseignant, en vidéo ou en audio seul. Il se déroule sur ce site et personne d’autre ne peut le rejoindre.',
          })}
        </p>
      ) : (
        <p className="whitespace-pre-line text-foreground">{course.description}</p>
      )}

      {course.myEnrolments.map((e) => (
        <Enrolment key={e._id} enrolment={e} course={course} />
      ))}

      <Section title={consultation ? tr({ en: 'When', fr: 'Quand' }) : tr({ en: 'Live sessions', fr: 'Séances en direct' })}>
        {course.sessions.length === 0 && <p className="text-sm text-muted-foreground">{tr({ en: 'No session yet.', fr: 'Pas encore de séance.' })}</p>}
        <ul className="divide-y divide-border">
          {course.sessions.map((s) => (
            <li key={s._id} className="py-2 text-sm">
              {!consultation && <p className={s.cancelled ? 'line-through text-muted-foreground' : 'font-medium text-foreground'}>{s.title}</p>}
              <p className="text-muted-foreground">
                {format.date(s.startsAt)} · {s.durationMinutes} min
                {s.cancelled && ` · ${tr({ en: 'Cancelled', fr: 'Annulée' })}`}
              </p>
              {s.canJoin && <JoinLink session={s} host={course.isOwner} seat={seats.length === 1 ? seats[0]._id : undefined} />}
            </li>
          ))}
        </ul>
        {seats.length === 0 && !course.isOwner && (
          <p className="text-xs text-muted-foreground">
            {tr({ en: 'Sessions take place here, on XamSaDine. You can join once your place is confirmed.', fr: 'Les séances se déroulent ici, sur XamSaDine. Vous pourrez rejoindre quand votre place sera confirmée.' })}
          </p>
        )}
      </Section>

      {course.available && !course.isOwner && (
        !isAuthenticated ? (
          <Button asChild className="w-full">
            <Link to="/login" state={{ from: pathname }}>{consultation ? tr({ en: 'Sign in to book', fr: 'Se connecter pour réserver' }) : tr({ en: 'Sign in to enrol', fr: 'Se connecter pour s’inscrire' })}</Link>
          </Button>
        ) : hasSelf && !course.openToChildren ? null : course.seatsLeft === 0 ? (
          <p className="text-center font-medium">
            {consultation ? tr({ en: 'This time is already booked.', fr: 'Ce créneau est déjà réservé.' }) : tr({ en: 'This course is full.', fr: 'Ce cours est complet.' })}
          </p>
        ) : !free && !course.paymentsOpen ? (
          <p className="text-center text-muted-foreground">
            {tr({ en: 'Paid enrolment is not open yet.', fr: 'Les inscriptions payantes ne sont pas encore ouvertes.' })}
          </p>
        ) : (
          <EnrolForm course={course} hasSelf={hasSelf} />
        )
      )}

      <Section title={tr({ en: 'Your teacher', fr: 'Votre enseignant' })}>
        <p className="font-medium">{course.scholar.displayName} · {course.scholar.city}</p>
        <p className="whitespace-pre-line text-sm text-muted-foreground">{course.scholar.bio}</p>
      </Section>

      {!course.isOwner && (
        consultation
          ? <ReportForm targetType="scholar" targetId={course.scholar._id} />
          : <ReportForm targetType="course" targetId={course._id} />
      )}
    </Page>
  );
}

function EnrolForm({ course, hasSelf }: { course: CourseData; hasSelf: boolean }) {
  const tr = useText();
  const enrol = useMutation(api.teaching.enrolments.enrol);
  const { busy, submit } = useSubmit();
  const [kind, setKind] = useState<'self' | 'child'>(hasSelf ? 'child' : 'self');
  const [isAdult, setIsAdult] = useState(false);
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [note, setNote] = useState('');
  const consultation = course.kind === 'consultation';
  // A self enrolment can appear after this form mounted.
  const who = hasSelf ? 'child' : kind;

  return (
    <Section title={consultation ? tr({ en: 'Book', fr: 'Réserver' }) : tr({ en: 'Enrol', fr: 'S’inscrire' })}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(async () => {
            await enrol({
              courseId: course._id,
              note: consultation && note.trim() ? note : undefined,
              learner:
                who === 'self'
                  ? { kind: 'self', isAdult }
                  : { kind: 'child', firstName, birthYear: Number(birthYear), guardianConsent },
            });
            setFirstName('');
            setBirthYear('');
          }, { en: 'Enrolment recorded.', fr: 'Inscription enregistrée.' });
        }}
      >
        {course.openToChildren && !hasSelf && (
          <Field label={tr({ en: 'Who is learning?', fr: 'Qui va suivre le cours ?' })}>
            <NativeSelect value={who} onChange={(e) => setKind(e.target.value as 'self' | 'child')}>
              <option value="self">{tr({ en: 'Me', fr: 'Moi' })}</option>
              <option value="child">{tr({ en: 'A child I am guardian of', fr: 'Un enfant dont je suis le tuteur' })}</option>
            </NativeSelect>
          </Field>
        )}
        {who === 'self' ? (
          <Check checked={isAdult} onChange={setIsAdult}>
            {tr({ en: 'I am 18 or older.', fr: 'J’ai 18 ans ou plus.' })}
          </Check>
        ) : (
          <>
            <Field label={tr({ en: 'Child’s first name', fr: 'Prénom de l’enfant' })}>
              <Input required maxLength={40} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            </Field>
            <Field label={tr({ en: 'Child’s year of birth', fr: 'Année de naissance de l’enfant' })}>
              <Input required inputMode="numeric" pattern="[0-9]{4}" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} />
            </Field>
            <Check checked={guardianConsent} onChange={setGuardianConsent}>
              {tr({
                en: 'I am this child’s parent or legal guardian, I agree to them attending, and an adult will be nearby during sessions.',
                fr: 'Je suis le parent ou le tuteur légal de cet enfant, j’accepte qu’il participe et un adulte sera à proximité pendant les séances.',
              })}
            </Check>
          </>
        )}
        {consultation && (
          <Field
            label={tr({ en: 'What would you like to talk about? (optional)', fr: 'De quoi souhaitez-vous parler ? (facultatif)' })}
            hint={tr({ en: 'Only the teacher can read this in the app.', fr: 'Dans l’application, seul l’enseignant peut le lire.' })}
          >
            <Textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}
        <Button type="submit" className="w-full" disabled={busy || (who === 'self' ? !isAdult : !guardianConsent)}>
          {consultation ? tr({ en: 'Book this time', fr: 'Réserver ce créneau' }) : tr({ en: 'Reserve my place', fr: 'Réserver la place' })}
        </Button>
      </form>
    </Section>
  );
}

function Enrolment({ enrolment, course }: { enrolment: CourseData['myEnrolments'][number]; course: CourseData }) {
  const tr = useText();
  const format = useFormat();
  const submitPayment = useMutation(api.teaching.enrolments.submitPayment);
  const cancel = useMutation(api.teaching.enrolments.cancel);
  const { busy, submit } = useSubmit();
  const [operator, setOperator] = useState<Operator | ''>('');
  const [reference, setReference] = useState('');
  const [payerPhone, setPayerPhone] = useState('');

  const payment = enrolment.payment;
  const toPay =
    enrolment.status === 'awaiting_payment' &&
    (payment?.status === 'awaiting_submission' || payment?.status === 'rejected');
  const accounts = course.collectionAccounts;
  const chosen = operator || accounts[0]?.operator;
  const canCancel = toPay || (enrolment.status === 'confirmed' && enrolment.priceXof === 0);

  return (
    <Section
      title={
        enrolment.learnerKind === 'child'
          ? `${tr({ en: 'Enrolment of', fr: 'Inscription de' })} ${enrolment.childFirstName}`
          : course.kind === 'consultation'
            ? tr({ en: 'Your booking', fr: 'Votre réservation' })
            : tr({ en: 'Your enrolment', fr: 'Votre inscription' })
      }
    >
      <Status value={payment?.status === 'submitted' && enrolment.status === 'awaiting_payment' ? 'submitted' : enrolment.status} />
      {enrolment.bookingNote && <p className="whitespace-pre-line text-sm text-muted-foreground">{enrolment.bookingNote}</p>}
      {toPay && enrolment.holdUntil && (
        <p className="text-sm">
          {tr({ en: 'Your place is held until', fr: 'Votre place est réservée jusqu’au' })} <strong>{format.date(enrolment.holdUntil)}</strong>.
        </p>
      )}
      {payment?.note && <p className="text-sm text-destructive">{payment.note}</p>}

      {toPay && accounts.length > 0 && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            void submit(
              () => submitPayment({ enrolmentId: enrolment._id, operator: chosen, reference, payerPhone: payerPhone || undefined }),
              { en: 'Received. We will check your payment.', fr: 'Bien reçu. Nous allons vérifier votre paiement.' },
            );
          }}
        >
          {course.seatsLeft === 0 && (
            <p role="alert" className="text-sm text-destructive">
              {tr({ en: 'The course is full. Do not send money unless you already have.', fr: 'Le cours est complet. N’envoyez pas d’argent si ce n’est pas déjà fait.' })}
            </p>
          )}
          <p className="text-sm">
            {tr({ en: '1. Send exactly', fr: '1. Envoyez exactement' })} <strong>{format.money(enrolment.priceXof)}</strong> {tr({ en: 'to:', fr: 'à :' })}
          </p>
          <ul className="space-y-1 text-sm">
            {accounts.map((a) => (
              <li key={`${a.operator}-${a.number}`}>
                <strong>{tr(OPERATOR_LABELS[a.operator])}</strong> : <span className="select-all font-mono">{a.number}</span> ({a.accountName})
              </li>
            ))}
          </ul>
          <p className="text-sm">{tr({ en: '2. Copy the receipt number from the confirmation message.', fr: '2. Recopiez le numéro de transaction du message de confirmation.' })}</p>
          <Field label={tr({ en: 'Service used', fr: 'Service utilisé' })}>
            <NativeSelect value={chosen} onChange={(e) => setOperator(e.target.value as Operator)}>
              {accounts.map((a) => (
                <option key={a.operator} value={a.operator}>{tr(OPERATOR_LABELS[a.operator])}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={tr({ en: 'Transaction number', fr: 'Numéro de transaction' })}>
            <Input required minLength={4} maxLength={40} value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field label={tr({ en: 'Phone you paid from (optional)', fr: 'Téléphone utilisé pour payer (facultatif)' })}>
            <Input type="tel" value={payerPhone} onChange={(e) => setPayerPhone(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" disabled={busy}>{tr({ en: 'I have paid', fr: 'J’ai payé' })}</Button>
        </form>
      )}

      {payment?.status === 'submitted' && enrolment.status === 'awaiting_payment' && (
        <p className="text-sm text-muted-foreground">
          {tr({ en: 'A team member checks each payment by hand. Receipt', fr: 'Un membre de l’équipe vérifie chaque paiement. Transaction' })} {payment.reference}
        </p>
      )}

      {canCancel && (
        <button
          type="button"
          className="text-sm text-muted-foreground underline"
          disabled={busy}
          onClick={() => void submit(() => cancel({ enrolmentId: enrolment._id }))}
        >
          {course.kind === 'consultation'
            ? tr({ en: 'Cancel this booking', fr: 'Annuler cette réservation' })
            : tr({ en: 'Cancel this enrolment', fr: 'Annuler cette inscription' })}
        </button>
      )}
    </Section>
  );
}
