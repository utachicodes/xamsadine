import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DisconnectReason,
  ExternalE2EEKeyProvider,
  isE2EESupported,
  Room,
  RoomEvent,
  VideoPresets,
} from 'livekit-client';
import E2EEWorker from 'livekit-client/e2ee-worker?worker';

export type Ticket = { url: string; token: string; mediaKey: string; role: 'host' | 'learner'; camera: boolean };

export type Phase =
  | { name: 'idle' }
  | { name: 'connecting' }
  | { name: 'connected'; role: Ticket['role']; camera: boolean }
  | { name: 'left'; why: 'you_left' | 'ended' | 'removed' | 'elsewhere' | 'lost' };

export type DeviceProblem = 'microphone' | 'camera' | 'screen';

export const callsSupported = () => isE2EESupported() && !!navigator.mediaDevices?.getUserMedia;

const LEFT_BECAUSE: Partial<Record<DisconnectReason, Extract<Phase, { name: 'left' }>['why']>> = {
  [DisconnectReason.CLIENT_INITIATED]: 'you_left',
  [DisconnectReason.ROOM_DELETED]: 'ended',
  [DisconnectReason.ROOM_CLOSED]: 'ended',
  [DisconnectReason.PARTICIPANT_REMOVED]: 'removed',
  [DisconnectReason.DUPLICATE_IDENTITY]: 'elsewhere',
};

/** Events after which the screen must be drawn again. */
const REDRAW = [
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed,
  RoomEvent.TrackMuted,
  RoomEvent.TrackUnmuted,
  RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished,
  RoomEvent.ActiveSpeakersChanged,
  RoomEvent.ConnectionStateChanged,
  RoomEvent.AudioPlaybackStatusChanged,
  RoomEvent.ConnectionQualityChanged,
] as const;

/** One encrypted call: connects, tracks its state and always cleans up. */
export function useCall() {
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [room, setRoom] = useState<Room | null>(null);
  const [problem, setProblem] = useState<DeviceProblem | null>(null);
  const [, redraw] = useState(0);
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup.current?.(), []);

  const device = useCallback(async (kind: DeviceProblem, change: () => Promise<unknown>) => {
    try {
      await change();
      setProblem((p) => (p === kind ? null : p));
    } catch (error) {
      // Closing the screen picker is a choice, not a problem.
      if (kind === 'screen' && (error as Error).name === 'NotAllowedError') return;
      setProblem(kind);
    }
  }, []);

  const connect = useCallback(
    async (getTicket: () => Promise<Ticket>, start: { microphone: boolean; camera: boolean }) => {
      cleanup.current?.();
      setProblem(null);
      setPhase({ name: 'connecting' });

      const worker = new E2EEWorker();
      const keyProvider = new ExternalE2EEKeyProvider();
      const next = new Room({
        encryption: { keyProvider, worker },
        // Send and receive only what is on screen: many learners pay per megabyte.
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: { resolution: VideoPresets.h540.resolution },
      });
      let stopped = false;
      const stop = () => {
        if (stopped) return;
        stopped = true;
        next.removeAllListeners();
        void next.disconnect().finally(() => worker.terminate());
        if (cleanup.current === stop) cleanup.current = null;
      };
      cleanup.current = stop;

      for (const event of REDRAW) next.on(event, () => redraw((n) => n + 1));
      next.on(RoomEvent.Disconnected, (reason) => {
        setPhase({ name: 'left', why: (reason !== undefined && LEFT_BECAUSE[reason]) || 'lost' });
        setRoom(null);
        stop();
      });

      try {
        const ticket = await getTicket();
        if (stopped) return;
        await keyProvider.setKey(ticket.mediaKey);
        await next.setE2EEEnabled(true);
        await next.connect(ticket.url, ticket.token);
        if (stopped) return;
        setRoom(next);
        setPhase({ name: 'connected', role: ticket.role, camera: ticket.camera });
        if (start.microphone) await device('microphone', () => next.localParticipant.setMicrophoneEnabled(true));
        if (start.camera && ticket.camera) await device('camera', () => next.localParticipant.setCameraEnabled(true));
      } catch (error) {
        if (stopped) return;
        stop();
        setRoom(null);
        setPhase({ name: 'idle' });
        throw error;
      }
    },
    [device],
  );

  return {
    phase,
    room,
    problem,
    connect,
    leave: () => void room?.disconnect(),
    setMicrophone: (on: boolean) => device('microphone', async () => room?.localParticipant.setMicrophoneEnabled(on)),
    setCamera: (on: boolean) => device('camera', async () => room?.localParticipant.setCameraEnabled(on)),
    setScreen: (on: boolean) => device('screen', async () => room?.localParticipant.setScreenShareEnabled(on, { audio: true })),
  };
}
