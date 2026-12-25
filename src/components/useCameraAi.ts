import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CAMERA_AI_MODELS,
  CameraAiChat,
  CameraAiError,
  checkApiKey,
  loadApiKey,
  loadModel,
  storeApiKey,
  storeModel,
  type CameraAiModel,
} from '../studio/cameraAiClient';
import { applyPlan, describeForPlan } from '../studio/cameraPlan';
import type { CameraPose } from '../studio/types';
import type { CameraAnimationsStore } from './useCameraAnimations';

export interface ChatLine {
  id: number;
  from: 'user' | 'ai' | 'error';
  text: string;
  /** The answer changed or made a route. */
  changed?: boolean;
  /** Said when another model than the chosen one answered. */
  note?: string;
}

export type CameraAi = ReturnType<typeof useCameraAi>;

/** The chat with the AI about the open route. It stays while the other tabs are used. */
export function useCameraAi(
  store: CameraAnimationsStore,
  getView: () => CameraPose | null,
  getStudioNow: () => { circleShown: boolean; ceilingOn: boolean } | null,
  ritualOffset: { x: number; z: number },
) {
  const [apiKey, setApiKey] = useState(loadApiKey);
  const [model, setModelState] = useState<CameraAiModel>(loadModel);
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [busy, setBusy] = useState(false);
  const chatRef = useRef<CameraAiChat | null>(null);
  chatRef.current ??= new CameraAiChat();
  const abortRef = useRef<AbortController | null>(null);
  const lineId = useRef(0);
  const latest = useRef({ store, getView, getStudioNow, ritualOffset });
  latest.current = { store, getView, getStudioNow, ritualOffset };
  useEffect(() => () => abortRef.current?.abort(), []);

  const addLine = useCallback((line: Omit<ChatLine, 'id'>) => {
    lineId.current += 1;
    const id = lineId.current;
    setLines((prev) => [...prev, { ...line, id }]);
  }, []);

  /** Checks the key first; throws a CameraAiError when it does not work. */
  const connect = useCallback(
    async (key: string, remember: boolean) => {
      await checkApiKey(key, model);
      storeApiKey(key, remember);
      chatRef.current?.reset(); // a conversation belongs to the account it was held with
      setApiKey(key);
    },
    [model],
  );
  const disconnect = useCallback(() => {
    abortRef.current?.abort();
    storeApiKey('', false);
    chatRef.current?.reset();
    setApiKey('');
  }, []);
  const setModel = useCallback((next: CameraAiModel) => {
    storeModel(next);
    setModelState(next);
  }, []);
  const clear = useCallback(() => {
    abortRef.current?.abort();
    chatRef.current?.reset();
    setLines([]);
  }, []);

  /** True when the message was answered. */
  const send = useCallback(
    async (text: string): Promise<boolean> => {
      if (abortRef.current || !chatRef.current) return false;
      const abort = new AbortController();
      abortRef.current = abort;
      setBusy(true);
      addLine({ from: 'user', text });
      const { current: asked } = latest.current.store;
      const context = describeForPlan(
        asked,
        latest.current.getView(),
        latest.current.ritualOffset,
        latest.current.getStudioNow(),
      );
      try {
        const { reply, model: answeredBy } = await chatRef.current.send(text, context.description, {
          apiKey,
          model,
          signal: abort.signal,
        });
        if (abort.signal.aborted) return false;
        let changed = false;
        if (reply.plan) {
          const now = latest.current;
          // Another route may be open by now, and this one edited or deleted.
          const base = now.store.animations.find((a) => a.id === asked.id) ?? asked;
          const next = applyPlan(reply.plan, base, context.poses, now.ritualOffset);
          if (!next) throw new CameraAiError('うまく組み立てられませんでした。もう一度送ってください。');
          now.store.applyStep(next, 'AIの変更');
          changed = true;
        }
        addLine({
          from: 'ai',
          text: reply.message,
          changed,
          note:
            answeredBy === model
              ? undefined
              : `混雑か回数の上限のため、${CAMERA_AI_MODELS[answeredBy].replace(/（.*/, '')} が答えました`,
        });
        return true;
      } catch (error) {
        if (!abort.signal.aborted) {
          addLine({
            from: 'error',
            text:
              error instanceof CameraAiError
                ? error.message
                : 'うまく返事を受け取れませんでした。もう一度送ってください。',
          });
        }
        return false;
      } finally {
        abortRef.current = null;
        setBusy(false);
      }
    },
    [addLine, apiKey, model],
  );
  const cancel = useCallback(() => abortRef.current?.abort(), []);

  return { connected: apiKey !== '', model, setModel, connect, disconnect, lines, busy, send, cancel, clear };
}
