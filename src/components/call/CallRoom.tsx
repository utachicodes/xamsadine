import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAction, useMutation } from 'convex/react';
import { ConnectionState, Track, type Participant, type Room } from 'livekit-client';
import { LogOut, Mic, MicOff, MonitorUp, PhoneOff, UserX, Users, Video, VideoOff } from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { useText, type Text } from '@/components/teaching/labels';
import { useSubmit } from '@/components/teaching/useAction';
import { Button } from '@/components/ui/button';
import type { DeviceProblem, useCall } from './useCall';

const PROBLEMS: Record<DeviceProblem, Text> = {
  microphone: {
    en: 'Your microphone is not available. Allow it in your browser settings, or close other apps using it.',
    fr: 'Votre micro n’est pas disponible. Autorisez-le dans votre navigateur ou fermez les autres applications qui l’utilisent.',
  },
  camera: {
    en: 'Your camera is not available. Allow it in your browser settings, or close other apps using it.',
    fr: 'Votre caméra n’est pas disponible. Autorisez-la dans votre navigateur ou fermez les autres applications qui l’utilisent.',
  },
  screen: { en: 'Your screen could not be shared.', fr: 'Votre écran n’a pas pu être partagé.' },
};

const isHost = (p: Participant) => p.attributes.role === 'host';

