import { Link } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { useText } from '@/components/teaching/labels';
import { SlotList } from '@/components/teaching/SlotList';
import { Loading, Page, Section } from '@/components/teaching/ui';

export default function Consultations() {
  const tr = useText();
  const slots = useQuery(api.teaching.consultations.available, {});
  const scholars = [...new Set(slots?.map((s) => s.scholarId))];

  return (
    <Page>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">{tr({ en: 'Talk with a scholar', fr: 'Parler avec un enseignant' })}</h1>
        <p className="text-muted-foreground">
          {tr({
            en: 'Book a private, encrypted video or audio call with a teacher reviewed by our team. It takes place here, with nothing to install.',
            fr: 'Réservez un appel audio ou vidéo privé et chiffré avec un enseignant examiné par notre équipe. Il se déroule ici, sans rien installer.',
          })}
        </p>
        <Link to="/live-courses" className="text-sm underline">{tr({ en: 'Prefer a class? See live courses', fr: 'Plutôt un cours ? Voir les cours en direct' })}</Link>
      </header>
      {!slots ? (
        <Loading />
      ) : slots.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">
          {tr({ en: 'No free time at the moment. Please check again soon.', fr: 'Aucun créneau libre pour le moment. Revenez bientôt.' })}
        </p>
      ) : (
        scholars.map((id) => {
          const own = slots.filter((s) => s.scholarId === id);
          return (
            <Section key={id} title={<Link to={`/scholars/${id}`} className="underline">{own[0].scholarName}</Link>}>
              <p className="text-sm text-muted-foreground">{own[0].city}</p>
              <SlotList slots={own.slice(0, 6)} />
              {own.length > 6 && (
                <Link to={`/scholars/${id}`} className="text-sm underline">{tr({ en: 'More times', fr: 'Plus de créneaux' })}</Link>
              )}
            </Section>
          );
        })
      )}
    </Page>
  );
}
