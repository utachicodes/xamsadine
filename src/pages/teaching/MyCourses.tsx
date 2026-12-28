import { Link } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { useFormat, useText } from '@/components/teaching/labels';
import { Loading, Page, Status } from '@/components/teaching/ui';

export default function MyCourses() {
  const tr = useText();
  const format = useFormat();
  const mine = useQuery(api.teaching.enrolments.mine, {});

  return (
    <Page>
      <h1 className="text-2xl font-bold text-foreground">{tr({ en: 'My courses', fr: 'Mes cours' })}</h1>
      <Link to="/live-courses" className="text-sm underline">{tr({ en: 'Find a course', fr: 'Trouver un cours' })}</Link>
      {!mine ? (
        <Loading />
      ) : mine.length === 0 ? (
        <p className="text-muted-foreground">{tr({ en: 'You are not enrolled yet.', fr: 'Vous n’êtes inscrit à aucun cours.' })}</p>
      ) : (
        <ul className="space-y-3">
          {mine.map((e) => (
            <li key={e._id}>
              <Link to={`/live-courses/${e.courseId}`} className="block space-y-1 rounded-xl border border-border bg-card p-4 hover:border-primary">
                <p className="font-semibold">{e.courseTitle}{e.childFirstName && ` · ${e.childFirstName}`}</p>
                <p className="text-sm text-muted-foreground">{e.priceXof === 0 ? tr({ en: 'Free', fr: 'Gratuit' }) : format.money(e.priceXof)}</p>
                <Status value={e.status !== 'awaiting_payment' ? e.status : e.paymentStatus === 'rejected' ? 'payment_rejected' : (e.paymentStatus ?? e.status)} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
