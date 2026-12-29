import { Link } from 'react-router-dom';
import type { FunctionReturnType } from 'convex/server';
import type { api } from '../../../convex/_generated/api';
import type { TeachingLanguage } from '../../../convex/teaching/model';
import { LANGUAGE_LABELS, useFormat, useText } from './labels';

type Slot = FunctionReturnType<typeof api.teaching.consultations.available>[number];

export function SlotList({ slots }: { slots: Slot[] }) {
  const tr = useText();
  const format = useFormat();
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {slots.map((s) => (
        <li key={s.courseId}>
          <Link to={`/live-courses/${s.courseId}`} className="block rounded-lg border border-border p-3 text-sm hover:border-primary">
            <span className="block font-medium">{format.date(s.startsAt)}</span>
            <span className="text-muted-foreground">
              {s.durationMinutes} min · {tr(LANGUAGE_LABELS[s.language as TeachingLanguage])} ·{' '}
              {s.priceXof === 0 ? tr({ en: 'Free', fr: 'Gratuit' }) : format.money(s.priceXof)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
