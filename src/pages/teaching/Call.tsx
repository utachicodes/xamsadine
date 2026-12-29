import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAction, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { CallRoom } from '@/components/call/CallRoom';
import { callsSupported, useCall, type Phase } from '@/components/call/useCall';
import { useFormat, useText, type Text } from '@/components/teaching/labels';
import { ReportForm } from '@/components/teaching/ReportForm';
import { Check, Field, Loading, NativeSelect, Page, Section } from '@/components/teaching/ui';
import { useNow } from '@/components/teaching/useNow';
import { useSubmit } from '@/components/teaching/useAction';
import { Button } from '@/components/ui/button';

type Lobby = NonNullable<FunctionReturnType<typeof api.teaching.calls.lobby>>;

const LEFT: Record<Extract<Phase, { name: 'left' }>['why'], Text> = {
  you_left: { en: 'You left the call.', fr: 'Vous avez quitté l’appel.' },
  ended: { en: 'The call has ended.', fr: 'L’appel est terminé.' },
  removed: { en: 'You no longer have access to this call.', fr: 'Vous n’avez plus accès à cet appel.' },
  elsewhere: { en: 'You joined from another device, so this one was disconnected.', fr: 'Vous avez rejoint depuis un autre appareil : celui-ci a été déconnecté.' },
  lost: { en: 'The connection was lost. You can join again.', fr: 'La connexion a été perdue. Vous pouvez rejoindre à nouveau.' },
};

export default function Call() {
  const tr = useText();
  const { sessionId = '' } = useParams();
  const lobby = useQuery(api.teaching.calls.lobby, { sessionId });
  const call = useCall();

  // Stay in a running call even if the lobby closes: the server disconnects us.
  if (call.phase.name === 'connected' && call.room) {
    return (
      <CallRoom
        call={call}
        room={call.room}
        sessionId={sessionId as Id<'liveSessions'>}
        title={lobby?.kind === 'course' ? `${lobby.courseTitle} · ${lobby.title}` : tr({ en: 'Consultation', fr: 'Consultation' })}
        host={call.phase.role === 'host'}
        camera={call.phase.camera}
      />
    );
  }
  if (lobby === undefined) return <Page><Loading /></Page>;
  if (lobby === null) {
    return (
      <Page>
        {call.phase.name === 'left' && <p role="status">{tr(LEFT[call.phase.why])}</p>}
        <p>{tr({ en: 'This call is not available to your account.', fr: 'Cet appel n’est pas accessible avec votre compte.' })}</p>
        <Link to="/my-courses" className="underline">{tr({ en: 'My courses', fr: 'Mes cours' })}</Link>
      </Page>
    );
  }
  return <Waiting lobby={lobby} call={call} />;
}

function Waiting({ lobby, call }: { lobby: Lobby; call: ReturnType<typeof useCall> }) {
  const tr = useText();
  const format = useFormat();
  const now = useNow();
  const [params] = useSearchParams();
  const join = useAction(api.teaching.calls.join);
  const { busy, submit } = useSubmit();
  const consultation = lobby.kind === 'consultation';
  const [seat, setSeat] = useState(params.get('as') ?? '');
  const [microphone, setMicrophone] = useState(lobby.isHost || consultation);
  const [camera, setCamera] = useState(false);
  const { phase } = call;

  const chosen = lobby.seats.find((s) => s.enrolmentId === seat) ?? lobby.seats[0];
  const opensAt = lobby.isHost ? lobby.hostOpensAt : lobby.opensAt;
  const status: Text | null = !callsSupported()
    ? { en: 'This browser cannot make encrypted calls. Use a recent version of Chrome, Safari, Firefox or Edge.', fr: 'Ce navigateur ne permet pas les appels chiffrés. Utilisez une version récente de Chrome, Safari, Firefox ou Edge.' }
    : now > lobby.closesAt
      ? { en: 'This session is over.', fr: 'Cette séance est terminée.' }
      : now < opensAt
        ? { en: `The call opens on ${format.date(opensAt)}.`, fr: `L’appel ouvre le ${format.date(opensAt)}.` }
        : lobby.isHost
          ? null
          : !chosen
            ? { en: 'You no longer have access to this call.', fr: 'Vous n’avez plus accès à cet appel.' }
            : lobby.ended
              ? { en: 'The teacher has ended this call.', fr: 'L’enseignant a terminé cet appel.' }
              : !lobby.started
                ? { en: 'Waiting for the teacher. You can join as soon as they arrive.', fr: 'En attente de l’enseignant. Vous pourrez rejoindre dès son arrivée.' }
                : null;

  return (
    <Page>
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">
          {consultation ? tr({ en: 'Consultation', fr: 'Consultation' }) : `${lobby.courseTitle} · ${lobby.title}`}
        </h1>
        <p className="text-sm text-muted-foreground">{lobby.teacherName} · {format.date(lobby.startsAt)}</p>
      </header>

      {phase.name === 'left' && <p role="status" className="rounded-lg border border-border p-3">{tr(LEFT[phase.why])}</p>}

      {status ? (
        <p role="status" className="rounded-xl border border-border bg-card p-4">{tr(status)}</p>
      ) : (
        <Section title={tr({ en: 'Join', fr: 'Rejoindre' })}>
          {lobby.seats.length > 1 && (
            <Field label={tr({ en: 'Who is joining?', fr: 'Qui participe ?' })}>
              <NativeSelect value={chosen?.enrolmentId} onChange={(e) => setSeat(e.target.value)}>
                {lobby.seats.map((s) => <option key={s.enrolmentId} value={s.enrolmentId}>{s.name}</option>)}
              </NativeSelect>
            </Field>
          )}
          <Check checked={microphone} onChange={setMicrophone}>{tr({ en: 'Join with my microphone on', fr: 'Rejoindre avec le micro activé' })}</Check>
          {(lobby.isHost || consultation) && (
            <Check checked={camera} onChange={setCamera}>{tr({ en: 'Join with my camera on (uses more data)', fr: 'Rejoindre avec la caméra activée (consomme plus de données)' })}</Check>
          )}
          <Button
            className="w-full"
            disabled={busy || phase.name === 'connecting'}
            onClick={() =>
              void submit(() =>
                call.connect(
                  () => join({ sessionId: lobby.sessionId, enrolmentId: lobby.isHost ? undefined : chosen?.enrolmentId }),
                  { microphone, camera },
                ),
              )
            }
          >
            {phase.name === 'connecting'
              ? tr({ en: 'Connecting…', fr: 'Connexion…' })
              : lobby.isHost
                ? tr({ en: 'Start the call', fr: 'Démarrer l’appel' })
                : tr({ en: 'Join the call', fr: 'Rejoindre l’appel' })}
          </Button>
        </Section>
      )}

      <p className="text-xs text-muted-foreground">
        {tr({
          en: 'Audio and video are encrypted between participants, and XamSaDine does not record calls. No app can stop another person from recording their own screen, so share only what you need to.',
          fr: 'Le son et l’image sont chiffrés entre les participants, et XamSaDine n’enregistre pas les appels. Aucune application ne peut empêcher une autre personne d’enregistrer son écran : ne partagez que le nécessaire.',
        })}
        {!lobby.isHost && !consultation && ` ${tr({ en: 'In a class only the teacher is on camera.', fr: 'Pendant un cours, seul l’enseignant est filmé.' })}`}
      </p>
      {!lobby.isHost && <ReportForm targetType="scholar" targetId={lobby.scholarId} />}
    </Page>
  );
}
