import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, MenuItem, TextField, Tooltip } from '@mui/material';
import { CheckCheck, Combine, Link2, Plus, RotateCcw, Split, Trash2, TriangleAlert } from 'lucide-react';
import { LIBYAN_CITIES } from '../../components/InvoiceForm/constants';
import { BatchEdit } from './api';
import RowImages from './RowImages';
import ImageViewer from './ImageViewer';
import { viewerItems } from './viewer';
import { PhotoTarget } from './api';
import { decisionsOf, groupState, missingPhotos, officeOfCity, rowsOf, splitState, UNKNOWN_CUSTOMER_ID } from './reviewRules';
import { ImportBatch, ImportGroup, ImportRow, Method } from './types';

const METHODS: Record<Method, string> = { air: 'جوي', sea: 'بحري', unknown: 'غير معروف' };
const MATCH: Record<ImportRow['match'], { label: string, tone: string } | null> = {
  new: null,
  duplicate: { label: 'مكرر في النظام', tone: 'muted' },
  'in-file-duplicate': { label: 'مكرر في الملف', tone: 'muted' },
  'waiting-same': { label: 'يُربط بطرد منتظر للعميل', tone: 'info' },
  'waiting-other': { label: 'طرد منتظر لعميل آخر', tone: 'warn' },
};

type Props = {
  batch: ImportBatch
  group: ImportGroup
  offices: { code: string, name: string }[]
  onEdit: (edit: BatchEdit, now?: boolean) => void
  onUpload: (target: PhotoTarget, files: File[]) => Promise<void>
  onDeleteImage: (target: PhotoTarget, path: string) => Promise<void>
  onReviewed: () => void
  // An edit is still being saved: «reviewed» waits for it
  saving?: boolean
};

// A text or number field saved when it loses focus (or on Enter), so typing never races the save
const Field = ({ value, onCommit, type = 'text', label, width, disabled }: { value: string | number, onCommit: (v: string) => void, type?: string, label?: string, width?: number, disabled?: boolean }) => {
  const [text, setText] = useState(String(value ?? ''));
  useEffect(() => { setText(String(value ?? '')); }, [value]);
  const commit = () => { if (text !== String(value ?? '')) onCommit(text); };
  return (
    <TextField
      size="small" type={type} value={text} label={label} disabled={disabled} sx={width ? { width } : undefined}
      inputProps={{ dir: type === 'number' || label === undefined ? 'ltr' : undefined, step: 'any', 'aria-label': label }}
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
    />
  );
};

