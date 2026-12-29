import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from 'convex/react';
import { toast } from 'sonner';
import { api } from '../../../convex/_generated/api';
import { fastingTimes } from '../../../convex/lib/prayerSchedule';
import { addDays, MAX_DAYS, OFFSETS, ramadanFor, type Ramadan as RamadanInfo } from '../../../convex/lib/ramadan';
import { useAuthz } from '@/auth/useAuthz';
import { Button } from '@/components/ui/button';
import { useText } from '@/components/teaching/labels';
import { Field, NativeSelect, Page, Section } from '@/components/teaching/ui';
import { useNow } from '@/components/teaching/useNow';
import { saveMethod, saveOffset, savePlace, savedOffset, savedPlace, today as todayIn, type Place } from '@/components/ramadan/place';
import { useLanguage } from '@/contexts/LanguageContext';
import { CALC_METHODS } from '@/pages/tools/prayer/prayerHelpers';

const HOUR = 3_600_000;
const WEEK = 7;
const ODD_NIGHTS = [21, 23, 25, 27, 29];

function useDates(timezone: string) {
  const { language } = useLanguage();
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  return {
    time: (at: number) => new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: timezone }).format(at),
    day: (iso: string, long = false) =>
      new Intl.DateTimeFormat(locale, {
        weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short', timeZone: 'UTC',
      }).format(new Date(`${iso}T00:00:00Z`)),
  };
}

