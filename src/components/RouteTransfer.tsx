import React, { useState } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { routesFromText, routesToText } from '../studio/cameraAnimation';
import { CopyButton, SMALL_BUTTON } from './panelControls';
import type { CameraAnimationsStore } from './useCameraAnimations';

/** Takes camera routes out of this browser as text, and reads such a text in. */
export const RouteTransfer: React.FC<{ store: CameraAnimationsStore }> = ({ store }) => {
  const { animations, current } = store;
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [added, setAdded] = useState<{ id: string; message: string } | null>(null);

  const read = (value: string) => {
    const routes = routesFromText(value);
    if (routes.length === 0) {
      setText(value);
      return;
    }
    store.addAll(routes);
    setAdded({
      id: routes[0].id,
      message:
        routes.length === 1
          ? `「${routes[0].name}」を追加しました。`
          : `${routes.length}本のルートを追加しました。`,
    });
    setPasting(false);
    setText('');
  };

  const withKeys = animations.filter((a) => a.keys.length > 0);
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-1.5">
        {current.keys.length > 0 ? (
          <CopyButton text={routesToText([current])} label="軌道をコピー" showLabel />
        ) : (
          <button type="button" className={SMALL_BUTTON} disabled title="通過点を置くとコピーできます">
            軌道をコピー
          </button>
        )}
        <button
          type="button"
          className={SMALL_BUTTON}
          aria-expanded={pasting}
          onClick={() => {
            setPasting(!pasting);
            setText('');
            setAdded(null);
          }}
        >
          <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
          貼り付けて読み込む
        </button>
        {withKeys.length > 1 && (
          <div className="col-span-2 grid">
            <CopyButton
              text={routesToText(withKeys)}
              label={`全ルートをまとめてコピー（${withKeys.length}本）`}
              showLabel
            />
          </div>
        )}
      </div>
      {pasting && (
        <textarea
          autoFocus
          aria-label="コピーした軌道の文字"
          rows={3}
          value={text}
          placeholder="ここに貼り付けると、新しいルートとして追加されます（Ctrl+V）"
          onChange={(e) => read(e.target.value)}
          className="block w-full resize-none rounded-md border border-white/12 bg-[#0d1016] px-2 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#e5a93c] focus:outline-none"
        />
      )}
      <p role="status" className="text-[11px] leading-relaxed text-zinc-400 empty:hidden">
        {pasting && text.trim()
          ? '軌道を読み取れませんでした。「軌道をコピー」の文字を、最初から最後まで貼り付けてください。'
          : added && current.id === added.id && added.message}
      </p>
    </div>
  );
};
