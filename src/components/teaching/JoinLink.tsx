import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useText } from './labels';
import { useNow } from './useNow';

type Session = { _id: string; hostOpensAt: number; opensAt: number; closesAt: number };

/** A button while the call can be entered, a hint before, nothing after. */
export function JoinLink({ session, host, seat }: { session: Session; host?: boolean; seat?: string }) {
  const tr = useText();
  const now = useNow();
  if (now > session.closesAt) return null;
  if (now < (host ? session.hostOpensAt : session.opensAt)) {
    return (
      <p className="text-xs text-muted-foreground">
        {host
          ? tr({ en: 'You can open the call 30 minutes before.', fr: 'Vous pourrez ouvrir l’appel 30 minutes avant.' })
          : tr({ en: 'You can join here 10 minutes before.', fr: 'Vous pourrez rejoindre ici 10 minutes avant.' })}
      </p>
    );
  }
  return (
    <Button asChild size="sm">
      <Link to={`/call/${session._id}${seat ? `?as=${seat}` : ''}`}>
        {host ? tr({ en: 'Open the call', fr: 'Ouvrir l’appel' }) : tr({ en: 'Join the call', fr: 'Rejoindre l’appel' })}
      </Link>
    </Button>
  );
}