export default function Ramadan() {
  const tr = useText();
  const { isAuthenticated } = useAuthz();
  const now = useNow();
  const [place, setPlace] = useState(savedPlace);
  const [localOffset, setLocalOffset] = useState(savedOffset);
  const [locating, setLocating] = useState(false);
  const dates = useDates(place.timezone);
  const today = todayIn(place.timezone, now);

  const hijriYear = ramadanFor(today)?.hijriYear;
  const mine = useQuery(api.ramadan.mine, hijriYear ? { hijriYear } : 'skip');
  const setStartOffset = useMutation(api.ramadan.setStartOffset);
  const offset = mine?.startOffset ?? localOffset;
  const ramadan = ramadanFor(today, offset);

  if (!ramadan) return null;

  const changeOffset = async (value: number) => {
    setLocalOffset(value);
    saveOffset(value);
    if (!isAuthenticated) return;
    try {
      await setStartOffset({ hijriYear: ramadan.hijriYear, startOffset: value });
    } catch {
      toast.error(tr({ en: 'Could not save. Please try again.', fr: 'Enregistrement impossible. Réessayez.' }));
    }
  };

  const locate = () => {
    const failed = () => {
      setLocating(false);
      toast.error(tr({ en: 'Your location could not be found.', fr: 'Votre position n’a pas pu être trouvée.' }));
    };
    if (!navigator.geolocation) return failed();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      savePlace(coords.latitude, coords.longitude);
      setPlace(savedPlace());
      setLocating(false);
    }, failed);
  };

  // With shifted dates, the Umm al-Qura first day is still the reference.
  const expectedStart = addDays(ramadan.start, -offset);

  const locateLabel = locating
    ? tr({ en: 'Locating…', fr: 'Localisation…' })
    : place.known
      ? tr({ en: 'Update my location', fr: 'Mettre à jour ma position' })
      : tr({ en: 'Use my location', fr: 'Utiliser ma position' });
  // During Ramadan today's fast comes first; before it, the dates do.
  const tracker = <Tracker ramadan={ramadan} progress={mine} signedIn={isAuthenticated} />;

  return (
    <Page>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold md:text-3xl">Ramadan {ramadan.hijriYear}</h1>
        <Countdown ramadan={ramadan} place={place} now={now} />
      </header>

      {!place.known && (
        <Section>
          <p className="text-sm">
            {tr({ en: 'Times are for Mbour, Senegal until you share your location.', fr: 'Les horaires sont ceux de Mbour, au Sénégal, tant que vous ne partagez pas votre position.' })}
          </p>
          <Button className="w-full sm:w-auto" onClick={locate} disabled={locating}>{locateLabel}</Button>
        </Section>
      )}

      {ramadan.day && tracker}
      <Timetable ramadan={ramadan} place={place} today={today} />

      <details className="group rounded-xl border border-border bg-card p-4 md:p-5">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
          <span>
            <span className="block text-lg font-semibold">{tr({ en: 'Adjust the times', fr: 'Ajuster les horaires' })}</span>
            <span className="block text-sm text-muted-foreground">{tr({ en: 'First day here, calculation, location', fr: 'Premier jour ici, calcul, position' })}</span>
          </span>
          <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          <Field
            label={tr({ en: 'First day of fasting here', fr: 'Premier jour de jeûne ici' })}
            hint={tr({ en: 'Follow the announcement in your country.', fr: 'Suivez l’annonce de votre pays.' })}
          >
            <NativeSelect value={offset} onChange={(e) => void changeOffset(Number(e.target.value))}>
              {OFFSETS.map((o) => <option key={o} value={o}>{dates.day(addDays(expectedStart, o), true)}</option>)}
            </NativeSelect>
          </Field>
          <Field label={tr({ en: 'Calculation method', fr: 'Méthode de calcul' })}>
            <NativeSelect
              value={place.method ?? '3'}
              onChange={(e) => { saveMethod(e.target.value); setPlace({ ...place, method: e.target.value }); }}
            >
              {CALC_METHODS.map((m) => <option key={m.value} value={m.value}>{tr(m.label)}</option>)}
            </NativeSelect>
          </Field>
          {place.known && (
            <div className="space-y-2 sm:col-span-2">
              <Button variant="outline" onClick={locate} disabled={locating}>{locateLabel}</Button>
              <p className="text-xs text-muted-foreground">{tr({ en: 'Your location stays on this device.', fr: 'Votre position reste sur cet appareil.' })}</p>
            </div>
          )}
        </div>
      </details>

      {!ramadan.day && tracker}

      <Section title={tr({ en: 'When breaking the fast', fr: 'Au moment de rompre le jeûne' })}>
        <Dua
          arabic="ذَهَبَ الظَّمَأُ وَابْتَلَّتِ الْعُرُوقُ وَثَبَتَ الْأَجْرُ إِنْ شَاءَ اللَّهُ"
          latin="Dhahaba al-zama’u wabtallati al-‘uruqu wa thabata al-ajru in sha’ Allah"
          meaning={tr({
            en: 'The thirst has gone, the veins are moist and the reward is certain, if Allah wills.',
            fr: 'La soif est partie, les veines sont humectées et la récompense est acquise, si Allah le veut.',
          })}
          source="Abu Dawud 2357"
        />
      </Section>

      <Section title={tr({ en: 'The last ten nights', fr: 'Les dix dernières nuits' })}>
        <p className="text-sm">
          {tr({
            en: 'Seek Laylat al-Qadr in the odd nights (Bukhari 2017). A night begins at Maghrib, the evening before the day of the same number:',
            fr: 'Recherchez Laylat al-Qadr dans les nuits impaires (Boukhari 2017). Une nuit commence au Maghrib, la veille au soir du jour qui porte le même numéro :',
          })}
        </p>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {ODD_NIGHTS.map((night) => (
            <li key={night}>
              <strong>{tr({ en: `Night ${night}`, fr: `Nuit ${night}` })}</strong>{' '}
              {tr({ en: 'evening of', fr: 'soir du' })} {dates.day(addDays(ramadan.start, night - 2), true)}
            </li>
          ))}
        </ul>
        <Dua
          arabic="اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي"
          latin="Allahumma innaka ‘afuwwun tuhibbu al-‘afwa fa‘fu ‘anni"
          meaning={tr({
            en: 'O Allah, You are Pardoning and love to pardon, so pardon me.',
            fr: 'Ô Allah, Tu es Celui qui pardonne et Tu aimes pardonner, alors pardonne-moi.',
          })}
          source="Tirmidhi 3513"
        />
      </Section>

      <Section title="Zakat al-Fitr">
        <p className="text-sm">
          {tr({
            en: 'One sa‘ of staple food for every Muslim in the household, young or old, given before people go out to the Eid prayer (Bukhari 1503). A sa‘ is a measure of volume, commonly estimated at 2.5 to 3 kg of rice or millet.',
            fr: 'Un sa‘ de nourriture de base pour chaque musulman du foyer, petit ou grand, à donner avant que les gens ne sortent pour la prière de l’Aïd (Boukhari 1503). Le sa‘ est une mesure de volume, souvent estimée entre 2,5 et 3 kg de riz ou de mil.',
          })}
        </p>
        <p className="text-sm text-muted-foreground">
          {tr({
            en: `Eid al-Fitr is expected around ${dates.day(ramadan.eid, true)}. Ask your imam about the amount and about giving money instead: scholars differ.`,
            fr: `L’Aïd al-Fitr est attendu vers le ${dates.day(ramadan.eid, true)}. Demandez à votre imam le montant et si l’on peut donner de l’argent : les savants divergent.`,
          })}
        </p>
      </Section>

      <Section title={tr({ en: 'A question about your fast?', fr: 'Une question sur votre jeûne ?' })}>
        <p className="text-sm">
          {tr({
            en: 'Illness, travel, pregnancy or medicine: speak with a person who knows, not only with an AI.',
            fr: 'Maladie, voyage, grossesse ou médicaments : parlez à une personne qui sait, pas seulement à une IA.',
          })}
        </p>
        <Button asChild variant="outline"><Link to="/consultations">{tr({ en: 'Talk with a scholar', fr: 'Parler avec un enseignant' })}</Link></Button>
      </Section>
    </Page>
  );
}

