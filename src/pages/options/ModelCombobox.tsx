import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

export interface ModelComboboxProps {
  value: string;
  detectedModels: string[];
  recommendedModels: string[];
  placeholder: string;
  detectedGroupLabel: (n: number) => string;
  recommendedGroupLabel: string;
  useCustomLabel: (id: string) => string;
  onChange: (nextModel: string) => void;
}

export function ModelCombobox({
  value,
  detectedModels,
  recommendedModels,
  placeholder,
  detectedGroupLabel,
  recommendedGroupLabel,
  useCustomLabel,
  onChange,
}: ModelComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [activeIdx, setActiveIdx] = useState(-1);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [open]);

  const { filteredDetected, filteredRecommended, flatList } = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Show full list when input exactly matches current selected value so user can easily browse & switch
    const isFiltering = q.length > 0 && q !== value.trim().toLowerCase();
    const det = isFiltering ? detectedModels.filter((m) => m.toLowerCase().includes(q)) : detectedModels;
    // Once real models are fetched from the endpoint, hide static recommended presets so users never pick models the channel doesn't support
    const recBase = detectedModels.length > 0 ? [] : recommendedModels;
    const rec = isFiltering ? recBase.filter((m) => m.toLowerCase().includes(q)) : recBase;
    return {
      filteredDetected: det,
      filteredRecommended: rec,
      flatList: [...det, ...rec],
    };
  }, [query, value, detectedModels, recommendedModels]);

  const selectModel = (model: string) => {
    const clean = model.trim();
    setQuery(clean);
    onChange(clean);
    setOpen(false);
    setActiveIdx(-1);
  };

  const trimmedQuery = query.trim();
  const hasExactMatch = flatList.some((m) => m === trimmedQuery);

  return (
    <div class="relative" ref={wrapRef}>
      <div class="relative flex items-center">
        <input
          type="text"
          value={query}
          placeholder={placeholder}
          class="w-full text-xs pl-3 pr-8 py-2 rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:border-indigo-500"
          onFocus={() => setOpen(true)}
          onInput={(e) => {
            const next = (e.target as HTMLInputElement).value;
            setQuery(next);
            onChange(next);
            setOpen(true);
            setActiveIdx(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActiveIdx((i) => Math.min(flatList.length - 1, i + 1));
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIdx((i) => Math.max(0, i - 1));
              return;
            }
            if (e.key === 'Enter' && open) {
              e.preventDefault();
              if (activeIdx >= 0 && flatList[activeIdx]) {
                selectModel(flatList[activeIdx]);
              } else if (trimmedQuery) {
                selectModel(trimmedQuery);
              }
            }
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setOpen((v) => !v)}
          class="absolute right-1.5 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          aria-label="Toggle model list"
        >
          <svg viewBox="0 0 20 20" width="14" height="14" fill="currentColor">
            <path
              fill-rule="evenodd"
              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
              clip-rule="evenodd"
            />
          </svg>
        </button>
      </div>

      {open && (flatList.length > 0 || trimmedQuery.length > 0) && (
        <div class="absolute left-0 right-0 top-full mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg z-40 py-1">
          {trimmedQuery && !hasExactMatch && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => selectModel(trimmedQuery)}
              class="w-full text-left px-3 py-1.5 text-xs text-indigo-700 bg-indigo-50/60 hover:bg-indigo-100/70 font-medium cursor-pointer"
            >
              {useCustomLabel(trimmedQuery)}
            </button>
          )}

          {filteredDetected.length > 0 && (
            <div>
              <div class="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 bg-slate-50/80">
                {detectedGroupLabel(filteredDetected.length)}
              </div>
              {filteredDetected.map((m, idx) => {
                const selected = m === value;
                const highlighted = idx === activeIdx;
                return (
                  <button
                    key={`det_${m}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectModel(m)}
                    class={`w-full text-left px-3 py-1.5 text-xs font-mono flex items-center justify-between cursor-pointer ${
                      highlighted
                        ? 'bg-indigo-50 text-indigo-700'
                        : selected
                          ? 'bg-indigo-50/50 text-indigo-700 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span class="truncate">{m}</span>
                    {selected && <span class="text-indigo-600 ml-2 shrink-0">✓</span>}
                  </button>
                );
              })}
            </div>
          )}

          {filteredRecommended.length > 0 && (
            <div>
              <div class="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 bg-slate-50/80">
                {recommendedGroupLabel}
              </div>
              {filteredRecommended.map((m, idx) => {
                const flatPos = filteredDetected.length + idx;
                const selected = m === value;
                const highlighted = flatPos === activeIdx;
                return (
                  <button
                    key={`rec_${m}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectModel(m)}
                    class={`w-full text-left px-3 py-1.5 text-xs font-mono flex items-center justify-between cursor-pointer ${
                      highlighted
                        ? 'bg-indigo-50 text-indigo-700'
                        : selected
                          ? 'bg-indigo-50/50 text-indigo-700 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span class="truncate">{m}</span>
                    {selected && <span class="text-indigo-600 ml-2 shrink-0">✓</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
