import { useCallback, useEffect, useRef, useState } from 'react';
import { BatchEdit, editImport } from './api';
import { ImportBatch } from './types';
import { apiErrorMessage } from '../../components/InvoiceForm/constants';

export type SaveState = 'saved' | 'saving' | 'error';

// Two edits of the same row or order: the later fields win
const merge = (a: BatchEdit, b: BatchEdit): BatchEdit => {
  const byId = <T extends Record<string, unknown>>(list: T[] = [], more: T[] = [], id: string) => {
    const out = new Map<unknown, T>();
    [...list, ...more].forEach((item) => out.set(item[id], { ...(out.get(item[id]) || {}), ...item }));
    return Array.from(out.values());
  };
  return {
    rows: byId(a.rows, b.rows, '_id') as BatchEdit['rows'],
    groups: byId(a.groups, b.groups, 'key') as BatchEdit['groups'],
    addRows: [...(a.addRows || []), ...(b.addRows || [])],
    removeRowIds: [...(a.removeRowIds || []), ...(b.removeRowIds || [])],
    settings: { ...(a.settings || {}), ...(b.settings || {}) },
  };
};

// Every review edit is saved on the server a moment after it is made, one request at a time, so
// leaving the page never loses work. The page shows the batch the server answers with.
export const useAutosave = (id: string, onSaved: (batch: ImportBatch) => void, onError: (message: string) => void, delayMs = 500) => {
  const [state, setState] = useState<SaveState>('saved');
  const pending = useRef<BatchEdit | null>(null);
  const timer = useRef<any>(null);
  const running = useRef(false);

  const flush = useCallback(async () => {
    if (running.current || !pending.current) return;
    running.current = true;
    const edit = pending.current;
    pending.current = null;
    setState('saving');
    try {
      const batch = await editImport(id, edit);
      // Newer edits waiting: show this answer only once they are saved too
      if (!pending.current) onSaved(batch);
      setState(pending.current ? 'saving' : 'saved');
    } catch (error) {
      setState('error');
      onError(apiErrorMessage(error, 'لم يُحفظ التعديل'));
    } finally {
      running.current = false;
      if (pending.current) flush();
    }
  }, [id, onSaved, onError]);

  const queue = useCallback((edit: BatchEdit, now = false) => {
    pending.current = pending.current ? merge(pending.current, edit) : edit;
    setState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, now ? 0 : delayMs);
  }, [flush, delayMs]);

  // Leaving the page sends what is waiting at once
  useEffect(() => () => { clearTimeout(timer.current); flush(); }, [flush]);

  return { queue, state };
};