function Countdown({ ramadan, place, now }: { ramadan: RamadanInfo; place: Place; now: number }) {
  const tr = useText();
  const dates = useDates(place.timezone);
  if (!ramadan.day) {
    const n = ramadan.daysUntil;
    return (
      <p className="text-lg">
        {tr({ en: `${n} ${n === 1 ? 'day' : 'days'} to go. `, fr: `Encore ${n} ${n === 1 ? 'jour' : 'jours'}. ` })}
        <span className="text-muted-foreground">
          {tr({ en: 'Expected first day:', fr: 'Premier jour attendu :' })} {dates.day(ramadan.start, true)}{tr({ en: ', depending on the moon.', fr: ', selon la lune.' })}
        </span>
      </p>
    );
  }

  const date = addDays(ramadan.start, ramadan.day - 1);
  const { fajr, maghrib } = fastingTimes(place, date);
  const next =
    now < fajr ? { at: fajr, label: tr({ en: 'Fajr, the fast begins', fr: 'Fajr, début du jeûne' }) }
    : now < maghrib ? { at: maghrib, label: 'Iftar (Maghrib)' }
    : { at: fastingTimes(place, addDays(date, 1)).fajr, label: tr({ en: 'Tomorrow’s Fajr', fr: 'Fajr de demain' }) };
  const minutes = Math.max(0, Math.ceil((next.at - now) / 60_000));
  // After the last sunset there is no fast to announce for tomorrow.
  const done = now >= maghrib && ramadan.day === MAX_DAYS;

  return (
    <div className="space-y-1">
      <p className="text-muted-foreground">{tr({ en: `Day ${ramadan.day}`, fr: `Jour ${ramadan.day}` })} · {dates.day(date, true)}</p>
      {!done && (
        <p className="text-lg">
          <strong>{next.label} {dates.time(next.at)}</strong>{' '}
          <span className="text-muted-foreground">
            {tr({ en: 'in', fr: 'dans' })} {minutes >= 60 && `${Math.floor(minutes / 60)} h `}{minutes % 60} min
          </span>
        </p>
      )}
      {ramadan.day >= ramadan.days && (
        <p className="text-sm">
          {tr({
            en: 'Eid depends on the moon: follow the announcement in your country. Do not fast on the day of Eid.',
            fr: 'L’Aïd dépend de la lune : suivez l’annonce de votre pays. On ne jeûne pas le jour de l’Aïd.',
          })}
        </p>
      )}
    </div>
  );
}

const NOTHING_YET = { fasted: [], missed: [], juz: [], startOffset: 0 };
const toggled = (list: number[], n: number, on: boolean) => [...list.filter((x) => x !== n), ...(on ? [n] : [])];

type Progress = { fasted: number[]; missed: number[]; juz: number[] } | null | undefined;