function TrackView({ participant, source, muted }: { participant: Participant; source: Track.Source; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const publication = participant.getTrackPublication(source);
  const track = publication?.isMuted ? undefined : publication?.videoTrack;
  useEffect(() => {
    const element = ref.current;
    if (!track || !element) return;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return <video ref={ref} autoPlay playsInline muted={muted} className="h-full w-full object-contain" />;
}

function AudioOf({ participant, source }: { participant: Participant; source: Track.Source }) {
  const ref = useRef<HTMLAudioElement>(null);
  const track = participant.getTrackPublication(source)?.audioTrack;
  useEffect(() => {
    const element = ref.current;
    if (!track || !element) return;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return <audio ref={ref} autoPlay />;
}

const hasVideo = (p: Participant, source: Track.Source) => {
  const publication = p.getTrackPublication(source);
  return !!publication?.videoTrack && !publication.isMuted;
};

function Tile({ participant, large }: { participant: Participant; large?: boolean }) {
  const tr = useText();
  const name = participant.isLocal ? tr({ en: 'You', fr: 'Vous' }) : participant.name || '…';
  return (
    <figure
      className={`relative overflow-hidden rounded-xl bg-neutral-800 ${large ? 'min-h-0 flex-1' : 'h-28 w-40 shrink-0'} ${
        participant.isSpeaking ? 'ring-2 ring-emerald-400' : ''
      }`}
    >
      {hasVideo(participant, Track.Source.Camera) ? (
        <TrackView participant={participant} source={Track.Source.Camera} muted={participant.isLocal} />
      ) : (
        <div aria-hidden className="flex h-full items-center justify-center text-4xl font-semibold text-neutral-300">
          {(participant.name || '?').charAt(0).toUpperCase()}
        </div>
      )}
      <figcaption className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/70 px-2 py-0.5 text-xs">
        {!participant.isMicrophoneEnabled && <MicOff className="h-3 w-3" aria-label={tr({ en: 'Microphone off', fr: 'Micro coupé' })} />}
        {name}
      </figcaption>
    </figure>
  );
}

export function CallRoom({
  call,
  room,
  sessionId,
  title,
  host,
  camera,
}: {
  call: ReturnType<typeof useCall>;
  room: Room;
  sessionId: Id<'liveSessions'>;
  title: string;
  host: boolean;
  camera: boolean;
}) {
  const tr = useText();
  const end = useMutation(api.teaching.calls.end);
  const { busy, submit } = useSubmit();
  const [showPeople, setShowPeople] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const me = room.localParticipant;
  const others = [...room.remoteParticipants.values()];
  const everyone: Participant[] = [me, ...others];
  const presenter = everyone.find((p) => hasVideo(p, Track.Source.ScreenShare));
  // The teacher leads; in a one-to-one call each side sees the other.
  const main = (host ? others.length === 1 && others[0] : others.find(isHost)) || (host ? me : null);
  const strip = everyone.filter((p) => p !== main || presenter).filter((p) => p.isLocal || isHost(p) || p.isSpeaking || hasVideo(p, Track.Source.Camera) || everyone.length <= 6);
  const canShareScreen = host && !!navigator.mediaDevices?.getDisplayMedia;
  const reconnecting = room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting;

  // On <body>, above the app's own bars: they would cover the controls on phones.
  return createPortal(
    <div className="ph-no-capture fixed inset-0 z-[100] flex flex-col bg-neutral-950 pb-[env(safe-area-inset-bottom)] text-neutral-50">
      {others.map((p) => (
        <div key={p.identity} hidden>
          <AudioOf participant={p} source={Track.Source.Microphone} />
          <AudioOf participant={p} source={Track.Source.ScreenShareAudio} />
        </div>
      ))}

      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <h1 className="truncate text-sm font-semibold">{title}</h1>
        <button
          type="button"
          aria-expanded={showPeople}
          onClick={() => setShowPeople((v) => !v)}
          className="flex shrink-0 items-center gap-2 rounded-lg bg-neutral-800 px-3 py-2 text-sm"
        >
          <Users className="h-4 w-4" aria-hidden />
          {everyone.length}
          <span className="sr-only">{tr({ en: 'people in the call', fr: 'personnes dans l’appel' })}</span>
        </button>
      </header>

      <div aria-live="polite" className="space-y-2 px-4 text-sm">
        {reconnecting && <p className="rounded-lg bg-amber-900 p-2">{tr({ en: 'Connection lost. Reconnecting…', fr: 'Connexion perdue. Reconnexion…' })}</p>}
        {call.problem && <p className="rounded-lg bg-red-900 p-2">{tr(PROBLEMS[call.problem])}</p>}
        {!host && !others.some(isHost) && !reconnecting && (
          <p className="rounded-lg bg-neutral-800 p-2">{tr({ en: 'The teacher is not in the call right now.', fr: 'L’enseignant n’est pas dans l’appel pour le moment.' })}</p>
        )}
      </div>
      {!room.canPlaybackAudio && (
        <Button className="mx-4 mt-2" onClick={() => void room.startAudio()}>
          {tr({ en: 'Turn on the sound', fr: 'Activer le son' })}
        </Button>
      )}

      <main className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        {presenter ? (
          <div className="min-h-0 flex-1 overflow-hidden rounded-xl bg-neutral-900">
            <TrackView participant={presenter} source={Track.Source.ScreenShare} muted={presenter.isLocal} />
          </div>
        ) : (
          main && <Tile participant={main} large />
        )}
        <div className="flex gap-3 overflow-x-auto">
          {strip.map((p) => <Tile key={p.identity} participant={p} />)}
        </div>
      </main>

      {showPeople && <People people={everyone} host={host} sessionId={sessionId} />}

      <footer className="flex flex-wrap items-center justify-center gap-3 px-4 py-4">
        <Control
          on={me.isMicrophoneEnabled}
          onClick={() => void call.setMicrophone(!me.isMicrophoneEnabled)}
          label={me.isMicrophoneEnabled ? tr({ en: 'Turn microphone off', fr: 'Couper le micro' }) : tr({ en: 'Turn microphone on', fr: 'Activer le micro' })}
          icon={me.isMicrophoneEnabled ? Mic : MicOff}
        />
        {camera && (
          <Control
            on={me.isCameraEnabled}
            onClick={() => void call.setCamera(!me.isCameraEnabled)}
            label={me.isCameraEnabled ? tr({ en: 'Turn camera off', fr: 'Couper la caméra' }) : tr({ en: 'Turn camera on', fr: 'Activer la caméra' })}
            icon={me.isCameraEnabled ? Video : VideoOff}
          />
        )}
        {canShareScreen && (
          <Control
            on={me.isScreenShareEnabled}
            onClick={() => void call.setScreen(!me.isScreenShareEnabled)}
            label={me.isScreenShareEnabled ? tr({ en: 'Stop sharing', fr: 'Arrêter le partage' }) : tr({ en: 'Share screen', fr: 'Partager l’écran' })}
            icon={MonitorUp}
          />
        )}
        <Button variant="secondary" className="h-12 gap-2" onClick={call.leave}>
          <LogOut className="h-5 w-5" aria-hidden /> {tr({ en: 'Leave', fr: 'Quitter' })}
        </Button>
        {host &&
          (confirmEnd ? (
            <Button variant="destructive" className="h-12" disabled={busy} onClick={() => void submit(() => end({ sessionId }))}>
              {tr({ en: 'End for everyone?', fr: 'Terminer pour tous ?' })}
            </Button>
          ) : (
            <Button variant="destructive" className="h-12 gap-2" onClick={() => setConfirmEnd(true)}>
              <PhoneOff className="h-5 w-5" aria-hidden /> {tr({ en: 'End', fr: 'Terminer' })}
            </Button>
          ))}
      </footer>
    </div>,
    document.body,
  );
}

function Control({ on, onClick, label, icon: Icon }: { on: boolean; onClick: () => void; label: string; icon: typeof Mic }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-12 w-12 items-center justify-center rounded-full ${on ? 'bg-emerald-700' : 'bg-neutral-700'}`}
    >
      <Icon className="h-5 w-5" aria-hidden />
    </button>
  );
}

function People({ people, host, sessionId }: { people: Participant[]; host: boolean; sessionId: Id<'liveSessions'> }) {
  const tr = useText();
  const mute = useAction(api.teaching.calls.mute);
  const remove = useMutation(api.teaching.calls.remove);
  const { busy, submit } = useSubmit();
  const [removing, setRemoving] = useState<string | null>(null);
  return (
    <ul className="max-h-60 divide-y divide-neutral-800 overflow-y-auto border-t border-neutral-800 px-4">
      {people.map((p) => {
        const enrolmentId = p.identity as Id<'enrolments'>;
        return (
          <li key={p.identity} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span>
              {p.name} {p.isLocal && `(${tr({ en: 'you', fr: 'vous' })})`} {isHost(p) && `· ${tr({ en: 'teacher', fr: 'enseignant' })}`}
            </span>
            {host && !p.isLocal && (
              <span className="flex gap-2">
                {p.isMicrophoneEnabled && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void submit(() => mute({ sessionId, enrolmentId }))}>
                    {tr({ en: 'Mute', fr: 'Couper le micro' })}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => (removing === p.identity ? void submit(() => remove({ sessionId, enrolmentId })) : setRemoving(p.identity))}
                >
                  <UserX className="mr-1 h-4 w-4" aria-hidden />
                  {removing === p.identity ? tr({ en: 'Confirm', fr: 'Confirmer' }) : tr({ en: 'Remove', fr: 'Exclure' })}
                </Button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
