import { Link, useParams } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Subject, TeachingLanguage } from '../../../convex/teaching/model';
import { LANGUAGE_LABELS, SUBJECT_LABELS, useFormat, useText } from '@/components/teaching/labels';
import { SlotList } from '@/components/teaching/SlotList';
import { ReportForm } from '@/components/teaching/ReportForm';
import { Loading, Page, Section } from '@/components/teaching/ui';

export default function Scholar() {
  const tr = useText();
  const format = useFormat();
  const { scholarId = '' } = useParams();
  const scholar = useQuery(api.teaching.scholars.profile, { scholarId });

  const slots = useQuery(api.teaching.consultations.available, { scholarId });

  if (scholar === undefined) return <Page><Loading /></Page>;
  if (scholar === null) {
    return <Page><p>{tr({ en: 'This profile is not available.', fr: 'Ce profil n’est pas disponible.' })}</p></Page>;
  }

  return (
    <Page>
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-foreground">{scholar.displayName}</h1>
        <p className="text-sm text-muted-foreground">
          {scholar.city} · {scholar.languages.map((l) => tr(LANGUAGE_LABELS[l as TeachingLanguage])).join(', ')}
        </p>
        <p className="text-sm text-muted-foreground">
          {scholar.subjects.map((s) => tr(SUBJECT_LABELS[s as Subject])).join(' · ')}
        </p>
      </header>
      <p className="whitespace-pre-line">{scholar.bio}</p>
      <Section title={tr({ en: 'Studies', fr: 'Parcours' })}>
        <p className="whitespace-pre-line text-sm">{scholar.qualifications}</p>
      </Section>
      <Section title={tr({ en: 'Private consultation', fr: 'Consultation privée' })}>
        {slots && slots.length > 0 ? (
          <SlotList slots={slots} />
        ) : (
          <p className="text-sm text-muted-foreground">{tr({ en: 'No free time at the moment.', fr: 'Aucun créneau libre pour le moment.' })}</p>
        )}
      </Section>
      <Section title={tr({ en: 'Courses', fr: 'Cours' })}>
        {scholar.courses.length === 0 && <p className="text-sm text-muted-foreground">{tr({ en: 'No open course.', fr: 'Aucun cours ouvert.' })}</p>}
        <ul className="divide-y divide-border">
          {scholar.courses.map((c) => (
            <li key={c._id} className="py-2">
              <Link to={`/live-courses/${c._id}`} className="flex justify-between gap-3 underline">
                <span>{c.title}</span>
                <span className="shrink-0">{c.priceXof === 0 ? tr({ en: 'Free', fr: 'Gratuit' }) : format.money(c.priceXof)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
      <ReportForm targetType="scholar" targetId={scholar._id} />
    </Page>
  );
}