function Tracker({ ramadan, progress, signedIn }: { ramadan: RamadanInfo; progress: Progress; signedIn: boolean }) {
  const tr = useText();
  // Show the tap at once, before the server answers: phones are often on slow data.
  const setDay = useMutation(api.ramadan.setDay).withOptimisticUpdate((store, { hijriYear, day, status }) => {
    const row = store.getQuery(api.ramadan.mine, { hijriYear }) ?? NOTHING_YET;
    store.setQuery(api.ramadan.mine, { hijriYear }, {
      ...row,
      fasted: toggled(row.fasted, day, status === 'fasted'),
      missed: toggled(row.missed, day, status === 'missed'),
    });
  });
  const setJuz = useMutation(api.ramadan.setJuz).withOptimisticUpdate((store, { hijriYear, juz, read }) => {
    const row = store.getQuery(api.ramadan.mine, { hijriYear }) ?? NOTHING_YET;
    store.setQuery(api.ramadan.mine, { hijriYear }, { ...row, juz: toggled(row.juz, juz, read) });
  });
  const { hijriYear } = ramadan;

  if (!signedIn) {
    return (
      <Section title={tr({ en: 'Your tracker', fr: 'Votre suivi' })}>
        <p className="text-sm">{tr({ en: 'Sign in to keep track of your fasts and your Quran reading.', fr: 'Connectez-vous pour suivre vos jeûnes et votre lecture du Coran.' })}</p>
        <Button asChild><Link to="/login">{tr({ en: 'Sign in', fr: 'Se connecter' })}</Link></Button>
      </Section>
    );
  }

  const run = (work: Promise<unknown>) =>
    work.catch(() => toast.error(tr({ en: 'Could not save. Please try again.', fr: 'Enregistrement impossible. Réessayez.' })));
  const { fasted = [], missed = [], juz = [] } = progress ?? {};
  const numbers = Array.from({ length: MAX_DAYS }, (_, i) => i + 1);
  const cell = 'h-11 rounded-md border text-sm font-medium disabled:opacity-40';
  const plain = 'border-border bg-background';

  return (
    <>
      <Section title={tr({ en: 'Your fasts', fr: 'Vos jeûnes' })}>
        <p className="text-sm text-muted-foreground">
          {tr({
            en: 'Tap once for fasted, twice for a day to make up later. Only you can see this.',
            fr: 'Touchez une fois pour un jour jeûné, deux fois pour un jour à rattraper. Vous seul le voyez.',
          })}
        </p>
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
          {numbers.map((day) => {
            const status = fasted.includes(day) ? 'fasted' : missed.includes(day) ? 'missed' : 'none';
            const label = {
              fasted: tr({ en: 'fasted', fr: 'jeûné' }),
              missed: tr({ en: 'to make up', fr: 'à rattraper' }),
              none: tr({ en: 'not marked', fr: 'non renseigné' }),
            }[status];
            return (
              <button
                key={day}
                type="button"
                disabled={progress === undefined || day > (ramadan.day ?? 0)}
                aria-label={`${tr({ en: 'Day', fr: 'Jour' })} ${day}, ${label}`}
                onClick={() => run(setDay({ hijriYear, day, status: status === 'none' ? 'fasted' : status === 'fasted' ? 'missed' : 'none' }))}
                className={`${cell} ${day === ramadan.day ? 'ring-2 ring-primary ring-offset-2 ring-offset-card' : ''} ${status === 'fasted' ? 'border-primary bg-primary text-primary-foreground' : status === 'missed' ? 'border-dashed border-destructive text-destructive' : plain}`}
              >
                {day}
              </button>
            );
          })}
        </div>
        <p className="text-sm" role="status">
          {tr({ en: `${fasted.length} fasted, ${missed.length} to make up.`, fr: `${fasted.length} jeûnés, ${missed.length} à rattraper.` })}
          {!ramadan.day && ` ${tr({ en: 'Opens on the first day.', fr: 'Ouvre le premier jour.' })}`}
        </p>
      </Section>

      <Section title={tr({ en: 'Your Quran reading', fr: 'Votre lecture du Coran' })}>
        <p className="text-sm text-muted-foreground">
          {tr({ en: 'One juz a day completes the Quran in the month.', fr: 'Un juz par jour, et le Coran est complet en un mois.' })}
        </p>
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
          {numbers.map((n) => {
            const read = juz.includes(n);
            return (
              <button
                key={n}
                type="button"
                disabled={progress === undefined}
                aria-label={`Juz ${n}`}
                aria-pressed={read}
                onClick={() => run(setJuz({ hijriYear, juz: n, read: !read }))}
                className={`${cell} ${read ? 'border-primary bg-primary text-primary-foreground' : plain}`}
              >
                {n}
              </button>
            );
          })}
        </div>
        <progress className="h-2 w-full accent-primary" max={30} value={juz.length} aria-label={tr({ en: 'Juz finished', fr: 'Juz terminés' })} />
        <p className="text-sm" role="status">{juz.length} / 30 · <Link to="/quran" className="underline">{tr({ en: 'Read now', fr: 'Lire maintenant' })}</Link></p>
      </Section>
    </>
  );
}

