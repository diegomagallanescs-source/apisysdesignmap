import { useEffect, useMemo, useState } from 'react';
import { FileCode2, Folder, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { CodeFile, CodeRef } from '../data/types';
import { Code, lineRange } from './Code';

/** Width of the dock, shared with the camera so the active component stays visible. */
export const dockWidth = (vw: number) => Math.round(Math.max(340, Math.min(520, vw * 0.33)));

interface Row {
  key: string;
  name: string;
  depth: number;
  file?: CodeFile;
}

/** Flatten file paths into folder and file rows, keeping the order the files are listed in. */
function tree(files: CodeFile[]): Row[] {
  interface Dir {
    dirs: Map<string, Dir>;
    files: CodeFile[];
  }
  const dir = (): Dir => ({ dirs: new Map(), files: [] });
  const root = dir();
  for (const f of files) {
    let at = root;
    for (const part of f.path.split('/').slice(0, -1)) {
      if (!at.dirs.has(part)) at.dirs.set(part, dir());
      at = at.dirs.get(part)!;
    }
    at.files.push(f);
  }
  const rows: Row[] = [];
  const walk = (d: Dir, depth: number, prefix: string) => {
    for (const f of d.files) rows.push({ key: f.path, name: f.path.split('/').pop()!, depth, file: f });
    for (const [name, child] of d.dirs) {
      rows.push({ key: `${prefix}${name}/`, name: `${name}/`, depth, file: undefined });
      walk(child, depth + 1, `${prefix}${name}/`);
    }
  };
  walk(root, 0, '');
  return rows;
}

interface Props {
  files: CodeFile[];
  /** what the current step or selected component points at */
  target?: CodeRef;
  open: boolean;
  width: number;
  onToggle: () => void;
}

export function CodeDock({ files, target, open, width, onToggle }: Props) {
  const rows = useMemo(() => tree(files), [files]);
  const [picked, setPicked] = useState<string>();
  // moving to another step drops the file the user opened by hand
  useEffect(() => setPicked(undefined), [target]);

  if (!open) {
    return (
      <button
        onClick={onToggle}
        className="absolute left-3 top-3 z-10 flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-[13px] font-medium shadow-lg hover:border-accent"
      >
        <PanelLeftOpen size={15} /> Code
      </button>
    );
  }

  // with nothing to point at, show the main file
  const file = files.find((f) => f.path === (picked ?? target?.file)) ?? files.find((f) => f.tag === 'entry point') ?? files[0];
  const mark = file.path === target?.file ? lineRange(file.source, target.from, target.to) : undefined;

  return (
    <aside
      style={{ width }}
      className="absolute bottom-3 left-3 top-3 z-10 flex max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-line bg-panel/95 shadow-2xl backdrop-blur"
    >
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-mute">Sample project</span>
        <button onClick={onToggle} title="Hide code" className="ml-auto grid h-7 w-7 place-items-center rounded-lg text-mute hover:bg-soft hover:text-ink">
          <PanelLeftClose size={15} />
        </button>
      </div>

      <div className="rl-scroll max-h-[34%] shrink-0 overflow-y-auto border-b border-line py-1">
        {rows.map((r) => {
          const on = r.file?.path === file.path;
          const pad = { paddingLeft: 12 + r.depth * 14 };
          return r.file ? (
            <button
              key={r.key}
              style={pad}
              onClick={() => setPicked(r.file!.path)}
              ref={on ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              className={`mono flex w-full items-center gap-1.5 py-[3px] pr-3 text-left text-[11.5px] ${on ? 'bg-accent/15 font-semibold text-accent' : 'text-ink hover:bg-soft'}`}
            >
              <FileCode2 size={12} className="shrink-0" />
              <span className="truncate">{r.name}</span>
              {r.file.tag && <span className="ml-auto shrink-0 rounded bg-amber-500/15 px-1.5 text-[9.5px] font-bold uppercase text-amber-600 dark:text-amber-300">{r.file.tag}</span>}
            </button>
          ) : (
            <div key={r.key} style={pad} className="mono flex items-center gap-1.5 py-[3px] text-[11.5px] text-mute">
              <Folder size={12} className="shrink-0" />
              {r.name}
            </div>
          );
        })}
      </div>

      <div className="mono truncate border-b border-line bg-soft px-3 py-1.5 text-[11px] text-ink">{file.path}</div>
      <Code source={file.source} marks={mark ? [mark] : []} className="min-h-0 flex-1" />
    </aside>
  );
}