const GroupDetail = ({ batch, group, offices, onEdit, onUpload, onDeleteImage, onReviewed, saving }: Props) => {
  const rows = rowsOf(group, batch.rows);
  const created = !!group.orderObjectId;
  const customer = group.customer ? batch.customers[group.customer] : undefined;
  const decisions = decisionsOf(group, batch.rows);
  const state = groupState(group, batch.rows);
  const suggested = rows.filter((r) => !r.ignored && r.customerDecision === 'suggested');
  const options = batch.priceOptions[group.key] || [];
  const [otherCode, setOtherCode] = useState('');
  const [adding, setAdding] = useState(false);
  const photos = viewerItems(group, batch.rows);
  const [viewing, setViewing] = useState<number | null>(null);
  const openPhoto = (path: string) => { const at = photos.findIndex((p) => p.image.path === path); if (at >= 0) setViewing(at); };

  const editRows = (list: ImportRow[], fields: Record<string, unknown>, now = true) => onEdit({ rows: list.map((r) => ({ _id: r._id, ...fields })) }, now);
  const editGroup = (fields: Record<string, unknown>) => onEdit({ groups: [{ key: group.key, ...fields }] }, true);
  const chooseCustomer = (customerId: string) => editRows(suggested.length ? suggested : rows, { customerId });

  // The same price on every order of this customer in the batch
  const priceForCustomer = () => onEdit({
    groups: batch.groups.filter((g) => g.customer === group.customer && g.method === group.method && !g.orderObjectId)
      .map((g) => ({ key: g.key, priceCategory: group.priceCategory, price: group.price })),
  }, true);

  const blocked = rows.filter((r) => r.blocked && !r.ignored);
  const split = splitState(group, batch);
  const setSeparate = (separate: boolean) => onEdit({ split: [{ baseKey: group.baseKey || group.key, separate }] }, true);

  return (
    <section className="si-detail" aria-label={`طلبية ${group.customerId}`}>
      <header className="si-detail__head">
        <div>
          <h2>
            <span dir="ltr">{group.customerId}</span>
            {customer?.name && <span className="si-detail__name">{customer.name}</span>}
          </h2>
          <p className="si-muted">
            وصلت المخزن {group.date} · {METHODS[group.method]} · {rows.filter((r) => !r.ignored).length} طرد
            {customer?.phone && <> · <span dir="ltr">{customer.phone}</span></>}
          </p>
        </div>
        {created && <a className="si-chip is-ok" href={`/invoice/${group.orderObjectId}/edit`} target="_blank" rel="noreferrer">أُنشئت {group.orderId}</a>}
      </header>

      {group.error && <Alert severity="error">{group.error}</Alert>}

      {/* One order per package for a customer who wants them apart (owner 2026-12-02) */}
      {(split.canSplit || group.separated) && (
        <div className={`si-split-note${group.separated ? ' is-apart' : ''}`}>
          <p>
            {group.separated
              ? <>طلبية منفصلة: طرود هذا العميل في هذا اليوم تُنشأ <b>{split.parts}</b> طلبيات، كل طرد وحده.</>
              : <>طرود هذا العميل في هذا اليوم تُنشأ في طلبية واحدة.</>}
          </p>
          {group.separated
            ? <Button size="small" variant="outlined" startIcon={<Combine size={15} />} disabled={!split.canMerge} onClick={() => setSeparate(false)}>
                ادمجها في طلبية واحدة
              </Button>
            : <Button size="small" variant="outlined" startIcon={<Split size={15} />} onClick={() => setSeparate(true)}>
                افصلها: طلبية لكل طرد
              </Button>}
        </div>
      )}

      {!!suggested.length && (
        <div className="si-decide">
          <p><TriangleAlert size={16} aria-hidden /> {suggested[0].code?.unknown ? 'العميل غير معروف في الملف، لكن رقم التتبع سجّله عميل في طروده المنتظرة:' : <>لم أجد العميل <b dir="ltr">{suggested[0].rawCode}</b> في النظام. هل تقصد:</>}</p>
          <div className="si-decide__options">
            {suggested[0].suggestions.map((s) => (
              <Button key={s.customerId} variant="outlined" size="small" onClick={() => chooseCustomer(s.customerId)}>
                <span dir="ltr">{s.customerId}</span>&nbsp;{s.name}{s.city ? ` (${s.city})` : ''}
              </Button>
            ))}
            {suggested[0].code?.unknown && group.customer && group.customerId !== UNKNOWN_CUSTOMER_ID && !suggested[0].suggestions.length && (
              <Button variant="outlined" size="small" onClick={() => chooseCustomer(group.customerId)}>{group.customerId}</Button>
            )}
            <Button size="small" color="inherit" onClick={() => chooseCustomer(UNKNOWN_CUSTOMER_ID)}>اتركها مجهولة</Button>
            <span className="si-decide__other">
              <TextField size="small" placeholder="كود آخر" value={otherCode} onChange={(e) => setOtherCode(e.target.value)} inputProps={{ dir: 'ltr', 'aria-label': 'كود عميل آخر' }} sx={{ width: 120 }} />
              <Button size="small" disabled={!otherCode.trim()} onClick={() => { chooseCustomer(otherCode.trim()); setOtherCode(''); }}>استعمل</Button>
            </span>
          </div>
        </div>
      )}

      {!suggested.length && !created && (
        <div className="si-inline">
          <span className="si-muted">العميل</span>
          <Field value={group.customerId} width={120} label="كود العميل" onCommit={(v) => v.trim() && editRows(rows, { customerId: v.trim() })} />
          {group.customerId === UNKNOWN_CUSTOMER_ID && <span className="si-chip is-warn">مجهول، بدون رسالة واتساب</span>}
        </div>
      )}

      <div className="si-grid3">
        <TextField select label="مدينة الاستلام" value={LIBYAN_CITIES.includes(group.city) ? group.city : ''} disabled={created}
          onChange={(e) => editGroup({ city: e.target.value, office: officeOfCity(e.target.value) })}
          helperText={group.cityDefaulted ? 'لا كود مدينة ولا مدينة للعميل: طرابلس افتراضيًا' : !LIBYAN_CITIES.includes(group.city) ? group.city : ' '}>
          {LIBYAN_CITIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
        <TextField select label="المكتب" value={group.office} disabled={created} onChange={(e) => editGroup({ office: e.target.value })} helperText=" ">
          {offices.map((o) => <MenuItem key={o.code} value={o.code}>{o.name}</MenuItem>)}
        </TextField>
        <div className="si-price">
          <TextField select label="صنف السعر" value={options.some((o) => o.category === group.priceCategory) ? group.priceCategory : ''} disabled={created || !options.length}
            onChange={(e) => { const o = options.find((x) => x.category === e.target.value); if (o) editGroup({ priceCategory: o.category, price: o.price }); }}
            helperText={group.method === 'unknown' ? 'الطريقة غير معروفة' : !options.length ? 'لا يوجد سعر لهذه الطريقة' : ' '}>
            {options.map((o) => <MenuItem key={o.category} value={o.category}>{o.category}: ${o.price}</MenuItem>)}
          </TextField>
          <Field type="number" label={`السعر / ${group.method === 'air' ? 'كجم' : 'CBM'}`} value={group.price} width={110} disabled={created}
            onCommit={(v) => editGroup({ price: Number(v) || 0, priceCategory: group.priceCategory || 'يدوي' })} />
          {batch.groups.filter((g) => g.customer === group.customer && g.method === group.method && !g.orderObjectId).length > 1 && !created && (
            <Button size="small" onClick={priceForCustomer}>طبّق على كل طلبيات العميل</Button>
          )}
        </div>
      </div>

      {!!blocked.length && (
        <div className="si-blocked">
          <strong>ممنوعة من الشحن</strong>
          <Field value={blocked[0].blockReason} label="السبب" disabled={created} onCommit={(v) => editRows(blocked, { blockReason: v })} />
          {!created && <Button size="small" color="inherit" onClick={() => editRows(blocked, { blocked: false, blockReason: '' })}>ليست ممنوعة</Button>}
        </div>
      )}

      <table className="si-table">
        <thead>
          <tr><th>رقم التتبع</th><th>الطريقة</th><th>الصناديق</th><th>{group.method === 'air' ? 'الوزن كجم' : 'CBM'}</th><th>صور الشحنة <span className="si-muted">(يراها العميل)</span></th><th aria-label="إجراءات" /></tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const match = MATCH[row.match];
            return (
              <tr key={row._id} className={row.ignored ? 'is-ignored' : ''}>
                <td data-label="رقم التتبع">
                  <Field value={row.tracking} width={210} disabled={created || row.ignored} onCommit={(v) => editRows([row], { tracking: v.trim() })} />
                  <div className="si-row-notes">
                    {row.tracking !== row.rawTracking && <span className="si-muted" title="كما في الملف" dir="ltr">{row.rawTracking || 'بدون رقم'}</span>}
                    {match && (
                      row.matchOrder
                        ? <a className={`si-chip is-${match.tone}`} href={`/invoice/${row.matchOrder.orderObjectId}/edit`} target="_blank" rel="noreferrer"><Link2 size={12} aria-hidden /> {match.label} {row.matchOrder.customerId && row.match === 'waiting-other' ? `(${row.matchOrder.customerId})` : ''}</a>
                        : <span className={`si-chip is-${match.tone}`}>{match.label}</span>
                    )}
                    {row.match === 'waiting-other' && row.matchOrder?.customerId && !created && (
                      <Button size="small" onClick={() => editRows([row], { customerId: row.matchOrder!.customerId })}>انقلها لـ {row.matchOrder.customerId}</Button>
                    )}
                  </div>
                </td>
                <td data-label="الطريقة">
                  <TextField select size="small" value={row.method} disabled={created || row.ignored} onChange={(e) => editRows([row], { method: e.target.value })} inputProps={{ 'aria-label': 'طريقة الشحن' }}>
                    {(Object.keys(METHODS) as Method[]).map((m) => <MenuItem key={m} value={m}>{METHODS[m]}</MenuItem>)}
                  </TextField>
                </td>
                <td data-label="الصناديق"><Field type="number" value={row.boxes} width={70} disabled={created || row.ignored} label="الصناديق" onCommit={(v) => editRows([row], { boxes: v })} /></td>
                <td data-label="الوزن / الحجم">
                  {row.method === 'air'
                    ? <Field type="number" value={row.weight} width={90} disabled={created || row.ignored} label="الوزن" onCommit={(v) => editRows([row], { weight: v })} />
                    : <Field type="number" value={row.cbm} width={90} disabled={created || row.ignored} label="CBM" onCommit={(v) => editRows([row], { cbm: v })} />}
                </td>
                <td data-label="صور الشحنة">
                  {!row.ignored && <RowImages images={row.images} disabled={created} label={row.tracking} onOpen={openPhoto} onUpload={(files) => onUpload({ rowId: row._id }, files)} onDelete={(path) => onDeleteImage({ rowId: row._id }, path)} />}
                  {!row.ignored && !created && !row.images.length && (
                    <FormControlLabel className={missingPhotos(row) ? 'si-nophoto' : ''} control={<Checkbox size="small" checked={row.noImagesOk} onChange={(e) => editRows([row], { noImagesOk: e.target.checked })} />} label="بدون صور، موافق" />
                  )}
                </td>
                <td className="si-actions" data-label="">
                  {!created && (row.ignored
                    ? <Tooltip title={row.match === 'duplicate' || row.match === 'in-file-duplicate' ? 'أدخله رغم التكرار' : 'إرجاع'}>
                        <Button size="small" onClick={() => editRows([row], row.manualIgnored ? { manualIgnored: false } : { forceDuplicate: true })}><RotateCcw size={15} aria-hidden />&nbsp;إرجاع</Button>
                      </Tooltip>
                    : <Tooltip title="تجاهل هذا الطرد"><Button size="small" color="inherit" onClick={() => editRows([row], { manualIgnored: true, forceDuplicate: false })} aria-label="تجاهل"><Trash2 size={15} aria-hidden /></Button></Tooltip>)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section className="si-admin-photos" aria-label="صور الأدمن">
        <h3>صور الأدمن <span className="si-muted">لا يراها العميل، وتذهب إلى Admin images في الطلبية</span></h3>
        <RowImages images={group.adminImages || []} disabled={created} label="الطلبية" emptyText="اسحب صور الأدمن هنا" onOpen={openPhoto}
          onUpload={(files) => onUpload({ groupKey: group.key }, files)} onDelete={(path) => onDeleteImage({ groupKey: group.key }, path)} />
      </section>

      {viewing !== null && photos.length > 0 && <ImageViewer items={photos} start={viewing} batch={batch} group={group} onClose={() => setViewing(null)} />}

      {!created && (adding
        ? <AddRow method={group.method} onCancel={() => setAdding(false)} onAdd={(row) => { onEdit({ addRows: [{ line: 0, date: group.date, rawCode: group.customerId, rawTracking: row.tracking, boxes: row.boxes, weight: row.weight, cbm: row.cbm, rawMethod: group.method === 'unknown' ? '-' : group.method.toUpperCase(), remark2: '' }] }, true); setAdding(false); }} />
        : <Button size="small" startIcon={<Plus size={15} />} onClick={() => setAdding(true)}>إضافة طرد</Button>)}

      {!created && (
        <footer className="si-detail__foot">
          <div className="si-muted">{decisions.length ? `قبل المراجعة: ${decisions.join('، ')}` : state === 'reviewed' ? 'تمت مراجعة هذه الطلبية' : 'راجع البيانات والصور ثم أكّد'}</div>
          {state === 'reviewed'
            ? <Button color="inherit" onClick={() => editGroup({ reviewed: false })}>إلغاء المراجعة</Button>
            : <Button variant="contained" startIcon={<CheckCheck size={16} />} disabled={!!decisions.length || saving} onClick={onReviewed}>تمت المراجعة، التالية (Enter)</Button>}
        </footer>
      )}
    </section>
  );
};

const AddRow = ({ method, onAdd, onCancel }: { method: Method, onAdd: (row: { tracking: string, boxes: number, weight: number, cbm: number }) => void, onCancel: () => void }) => {
  const [tracking, setTracking] = useState('');
  const [boxes, setBoxes] = useState('1');
  const [measure, setMeasure] = useState('');
  return (
    <div className="si-inline">
      <TextField size="small" label="رقم التتبع" value={tracking} onChange={(e) => setTracking(e.target.value)} inputProps={{ dir: 'ltr' }} autoFocus />
      <TextField size="small" type="number" label="الصناديق" value={boxes} onChange={(e) => setBoxes(e.target.value)} sx={{ width: 90 }} />
      <TextField size="small" type="number" label={method === 'air' ? 'الوزن كجم' : 'CBM'} value={measure} onChange={(e) => setMeasure(e.target.value)} sx={{ width: 100 }} />
      <Button variant="contained" size="small" onClick={() => onAdd({ tracking: tracking.trim(), boxes: Number(boxes) || 1, weight: method === 'air' ? Number(measure) || 0 : 0, cbm: method === 'air' ? 0 : Number(measure) || 0 })}>إضافة</Button>
      <Button size="small" color="inherit" onClick={onCancel}>إلغاء</Button>
    </div>
  );
};

export default GroupDetail;
