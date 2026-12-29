import { useState, type ReactNode } from 'react';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import {
  SUBJECTS,
  TEACHING_LANGUAGES,
  type Subject,
  type TeachingLanguage,
} from '../../../convex/teaching/model';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { LANGUAGE_LABELS, SUBJECT_LABELS, useText } from '@/components/teaching/labels';
import { Check, Field, Loading, Page, Section, Status } from '@/components/teaching/ui';
import { useSubmit } from '@/components/teaching/useAction';
import { TeacherDashboard } from './TeacherDashboard';

type Me = FunctionReturnType<typeof api.teaching.scholars.me>;

export default function Teach() {
  const tr = useText();
  const me = useQuery(api.teaching.scholars.me, {});

  if (me === undefined) return <Page><Loading /></Page>;
  const approved = me?.status === 'approved';
  const suspended = me?.status === 'suspended';

  return (
    <Page>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-foreground">{tr({ en: 'Teach on XamSaDine', fr: 'Enseigner sur XamSaDine' })}</h1>
        {me && <Status value={me.status} />}
      </header>

      {suspended && (
        <p role="alert" className="rounded-lg border border-destructive p-3 text-sm">
          {tr({
            en: 'Your teaching account is suspended. Your courses are hidden and payouts are on hold. Contact the team.',
            fr: 'Votre compte enseignant est suspendu. Vos cours sont masqués et les versements sont en attente. Contactez l’équipe.',
          })}
        </p>
      )}
      {!me && (
        <p className="text-muted-foreground">
          {tr({
            en: 'Teach live courses online and set your own fee. The team reviews every application before anything is published.',
            fr: 'Donnez des cours en direct et fixez vos tarifs. L’équipe examine chaque candidature avant toute publication.',
          })}
        </p>
      )}
      {me?.status === 'pending' && (
        <p className="text-sm text-muted-foreground">
          {tr({ en: 'Your application is being reviewed. You can still correct it.', fr: 'Votre candidature est à l’étude. Vous pouvez encore la corriger.' })}
        </p>
      )}
      {me?.reviewNote && <p className="text-sm text-destructive">{me.reviewNote}</p>}

      {approved || suspended ? <TeacherDashboard /> : null}

      {!suspended && <ProfileForm me={me} />}
    </Page>
  );
}

function ProfileForm({ me }: { me: Me }) {
  const tr = useText();
  const save = useMutation(api.teaching.scholars.saveProfile);
  const { busy, submit } = useSubmit();
  const locked = me?.status === 'approved';
  const [open, setOpen] = useState(!locked);
  const [form, setForm] = useState({
    displayName: me?.displayName ?? '',
    bio: me?.bio ?? '',
    qualifications: me?.qualifications ?? '',
    references: me?.references ?? '',
    city: me?.city ?? '',
    phone: me?.phone ?? '',
  });
  const [subjects, setSubjects] = useState<Subject[]>((me?.subjects ?? []) as Subject[]);
  const [languages, setLanguages] = useState<TeachingLanguage[]>((me?.languages ?? []) as TeachingLanguage[]);
  const [isAdult, setIsAdult] = useState(!!me);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggle = <T,>(list: T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((v) => v !== value));
  const lockedHint = locked
    ? tr({ en: 'Checked by the team. Contact us to change it.', fr: 'Vérifié par l’équipe. Contactez-nous pour le modifier.' })
    : undefined;

  if (!open) {
    return (
      <button type="button" className="text-sm underline" onClick={() => setOpen(true)}>
        {tr({ en: 'Edit my profile', fr: 'Modifier mon profil' })}
      </button>
    );
  }

  return (
    <Section title={me ? tr({ en: 'My profile', fr: 'Mon profil' }) : tr({ en: 'Application', fr: 'Candidature' })}>
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(() => save({ ...form, subjects, languages, isAdult }), {
            en: 'Saved.',
            fr: 'Enregistré.',
          });
        }}
      >
        <Group title={tr({ en: '1. Your public profile', fr: '1. Votre profil public' })}>
        <Field label={tr({ en: 'Name shown to learners', fr: 'Nom affiché aux apprenants' })} hint={lockedHint}>
          <Input required minLength={3} maxLength={80} disabled={locked} value={form.displayName} onChange={set('displayName')} />
        </Field>
        <Field label={tr({ en: 'Where and with whom you studied', fr: 'Où et auprès de qui vous avez étudié' })} hint={lockedHint ?? tr({ en: 'Shown on your public profile. At least 20 characters.', fr: 'Visible sur votre profil public. Au moins 20 caractères.' })}>
          <Textarea required minLength={20} maxLength={1500} disabled={locked} value={form.qualifications} onChange={set('qualifications')} />
        </Field>
        <Field label={tr({ en: 'About you', fr: 'Présentation' })} hint={tr({ en: 'Public. At least 20 characters.', fr: 'Public. Au moins 20 caractères.' })}>
          <Textarea required minLength={20} maxLength={1500} value={form.bio} onChange={set('bio')} />
        </Field>
        <Field label={tr({ en: 'City', fr: 'Ville' })}>
          <Input required minLength={2} maxLength={80} value={form.city} onChange={set('city')} />
        </Field>
        </Group>
        <Group title={tr({ en: '2. What you teach', fr: '2. Ce que vous enseignez' })}>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{tr({ en: 'Subjects', fr: 'Matières' })}</legend>
          <div className="grid grid-cols-2 gap-2">
            {SUBJECTS.map((s) => (
              <Check key={s} checked={subjects.includes(s)} onChange={(on) => setSubjects((l) => toggle(l, s, on))}>
                {tr(SUBJECT_LABELS[s])}
              </Check>
            ))}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{tr({ en: 'Teaching languages', fr: 'Langues d’enseignement' })}</legend>
          <div className="grid grid-cols-2 gap-2">
            {TEACHING_LANGUAGES.map((l) => (
              <Check key={l} checked={languages.includes(l)} onChange={(on) => setLanguages((list) => toggle(list, l, on))}>
                {tr(LANGUAGE_LABELS[l])}
              </Check>
            ))}
          </div>
        </fieldset>
        </Group>
        <Group title={tr({ en: '3. Private, for the team only', fr: '3. Privé, réservé à l’équipe' })}>
        <Field label={tr({ en: 'People who can vouch for you', fr: 'Personnes pouvant se porter garantes' })} hint={tr({ en: 'Private. Name and how to reach them, with their agreement.', fr: 'Privé. Nom et moyen de les joindre, avec leur accord.' })}>
          <Textarea required minLength={5} maxLength={1000} value={form.references} onChange={set('references')} />
        </Field>
        <Field label={tr({ en: 'Phone (private, used for payouts)', fr: 'Téléphone (privé, pour les versements)' })}>
          <Input required type="tel" value={form.phone} onChange={set('phone')} />
        </Field>
        <Check checked={isAdult} onChange={setIsAdult}>{tr({ en: 'I am 18 or older.', fr: 'J’ai 18 ans ou plus.' })}</Check>
        </Group>
        <Button type="submit" className="w-full" disabled={busy || !isAdult || !subjects.length || !languages.length}>
          {me ? tr({ en: 'Save', fr: 'Enregistrer' }) : tr({ en: 'Send my application', fr: 'Envoyer ma candidature' })}
        </Button>
      </form>
    </Section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-border pt-4 first:border-0 first:pt-0">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}
