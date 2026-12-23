import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, KeyRound, Play, Send, Settings2, Square, Timer, Undo2 } from 'lucide-react';
import { CAMERA_AI_MODELS, CameraAiError, type CameraAiModel } from '../studio/cameraAiClient';
import { PACE_LABELS, autoTimeAnimation, type CameraPace } from '../studio/cameraTiming';
import { ANIMATION_MAX_SEC, ANIMATION_MIN_SEC } from '../studio/cameraAnimation';
import { NumberField } from './CameraAnimationPanel';
import type { CameraAi, ChatLine } from './useCameraAi';
import type { CameraAnimationsStore } from './useCameraAnimations';

interface AiSectionProps {
  store: CameraAnimationsStore;
  ai: CameraAi;
  onPlayFromStart: () => void;
}

const FIELD =
  'w-full min-w-0 rounded-md border border-white/12 bg-[#0d1016] px-2 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#e5a93c]';
const SMALL_BUTTON =
  'flex items-center justify-center gap-1 rounded-md border border-white/10 bg-[#171b24] px-2 py-1.5 text-[11px] text-zinc-200 hover:border-white/25 hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed';

const EXAMPLES = [
  'ゆっくり回り込みながら被写体にズームする',
  '置いた地点を良い感じにつないで',
  '魔法陣が現れる瞬間に、勢いよく寄ってピタッと止まる',
];

/** Automatic timing, and the chat that writes camera work from words. */
export const CameraAiSection: React.FC<AiSectionProps> = ({ store, ai, onPlayFromStart }) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pace, setPace] = useState<CameraPace | 'total'>('normal');
  const [totalSec, setTotalSec] = useState(15);
  const canTime = store.current.keys.length > 1;
  return (
    <div className="space-y-4 border-t border-white/10 pt-3">
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-zinc-200">秒数を自動で決める</h3>
        <div className="flex gap-1.5">
          <select
            aria-label="秒数の決め方"
            value={pace}
            onChange={(e) => setPace(e.target.value as CameraPace | 'total')}
            className={FIELD}
          >
            {(Object.keys(PACE_LABELS) as CameraPace[]).map((id) => (
              <option key={id} value={id}>
                {PACE_LABELS[id]}
              </option>
            ))}
            <option value="total">長さを指定</option>
          </select>
          {pace === 'total' && (
            <NumberField
              label="動画全体の長さ"
              unit="秒"
              value={totalSec}
              min={ANIMATION_MIN_SEC}
              max={ANIMATION_MAX_SEC}
              onCommit={setTotalSec}
            />
          )}
          <button
            type="button"
            className={SMALL_BUTTON}
            disabled={!canTime}
            onClick={() => 
              store.applyStep(
                autoTimeAnimation(store.current, pace === 'total' ? { totalSec } : pace),
                '秒数の自動調整',
              )
            }
          >
            <Timer className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
            自動で決める
          </button>
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-400">
          {canTime
            ? pace === 'total'
              ? '動画がちょうどこの長さになるように、各区間へ見やすい割合で配ります。演出も一緒に動きます。'
              : '移動の距離や回る角度、寄りの強さから、見やすい秒数にします。演出も一緒に動きます。'
            : '通過点を2つ以上置くと使えます。'}
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200">AIに頼む</h3>
          {ai.connected && (
            <button
              type="button"
              aria-label="AIの設定"
              aria-expanded={settingsOpen}
              title="AIの設定"
              onClick={() => setSettingsOpen((o) => !o)}
              className="rounded p-1 text-zinc-400 hover:bg-white/8 hover:text-white cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        {!ai.connected ? <KeyForm ai={ai} /> : settingsOpen && <AiSettings ai={ai} />}
        <Chat ai={ai} onPlayFromStart={onPlayFromStart} />
      </div>

      {store.lastStep && (
        <button type="button" className={`${SMALL_BUTTON} w-full`} disabled={ai.busy} onClick={store.undoStep}>
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          {store.lastStep}を元に戻す
        </button>
      )}
    </div>
  );
};

const KeyForm: React.FC<{ ai: CameraAi }> = ({ ai }) => {
  const [key, setKey] = useState('');
  const [remember, setRemember] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setError(null);
    try {
      await ai.connect(key.trim(), remember);
    } catch (err) {
      setError(err instanceof CameraAiError ? err.message : '確認できませんでした。もう一度お試しください。');
      setChecking(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-white/8 bg-[#171b24] p-2.5">
      <p className="text-[11px] leading-relaxed text-zinc-300">
        会話にはGeminiのAPIキーを使います。
        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noreferrer"
          className="text-[#f3c46b] underline"
        >
          Google AI Studio
        </a>
        で作って貼り付けてください。無料枠で使えます。
      </p>
      <input
        type="password"
        aria-label="GeminiのAPIキー"
        autoComplete="off"
        placeholder="AIza..."
        value={key}
        onChange={(e) => setKey(e.target.value)}
        className={FIELD}
      />
      <label className="flex items-center gap-1.5 text-[11px] text-zinc-300">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        このブラウザに保存する（共用のパソコンでは外す）
      </label>
      {error && (
        <p role="alert" className="text-[11px] leading-relaxed text-rose-300">
          {error}
        </p>
      )}
      <button type="submit" className={`${SMALL_BUTTON} w-full`} disabled={checking || key.trim() === ''}>
        <KeyRound className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
        {checking ? '確認しています…' : 'つなぐ'}
      </button>
      <p className="text-[10px] leading-relaxed text-zinc-500">
        キーはこのブラウザだけに保存され、送り先はGoogleだけです。無料枠では、送った文章とルートの設定がGoogleのサービス改善に使われます。
      </p>
    </form>
  );
};

const AiSettings: React.FC<{ ai: CameraAi }> = ({ ai }) => (
  <div className="space-y-2 rounded-lg border border-white/8 bg-[#171b24] p-2.5">
    <select
      aria-label="AIのモデル"
      value={ai.model}
      onChange={(e) => ai.setModel(e.target.value as CameraAiModel)}
      className={FIELD}
    >
      {(Object.keys(CAMERA_AI_MODELS) as CameraAiModel[]).map((id) => (
        <option key={id} value={id}>
          {CAMERA_AI_MODELS[id]}
        </option>
      ))}
    </select>
    <div className="grid grid-cols-2 gap-1.5">
      <button type="button" className={SMALL_BUTTON} onClick={ai.clear}>
        会話を最初から
      </button>
      <button type="button" className={SMALL_BUTTON} onClick={ai.disconnect}>
        APIキーを消す
      </button>
    </div>
  </div>
);

const SPEAKERS: Record<ChatLine['from'], string> = { user: '自分', ai: 'Gemini', error: 'エラー' };
const conversationText = (lines: ChatLine[]) =>
  lines
    .map((l) => `${SPEAKERS[l.from]}：${l.text}${l.note ? `\n（${l.note}）` : ''}`)
    .join('\n\n');

/** Copies `text`; says so on the button for a moment. */
const CopyButton: React.FC<{ text: string; label: string; showLabel?: boolean }> = ({
  text,
  label,
  showLabel = false,
}) => {
  const [result, setResult] = useState<'done' | 'failed' | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 1800);
    return () => window.clearTimeout(timer);
  }, [result]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult('done');
    } catch {
      setResult('failed');
    }
  };
  const said = result === 'done' ? 'コピーしました' : result === 'failed' ? 'コピーできませんでした' : label;
  return (
    <button
      type="button"
      aria-label={said}
      title={said}
      onClick={() => void copy()}
      className={
        showLabel
          ? SMALL_BUTTON
          : 'shrink-0 rounded p-1 text-zinc-500 hover:bg-white/8 hover:text-white cursor-pointer'
      }
    >
      {result === 'done' ? (
        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
      ) : (
        <Copy className={`h-3.5 w-3.5 ${result === 'failed' ? 'text-rose-300' : ''}`} aria-hidden="true" />
      )}
      {showLabel && said}
    </button>
  );
};

