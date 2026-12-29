import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { SUBJECTS, type Subject, type TeachingLanguage } from '../../../convex/teaching/model';
import { PageHeader } from '@/components/layout/PageHeader';
import { LANGUAGE_LABELS, SUBJECT_LABELS, useFormat, useText } from '@/components/teaching/labels';
import { Loading, NativeSelect, Page } from '@/components/teaching/ui';

export default function Catalog() {
  const tr = useText();
  const format = useFormat();
  const courses = useQuery(api.teaching.courses.catalog, {});
  const [subject, setSubject] = useState<Subject | ''>('');
  const shown = courses?.filter((c) => !subject || c.subject === subject);

  return (
    <Page>
      <PageHeader
        title={tr({ en: 'Live courses with scholars', fr: 'Cours en direct avec des enseignants' })}
        subtitle={tr({
          en: 'Learn online with teachers reviewed by the XamSaDine team.',
          fr: 'Apprenez en ligne avec des enseignants examinés par l’équipe XamSaDine.',
        })}
      />
      <div className="flex flex-wrap gap-x-4 text-sm">
        <Link to="/my-courses" className="underline">{tr({ en: 'My courses', fr: 'Mes cours' })}</Link>
        <Link to="/teach" className="underline">{tr({ en: 'I want to teach', fr: 'Je veux enseigner' })}</Link>
      </div>
      <NativeSelect
        aria-label={tr({ en: 'Subject', fr: 'Matière' })}
        value={subject}
        onChange={(e) => setSubject(e.target.value as Subject | '')}
      >
        <option value="">{tr({ en: 'All subjects', fr: 'Toutes les matières' })}</option>
        {SUBJECTS.map((s) => (
          <option key={s} value={s}>{tr(SUBJECT_LABELS[s])}</option>
        ))}
      </NativeSelect>

      {!shown ? (
        <Loading />
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">
          {tr({ en: 'No course is open yet.', fr: 'Aucun cours n’est encore ouvert.' })}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((c) => (
            <li key={c._id}>
              <Link to={`/live-courses/${c._id}`} className="block rounded-xl border border-border bg-card p-4 hover:border-primary">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold text-foreground">{c.title}</h2>
                  <span className="shrink-0 font-semibold text-primary">
                    {c.priceXof === 0 ? tr({ en: 'Free', fr: 'Gratuit' }) : format.money(c.priceXof)}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {c.scholarName} · {tr(SUBJECT_LABELS[c.subject as Subject])} · {tr(LANGUAGE_LABELS[c.language as TeachingLanguage])}
                </p>
                <p className="text-sm text-muted-foreground">
                  {tr({ en: 'Next session', fr: 'Prochaine séance' })} : {format.date(c.nextSessionAt)}
                  {c.openToChildren && ` · ${tr({ en: 'Open to children', fr: 'Ouvert aux enfants' })}`}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
