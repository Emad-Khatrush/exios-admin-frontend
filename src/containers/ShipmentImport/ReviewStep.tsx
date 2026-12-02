import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Tooltip } from '@mui/material';
import { Check, CircleAlert, CloudCheck, CloudUpload, Ban } from 'lucide-react';
import moment from 'moment';
import { useOffices } from '../../utils/useOffices';
import { apiErrorMessage } from '../../components/InvoiceForm/constants';
import { deleteImport, deleteRowImage, getImport, PhotoTarget, startCreate, uploadRowImages } from './api';
import { useNavigate } from 'react-router-dom';
import { useAutosave } from './useAutosave';
import GroupDetail from './GroupDetail';
import { activeRows, canCreate, counters, groupState, GroupState, nextToReview, rowsOf } from './reviewRules';
import { ImportBatch } from './types';

const METHOD = { air: 'جوي', sea: 'بحري', unknown: 'غير معروف' } as const;
const STATE_LABEL: Record<GroupState, string> = { 'needs-decision': 'تحتاج قرار', ready: 'للمراجعة', reviewed: 'تمت المراجعة', created: 'أُنشئت', ignored: 'متجاهلة' };
// Orders needing a decision first, then those to review, then the rest
const ORDER: Record<GroupState, number> = { 'needs-decision': 0, ready: 1, reviewed: 2, created: 3, ignored: 4 };

type Props = { batch: ImportBatch, setBatch: (batch: ImportBatch) => void, toast: (type: 'success' | 'error', text: string) => void, onCreated: () => void };

// Typing in a field, or the photo viewer open: the list's keys are left alone
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (!!target.closest('.MuiDialog-root') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable || !!target.closest('[role="listbox"]'));

