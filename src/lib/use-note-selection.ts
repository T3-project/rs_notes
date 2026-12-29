import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { Note } from '../types';

// Keep the editor on its current document while adding other rows to the batch.
export function useNoteSelection(notes: Note[], active: Note | undefined, open: (id: string) => void) {
  const [batch, setBatch] = useState<Set<string> | null>(null);
  const targets = useMemo(() => {
    if (batch && active && batch.has(active.id)) {
      const visible = notes.filter(note => batch.has(note.id) && !!note.deletedAt === !!active.deletedAt);
      if (visible.length > 1 && visible.includes(active)) return visible;
    }
    return active ? [active] : [];
  }, [active, batch, notes]);
  const ids = useMemo(() => new Set(targets.map(note => note.id)), [targets]);
  const multiple = targets.length > 1;
  const clear = useCallback(() => setBatch(null), []);

  // Editing a search result can remove it from the list. Never keep invisible
  // rows in a later selection, even if the same query matches them again.
  useEffect(() => {
    if (batch && (!multiple || ids.size !== batch.size)) setBatch(multiple ? ids : null);
  }, [batch, ids, multiple]);

  const select = (note: Note, event: MouseEvent) => {
    if (!active || !!active.deletedAt !== !!note.deletedAt || !(event.ctrlKey || event.metaKey || event.shiftKey) || !notes.includes(active)) {
      clear();
      open(note.id);
      return;
    }
    if (event.shiftKey) {
      const start = notes.indexOf(active);
      const end = notes.indexOf(note);
      const range = notes.slice(Math.min(start, end), Math.max(start, end) + 1);
      setBatch(new Set(range.map(item => item.id)));
      return;
    }
    const next = new Set(ids);
    if (!next.delete(note.id)) next.add(note.id);
    if (next.size && !next.has(active.id)) open([...next][0]);
    setBatch(next.size > 1 ? next : null);
  };

  const selectAll = () => {
    if (!notes.length) return;
    if (!active || !notes.includes(active)) open(notes[0].id);
    setBatch(new Set(notes.map(note => note.id)));
  };
  return { targets, ids, multiple, select, selectAll, clear };
}