const Chat: React.FC<{ ai: CameraAi; onPlayFromStart: () => void }> = ({ ai, onPlayFromStart }) => {
  const { lines, busy, connected } = ai;
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines.length, busy]);
  const lastChange = lines.filter((l) => l.changed).at(-1)?.id;

  const send = async () => {
    const message = text.trim();
    if (!message || busy || !connected) return;
    setText('');
    if (!(await ai.send(message))) setText((now) => now || message); // to try again
  };

  return (
    <div className="space-y-2">
      {(lines.length > 0 || busy) && (
        <div
          ref={logRef}
          role="log"
          aria-label="AIとの会話"
          className="max-h-80 space-y-2 overflow-y-auto rounded-lg border border-white/8 bg-[#0d1016] p-2"
        >
          {lines.map((l) => (
            <div key={l.id} className={`flex items-end gap-0.5 ${l.from === 'user' ? 'flex-row-reverse' : ''}`}>
              <div
                className={`w-fit min-w-0 max-w-[90%] select-text whitespace-pre-wrap break-words rounded-lg px-2.5 py-1.5 text-xs leading-relaxed ${
                  l.from === 'user'
                    ? 'bg-[#e5a93c]/20 text-[#ffe2ab]'
                    : l.from === 'error'
                      ? 'bg-rose-500/15 text-rose-200'
                      : 'bg-[#1d222d] text-zinc-100'
                }`}
              >
                {l.text}
                {l.note && <p className="mt-1 text-[10px] text-zinc-400">{l.note}</p>}
                {l.id === lastChange && (
                  <button type="button" className={`${SMALL_BUTTON} mt-1.5`} onClick={onPlayFromStart}>
                    <Play className="h-3 w-3 text-[#e5a93c]" aria-hidden="true" />
                    最初から再生
                  </button>
                )}
              </div>
              <CopyButton text={l.text} label="この発言をコピー" />
            </div>
          ))}
          {busy && (
            <p role="status" className="animate-pulse px-1 text-xs text-zinc-400">
              カメラワークを考えています…
            </p>
          )}
        </div>
      )}
      {lines.length > 0 && (
        <div className="flex justify-end">
          <CopyButton text={conversationText(lines)} label="会話をすべてコピー" showLabel />
        </div>
      )}
      {lines.length === 0 && (
        <div className="flex flex-col items-start gap-1">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setText(example)}
              className="rounded-full border border-white/10 px-2.5 py-1 text-left text-[11px] text-zinc-300 hover:border-white/25 hover:text-white cursor-pointer"
            >
              {example}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <textarea
          aria-label="AIへの指示"
          rows={2}
          maxLength={2000}
          value={text}
          placeholder="例：2番目の地点までを、もっとゆっくり"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter while choosing kanji belongs to the input method.
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            void send();
          }}
          className={`${FIELD} resize-none leading-relaxed`}
        />
        <button
          type="button"
          aria-label={busy ? '止める' : '送る'}
          title={busy ? '止める' : connected ? '送る（Enter）' : '先にAPIキーでつないでください'}
          disabled={!busy && (!connected || text.trim() === '')}
          onClick={() => (busy ? ai.cancel() : void send())}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#e5a93c] text-zinc-950 hover:bg-[#eeb955] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          {busy ? <Square className="h-3.5 w-3.5" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
};
