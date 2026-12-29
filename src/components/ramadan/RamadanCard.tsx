import { Moon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { useText } from '@/components/teaching/labels';
import { ramadanFor } from '../../../convex/lib/ramadan';
import { savedOffset, today } from './place';

const SHOW_FROM_DAYS = 60;

/** Entry point on the home page and dashboard, from two months before. */
export function RamadanCard() {
  const tr = useText();
  const expected = ramadanFor(today());
  const mine = useQuery(api.ramadan.mine, expected ? { hijriYear: expected.hijriYear } : 'skip');
  const ramadan = ramadanFor(today(), mine?.startOffset ?? savedOffset());
  if (!ramadan || ramadan.daysUntil > SHOW_FROM_DAYS) return null;
  const n = ramadan.daysUntil;

  return (
    <Link
      to="/ramadan"
      className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 text-card-foreground transition-colors hover:border-primary"
    >
      <Moon className="h-6 w-6 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0">
        <span className="block font-semibold">
          {ramadan.day
            ? tr({ en: `Ramadan, day ${ramadan.day}`, fr: `Ramadan, jour ${ramadan.day}` })
            : tr({ en: `Ramadan in ${n} ${n === 1 ? 'day' : 'days'}`, fr: `Ramadan dans ${n} ${n === 1 ? 'jour' : 'jours'}` })}
        </span>
        <span className="block text-sm text-muted-foreground">
          {tr({ en: 'Suhoor and iftar times, and your tracker', fr: 'Horaires du souhour et de l’iftar, et votre suivi' })}
        </span>
      </span>
    </Link>
  );
}