// Step 2: every order of the batch in a list, the chosen one beside it. Arrows move, Enter marks
// it reviewed and moves to the next. Nothing is created before every order is reviewed.
const ReviewStep = ({ batch, setBatch, toast, onCreated }: Props) => {
  const offices = useOffices().map((o) => ({ code: o.code, name: o.name || o.code }));
  // A save that failed: show the batch as the server has it again, fields included (remounted)
  const [resets, setResets] = useState(0);
  const onError = useCallback((text: string) => {
    toast('error', `${text}. أُعيد تحميل الدفعة كما هي محفوظة`);
    getImport(batch._id).then((fresh) => { setBatch(fresh); setResets((n) => n + 1); }).catch(() => {});
  }, [toast, batch._id, setBatch]);
  const { queue, state: saveState } = useAutosave(batch._id, setBatch, onError);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const anyCreated = batch.groups.some((g) => g.orderObjectId);
  const removeBatch = async () => {
    if (!window.confirm('حذف هذه الدفعة كاملة مع كل صورها؟ لا يمكن التراجع.')) return;
    try { await deleteImport(batch._id); navigate('/shipment-import'); } catch (e) { toast('error', apiErrorMessage(e)); }
  };

  const groups = useMemo(() => [...batch.groups].sort((a, b) => ORDER[groupState(a, batch.rows)] - ORDER[groupState(b, batch.rows)] || a.date.localeCompare(b.date) || a.customerId.localeCompare(b.customerId)), [batch]);
  const [selectedKey, setSelectedKey] = useState(groups[0]?.key || '');
  const [followRow, setFollowRow] = useState<string | null>(null);
  // A changed customer, date or method moves the row to another order: follow it there
  useEffect(() => {
    if (batch.groups.some((g) => g.key === selectedKey)) return;
    const moved = followRow && batch.groups.find((g) => g.rowIds.includes(followRow));
    setSelectedKey(moved ? moved.key : groups[0]?.key || '');
  }, [batch, selectedKey, followRow, groups]);
  const selected = batch.groups.find((g) => g.key === selectedKey);

  const count = counters(batch);
  const gate = canCreate(batch);

  const markReviewed = useCallback(() => {
    // Only once every edit is saved, and only the order as the reviewer sees it (the server checks the hash)
    if (!selected || saveState !== 'saved' || groupState(selected, batch.rows) !== 'ready') return;
    queue({ groups: [{ key: selected.key, reviewed: true, hash: selected.reviewedHash }] }, true);
    const next = nextToReview(batch, selected.key);
    if (next) setSelectedKey(next);
  }, [selected, batch, queue, saveState]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      const index = groups.findIndex((g) => g.key === selectedKey);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const next = groups[Math.min(Math.max(index + (event.key === 'ArrowDown' ? 1 : -1), 0), groups.length - 1)];
        if (next) setSelectedKey(next.key);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        markReviewed();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [groups, selectedKey, markReviewed]);

  const upload = async (target: PhotoTarget, files: File[]) => {
    try { setBatch(await uploadRowImages(batch._id, target, files)); } catch (e) { toast('error', apiErrorMessage(e)); }
  };
  const removeImage = async (target: PhotoTarget, path: string) => {
    try { setBatch(await deleteRowImage(batch._id, target, path)); } catch (e) { toast('error', apiErrorMessage(e)); }
  };

  const create = async () => {
    if (!window.confirm(`إنشاء ${count.total} طلبية الآن؟ لا يمكن تعديل الدفعة بعدها إلا من صفحة كل فاتورة.`)) return;
    setCreating(true);
    try {
      await startCreate(batch._id);
      onCreated();
    } catch (e) {
      toast('error', apiErrorMessage(e));
      setCreating(false);
    }
  };

  return (
    <div className="si-review">
      <header className="si-head">
        <div>
          <h1>مراجعة الدفعة</h1>
          <p className="si-muted">{batch.fileName} · {batch.settings.country} · {moment(batch.createdAt).format('DD-MM-YYYY HH:mm')}</p>
        </div>
        <div className="si-head__actions">
          {!anyCreated && <Button color="error" onClick={removeBatch}>حذف الدفعة</Button>}
          <span className={`si-save is-${saveState}`} role="status">
            {saveState === 'saving' ? <><CloudUpload size={15} aria-hidden /> جارٍ الحفظ</> : saveState === 'error' ? <><CircleAlert size={15} aria-hidden /> لم يُحفظ</> : <><CloudCheck size={15} aria-hidden /> محفوظ</>}
          </span>
          <Tooltip title={gate.ok ? '' : gate.reasons.join('، ')}>
            <span><Button variant="contained" disabled={!gate.ok || creating || saveState !== 'saved'} onClick={create}>{creating ? 'جارٍ البدء…' : `إنشاء ${count.total} طلبية`}</Button></span>
          </Tooltip>
        </div>
      </header>

      <div className="si-counters" role="list">
        <span role="listitem" className="si-count is-ok">تمت مراجعة <b>{count.reviewed}</b> من <b>{count.total}</b></span>
        {!!count.needsDecision && <span role="listitem" className="si-count is-bad">تحتاج قرار <b>{count.needsDecision}</b></span>}
        {!!count.noImages && <span role="listitem" className="si-count is-warn">طرود بدون صور <b>{count.noImages}</b></span>}
        {!!count.waiting && <span role="listitem" className="si-count is-info">طرود منتظرة <b>{count.waiting}</b></span>}
        {!!count.duplicates && <span role="listitem" className="si-count">مكرر يُتجاهل <b>{count.duplicates}</b></span>}
        {!!count.blocked && <span role="listitem" className="si-count is-bad">ممنوع من الشحن <b>{count.blocked}</b></span>}
        {!!count.unknown && <span role="listitem" className="si-count is-warn">مجهول <b>{count.unknown}</b></span>}
      </div>

      {batch.groups.some((g) => g.error) && <Alert severity="warning">بعض الطلبيات لم تُنشأ بسبب خطأ، راجعها ثم اضغط إنشاء مرة أخرى. الطلبيات التي أُنشئت لن تُنشأ مرتين.</Alert>}

      <div className="si-split">
        <nav className="si-list" aria-label="طلبيات الدفعة">
          {groups.map((group) => {
            const state = groupState(group, batch.rows);
            const rows = activeRows(group, batch.rows);
            const blocked = rows.some((r) => r.blocked);
            return (
              <button type="button" key={group.key} className={`si-item is-${state}${group.key === selectedKey ? ' is-selected' : ''}`} aria-current={group.key === selectedKey} onClick={() => setSelectedKey(group.key)}>
                <span className="si-item__mark" aria-hidden>{state === 'reviewed' || state === 'created' ? <Check size={14} /> : state === 'needs-decision' ? <CircleAlert size={14} /> : state === 'ignored' ? <Ban size={14} /> : null}</span>
                <span className="si-item__main">
                  <b dir="ltr">{group.customerId}</b>
                  <span className="si-muted">{group.date.slice(5)} · {METHOD[group.method]}{group.separated ? ' · منفصلة' : ''}{blocked ? ' · ممنوع' : ''}</span>
                </span>
                <span className="si-item__count" title={STATE_LABEL[state]}>{state === 'ignored' ? rowsOf(group, batch.rows).length : rows.length}</span>
              </button>
            );
          })}
        </nav>
        {selected
          ? <GroupDetail key={`${selected.key}:${resets}`} batch={batch} saving={saveState !== 'saved'} group={selected} offices={offices} onReviewed={markReviewed} onUpload={upload} onDeleteImage={removeImage}
              onEdit={(edit, now) => { const id = edit.rows?.[0]?._id || (edit.split ? selected.rowIds[0] : undefined); if (id) setFollowRow(id); queue(edit, now); }} />
          : <p className="si-muted">لا توجد طلبيات في الدفعة.</p>}
      </div>
    </div>
  );
};

export default ReviewStep;