function Timetable({ ramadan, place, today }: { ramadan: RamadanInfo; place: Place; today: string }) {
  const tr = useText();
  const dates = useDates(place.timezone);
  const [showAll, setShowAll] = useState(false);
  const { start } = ramadan;
  const rows = useMemo(
    () => Array.from({ length: MAX_DAYS }, (_, i) => {
      const iso = addDays(start, i);
      return { day: i + 1, iso, ...fastingTimes(place, iso) };
    }),
    [start, place],
  );
  // One week from today; the whole month is one tap away.
  const from = Math.min(Math.max(0, rows.findIndex((row) => row.iso === today)), MAX_DAYS - WEEK);
  const visible = showAll ? rows : rows.slice(from, from + WEEK);
  const long = rows.some((r) => r.maghrib - r.fajr > 20 * HOUR || !Number.isFinite(r.fajr + r.maghrib));

  return (
    <Section title={tr({ en: 'Fasting times', fr: 'Horaires du jeûne' })}>
      <p className="text-sm text-muted-foreground">
        {tr({
          en: 'Stop eating at Fajr, break the fast at iftar. These times are calculated: when in doubt, follow your mosque.',
          fr: 'On arrête de manger au Fajr et on rompt le jeûne à l’iftar. Horaires calculés : en cas de doute, suivez votre mosquée.',
        })}
        {long && ` ${tr({ en: 'So far north or south, ask your mosque which times to follow.', fr: 'Si loin au nord ou au sud, demandez à votre mosquée quels horaires suivre.' })}`}
      </p>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-border text-left">
            <th scope="col" className="py-2">{tr({ en: 'Day', fr: 'Jour' })}</th>
            <th scope="col">{tr({ en: 'Date', fr: 'Date' })}</th>
            <th scope="col">{tr({ en: 'Fajr', fr: 'Fajr' })}</th>
            <th scope="col">Iftar</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((r) => (
            <tr key={r.day} aria-current={r.iso === today ? 'date' : undefined} className={`border-b border-border/50 ${r.iso === today ? 'bg-primary/10 font-semibold' : ''}`}>
              <td className="py-2 pl-1">{r.day}{r.day > ramadan.days && '*'}</td>
              <td>{dates.day(r.iso)}</td>
              <td>{Number.isFinite(r.fajr) ? dates.time(r.fajr) : '–'}</td>
              <td>{Number.isFinite(r.maghrib) ? dates.time(r.maghrib) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Button variant="outline" className="w-full" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
        {showAll ? tr({ en: 'Show one week', fr: 'Afficher une semaine' }) : tr({ en: 'Show the whole month', fr: 'Afficher tout le mois' })}
      </Button>
      {showAll && ramadan.days < MAX_DAYS && (
        <p className="text-xs text-muted-foreground">
          {tr({ en: '* Only if the moon is not seen and the month lasts 30 days.', fr: '* Seulement si la lune n’est pas vue et que le mois dure 30 jours.' })}
        </p>
      )}
    </Section>
  );
}

function Dua({ arabic, latin, meaning, source }: { arabic: string; latin: string; meaning: string; source: string }) {
  return (
    <figure className="space-y-2">
      <p lang="ar" dir="rtl" className="font-arabic text-2xl leading-loose">{arabic}</p>
      <p className="text-sm italic">{latin}</p>
      <p className="text-sm">{meaning}</p>
      <figcaption className="text-xs text-muted-foreground">{source}</figcaption>
    </figure>
  );
}
