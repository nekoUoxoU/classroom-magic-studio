interface StyleListProps<Id extends string> {
  /** Prefix of the button ids. */
  name: string;
  label: string;
  order: readonly Id[];
  styles: Record<Id, { labelJa: string; description: string }>;
  selected: Id;
  /** Top and bottom colour of the swatch. */
  swatchOf: (id: Id) => [string, string];
  onSelect: (id: Id) => void;
}

/** One of several moods of a time of day (夕方の雰囲気, 深夜の雰囲気). */
export function StyleList<Id extends string>({ name, label, order, styles, selected, swatchOf, onSelect }: StyleListProps<Id>) {
  return (
    <div className="grid gap-1.5" role="radiogroup" aria-label={label}>
      {order.map((id) => {
        const [top, bottom] = swatchOf(id);
        const active = selected === id;
        return (
          <button
            key={id}
            id={`${name}-style-${id}`}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onSelect(id)}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
              active
                ? 'bg-[#e5a93c]/16 border-[#e5a93c] text-white'
                : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <span
              className="w-5 h-5 rounded-md border border-white/20 shrink-0"
              style={{ background: `linear-gradient(180deg, ${top} 0%, ${bottom} 100%)` }}
            />
            <span>
              <span className="block text-xs font-semibold">{styles[id].labelJa}</span>
              <span className="block text-[11px] text-zinc-400">{styles[id].description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
