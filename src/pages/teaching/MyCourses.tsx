import { Link } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { Button } from '@/components/ui/button';
import { useFormat, useText } from '@/components/teaching/labels';
import { Loading, Page, Status } from '@/components/teaching/ui';

export default function MyCourses() {
  const tr = useText();
  const format = useFormat();
  const mine = useQuery(api.teaching.enrolments.mine, {});

  return (
    <Page>
      <h1 className="text-2xl font-bold text-foreground">{tr({ en: 'My courses and consultations', fr: 'Mes cours et consultations' })}</h1>
      <div className="grid gap-2 sm:flex">
        <Button asChild><Link to="/live-courses">{tr({ en: 'Find a course', fr: 'Trouver un cours' })}</Link></Button>
        <Button asChild variant="outline"><Link to="/consultations">{tr({ en: 'Book a consultation', fr: 'Réserver une consultation' })}</Link></Button>
      </div>
      {!mine ? (
        <Loading />
      ) : mine.length === 0 ? (
        <p className="text-muted-foreground">{tr({ en: 'Nothing booked yet.', fr: 'Aucune réservation pour le moment.' })}</p>
      ) : (
        <ul className="space-y-3">
          {mine.map((e) => (
            <li key={e._id}>
              <Link to={`/live-courses/${e.courseId}`} className="block space-y-1 rounded-xl border border-border bg-card p-4 hover:border-primary">
                <p className="font-semibold">{e.kind === 'consultation' ? tr({ en: 'Private consultation', fr: 'Consultation privée' }) : e.courseTitle}{e.childFirstName && ` · ${e.childFirstName}`}</p>
                {e.next && <p className="text-sm">{tr({ en: 'Next session:', fr: 'Prochaine séance :' })} {format.date(e.next.startsAt)}</p>}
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
