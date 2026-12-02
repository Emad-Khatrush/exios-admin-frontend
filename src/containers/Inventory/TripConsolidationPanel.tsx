import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import moment from "moment";
import { Alert, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { AlertTriangle, Link2, Link2Off, Pencil, PlaneLanding } from "lucide-react";
import api from "../../api";
import { errorText as accErrorText, sys } from "../Accounting/accountingApi";
import { AddSharedCostDialog, SharedCosts, SharedCostsList } from "./ConsolidationSharedCosts";

// One bill of lading (بوليصة) that carries several trips. API: /trip-consolidations
export type TripSummary = {
  _id: string
  voyage: string
  shippingType: 'air' | 'sea' | 'domestic'
  status?: string
  arrivalDate?: string
  billOfLading?: string
  containerNumber?: string
  packageCount?: number
  weight?: number
  consolidationId?: string
};

export type Consolidation = {
  _id: string
  billOfLading?: string
  containerNumber?: string
  shippingType: 'air' | 'sea'
  arrivalDate?: string
  note?: string
  locked: boolean
  trips: TripSummary[]
};

type Props = {
  trip: { _id: string, voyage: string, shippingType: string, billOfLading?: string, containerNumber?: string }
  // Called with the consolidation holding this trip (or null) after every load
  onLoaded?: (consolidation: Consolidation | null) => void
  // Called after something that also changed the trip itself (arrival date, BOL…)
  onTripChanged?: () => void
};

const errorText = (error: any, fallback: string) => error?.response?.data?.message || error?.message || fallback;
const formatDate = (value?: string) => (value ? moment(value).format('DD/MM/YYYY') : '');
const formatTripWeight = (weight: number | undefined, shippingType: string) =>
  weight ? `${Number(weight).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${shippingType === 'sea' ? 'CBM' : 'KG'}` : '—';

const formatUsd = (value: number) => `$${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const consolidationBadgeText = (consolidation: Consolidation | null, tripId: string) => {
  const others = (consolidation?.trips || []).filter(trip => trip._id !== tripId).map(trip => trip.voyage);
  return others.length ? `مجمّعة مع ${others.join('، ')}` : '';
};

const TripConsolidationPanel = ({ trip, onLoaded, onTripChanged }: Props) => {
  const [consolidation, setConsolidation] = useState<Consolidation | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<'' | 'link' | 'edit' | 'arrival' | 'unlink' | 'cost'>('');
  // The shared costs of the bill of lading (owner 2026-12-02); hidden for whoever may not see them
  const [costs, setCosts] = useState<SharedCosts | null>(null);
  const [costsState, setCostsState] = useState<'idle' | 'loading' | 'ready' | 'hidden'>('idle');
  const [costsError, setCostsError] = useState('');

  const loadCosts = useCallback(async (consolidationId: string) => {
    try {
      setCostsState('loading');
      setCostsError('');
      const { data } = await sys.get(`acc/consolidations/${consolidationId}/costs`);
      setCosts(data);
      setCostsState('ready');
    } catch (err: any) {
      if ([401, 403].includes(err?.response?.status)) { setCostsState('hidden'); return; }
      setCostsError(accErrorText(err, 'تعذّر تحميل المصاريف المشتركة'));
      setCostsState('ready');
    }
  }, []);

  const load = useCallback(async () => {
    try {
      setIsLoading(true);
      setError('');
      const { data } = await api.get('trip-consolidations', { tripId: trip._id });
      const found: Consolidation | null = data?.results?.[0] || null;
      setConsolidation(found);
      onLoaded?.(found);
      if (found) loadCosts(found._id);
      else { setCosts(null); setCostsState('idle'); }
    } catch (err: any) {
      setError(errorText(err, 'تعذّر تحميل البوليصة المجمّعة'));
    } finally {
      setIsLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip._id]);

  useEffect(() => { load(); }, [load]);

  const afterChange = (alsoTrip: boolean) => {
    setDialog('');
    load();
    if (alsoTrip) onTripChanged?.();
  };

  // Posting a shared cost locks the link (the server says so); the trips' own costs change too
  const locked = !!consolidation?.locked || !!costs?.locked;
  const trips = consolidation?.trips || [];
  const totalWeight = trips.reduce((sum, item) => sum + Number(item.weight || 0), 0);
  const totalPackages = trips.reduce((sum, item) => sum + Number(item.packageCount || 0), 0);
  const sharedUsd = new Map((costs?.totals || []).map((row) => [String(row.tripId), row.usd]));
  const totalShared = (costs?.totals || []).reduce((sum, row) => sum + row.usd, 0);
  const noWeight = trips.filter((item) => !(Number(item.weight) > 0));
  const showCosts = costsState !== 'idle' && costsState !== 'hidden';

  return (
    <section className="inv-card" dir="rtl" aria-label="بوليصة مجمّعة">
      <div className="inv-card-head">
        <div>
          <h2>
            بوليصة مجمّعة
            {locked && <span className="inv-badge is-warn" style={{ marginInlineStart: 8 }}>مقفلة: وُزّعت عليها فاتورة</span>}
          </h2>
          {!consolidation && !isLoading && <p>هذه الرحلة غير مربوطة ببوليصة مجمّعة مع رحلات أخرى.</p>}
        </div>
        {!isLoading && (
          <div className="inv-head-actions">
            {consolidation ? (
              <>
                <button type="button" className="inv-btn is-primary" onClick={() => setDialog('arrival')}>
                  <PlaneLanding size={15} strokeWidth={2} /> تسجيل وصول البوليصة
                </button>
                <button type="button" className="inv-btn is-ghost" disabled={locked} onClick={() => setDialog('edit')}>
                  <Pencil size={15} strokeWidth={2} /> تعديل
                </button>
                <button type="button" className="inv-btn is-danger" disabled={locked} onClick={() => setDialog('unlink')}>
                  <Link2Off size={15} strokeWidth={2} /> فك الربط
                </button>
              </>
            ) : (
              <button type="button" className="inv-btn is-ghost" onClick={() => setDialog('link')}>
                <Link2 size={15} strokeWidth={2} /> ربط ببوليصة مجمّعة
              </button>
            )}
          </div>
        )}
      </div>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {isLoading && !consolidation && (
        <div className="inv-cons-skeleton" aria-label="جارٍ تحميل البوليصة والرحلات المرتبطة"><i className="is-short" /><i /><i /><i /></div>
      )}

      {consolidation && (
        <>
          <dl className="inv-details">
            <div>
              <dt>رقم البوليصة</dt>
              <dd dir="auto">{consolidation.billOfLading || <span className="is-empty">غير مسجّل</span>}</dd>
            </div>
            {consolidation.shippingType === 'sea' && (
              <div>
                <dt>رقم الحاوية</dt>
                <dd dir="auto">{consolidation.containerNumber || <span className="is-empty">غير مسجّل</span>}</dd>
              </div>
            )}
            <div>
              <dt>تاريخ وصول البوليصة</dt>
              <dd>{formatDate(consolidation.arrivalDate) || <span className="is-empty">لم يُسجّل</span>}</dd>
            </div>
          </dl>

          <div className="inv-cons-subhead">
            <div>
              <h3>الرحلات المرتبطة <span className="inv-badge is-accent">{trips.length}</span></h3>
              <p>نصيب كل رحلة من المصاريف المشتركة بنسبة وزن طرودها.</p>
            </div>
          </div>

          {noWeight.length > 0 && (
            <div className="inv-warn-note">
              <AlertTriangle size={15} strokeWidth={2} />
              <span>
                {noWeight.map(item => item.voyage).join('، ')} بلا وزن مسجّل بعد، فلا تأخذ شيئاً من المصاريف المشتركة بالوزن حتى تُسجَّل أوزان طرودها.
              </span>
            </div>
          )}

          <div className="inv-table-wrap inv-cons-table">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>الرحلة</th>
                  <th className="is-num">الطرود</th>
                  <th className="is-num">الوزن</th>
                  <th>النسبة</th>
                  {showCosts && <th className="is-num">المصاريف المشتركة</th>}
                  <th>الوصول</th>
                </tr>
              </thead>
              <tbody>
                {trips.map(item => {
                  const ratio = totalWeight > 0 ? Number(item.weight || 0) / totalWeight : 0;
                  return (
                    <tr key={item._id} className={item._id === trip._id ? 'is-current' : ''}>
                      <td>
                        {item._id === trip._id
                          ? <strong><bdi>{item.voyage}</bdi> <span className="inv-cons-this">هذه الرحلة</span></strong>
                          : <Link to={`/inventory/${item._id}/edit`}><bdi>{item.voyage}</bdi></Link>}
                      </td>
                      <td className="is-num">{item.packageCount ?? 0}</td>
                      <td className="is-num">{Number(item.weight) > 0 ? formatTripWeight(item.weight, item.shippingType) : <span className="inv-badge is-warn">بلا وزن</span>}</td>
                      <td>
                        <span className="inv-cons-ratio">
                          <i className="inv-cons-bar"><b style={{ width: `${Math.round(ratio * 100)}%` }} /></i>
                          <bdi>{(ratio * 100).toFixed(1)}%</bdi>
                        </span>
                      </td>
                      {showCosts && (
                        <td className="is-num">
                          {costsState === 'loading' ? <i className="inv-cons-cell-skeleton" /> : <bdi>{formatUsd(sharedUsd.get(String(item._id)) || 0)}</bdi>}
                        </td>
                      )}
                      <td>{formatDate(item.arrivalDate) || <span className="is-muted">لم تصل</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>المجموع</td>
                  <td className="is-num">{totalPackages}</td>
                  <td className="is-num">{totalWeight > 0 ? formatTripWeight(totalWeight, consolidation.shippingType) : '0'}</td>
                  <td>100%</td>
                  {showCosts && <td className="is-num"><bdi>{costsState === 'loading' ? '' : formatUsd(totalShared)}</bdi></td>}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {showCosts && (
            <SharedCostsList costs={costs} isLoading={costsState === 'loading'} error={costsError} onAdd={() => setDialog('cost')} />
          )}
        </>
      )}

      {dialog === 'cost' && consolidation && (
        <AddSharedCostDialog
          consolidationId={consolidation._id}
          billOfLading={consolidation.billOfLading}
          trips={trips}
          currentTripId={trip._id}
          onClose={() => setDialog('')}
          onDone={() => { setDialog(''); loadCosts(consolidation._id); load(); onTripChanged?.(); }}
        />
      )}

      {(dialog === 'link' || dialog === 'edit') && (
        <LinkDialog
          trip={trip}
          consolidation={dialog === 'edit' ? consolidation : null}
          onClose={() => setDialog('')}
          onDone={() => afterChange(true)}
        />
      )}
      {dialog === 'arrival' && consolidation && (
        <ArrivalDialog consolidation={consolidation} onClose={() => setDialog('')} onDone={() => afterChange(true)} />
      )}
      {dialog === 'unlink' && consolidation && (
        <UnlinkDialog consolidation={consolidation} onClose={() => setDialog('')} onDone={() => afterChange(false)} />
      )}
    </section>
  );
};

// Pick the other trips of the same shipping type (suggestions with the same BOL first)
const LinkDialog = ({ trip, consolidation, onClose, onDone }: {
  trip: Props['trip'], consolidation: Consolidation | null, onClose: () => void, onDone: () => void
}) => {
  const shippingType = consolidation?.shippingType || trip.shippingType;
  const [selected, setSelected] = useState<TripSummary[]>(() => (consolidation?.trips || []).filter(item => item._id !== trip._id));
  const [suggestions, setSuggestions] = useState<TripSummary[]>([]);
  const [results, setResults] = useState<TripSummary[]>([]);
  const [search, setSearch] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [billOfLading, setBillOfLading] = useState(consolidation?.billOfLading ?? trip.billOfLading ?? '');
  const [containerNumber, setContainerNumber] = useState(consolidation?.containerNumber ?? trip.containerNumber ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const searchId = useRef(0);

  useEffect(() => {
    api.get('trip-consolidations/suggest', { tripId: trip._id })
      .then(({ data }: any) => setSuggestions(data?.results || []))
      .catch(() => setSuggestions([]));
  }, [trip._id]);

  useEffect(() => {
    const text = search.trim();
    const id = ++searchId.current;
    if (!text) { setResults([]); setIsSearching(false); return; }
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('inventory', { skip: 0, limit: 20, searchValue: text, searchMode: 'normal' });
        if (id !== searchId.current) return;
        setResults((data?.results || []).map((item: any) => ({
          _id: item._id,
          voyage: item.voyage,
          shippingType: item.shippingType,
          status: item.status,
          arrivalDate: item.arrivalDate,
          billOfLading: item.billOfLading,
          containerNumber: item.containerNumber,
          consolidationId: item.consolidationId,
          packageCount: item.stats?.packagesCount,
        })));
      } catch (err: any) {
        if (id === searchId.current) setError(errorText(err, 'تعذّر البحث في الرحلات'));
      } finally {
        if (id === searchId.current) setIsSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const ownIds = new Set((consolidation?.trips || []).map(item => item._id));
  // Same type, not this trip, not linked to another consolidation
  const usable = (item: TripSummary) => item._id !== trip._id && item.shippingType === shippingType
    && (!item.consolidationId || ownIds.has(item._id));
  const selectedIds = new Set(selected.map(item => item._id));
  const seen = new Set<string>();
  const candidates = [...selected, ...suggestions, ...results].filter(item => {
    if (!usable(item) || seen.has(item._id)) return false;
    seen.add(item._id);
    return true;
  });
  const suggestedIds = new Set(suggestions.map(item => item._id));

  const toggle = (item: TripSummary) => setSelected(previous => selectedIds.has(item._id)
    ? previous.filter(other => other._id !== item._id)
    : [...previous, item]);

  const save = async () => {
    if (!selected.length) { setError('اختر رحلة أخرى واحدة على الأقل'); return; }
    const body: any = { tripIds: [trip._id, ...selected.map(item => item._id)], billOfLading: billOfLading.trim() };
    if (shippingType === 'sea') body.containerNumber = containerNumber.trim();
    try {
      setIsSaving(true);
      setError('');
      if (consolidation) await api.update(`trip-consolidations/${consolidation._id}`, body);
      else await api.post('trip-consolidations', body);
      onDone();
    } catch (err: any) {
      setError(errorText(err, 'تعذّر حفظ البوليصة المجمّعة'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onClose={() => !isSaving && onClose()} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: '12px' }, dir: 'rtl' }}>
      <DialogTitle sx={{ fontWeight: 700 }}>{consolidation ? 'تعديل البوليصة المجمّعة' : 'ربط ببوليصة مجمّعة'}</DialogTitle>
      <DialogContent>
        <p style={{ color: '#5b6673', fontSize: '0.9rem' }}>
          اختر الرحلات الأخرى ({shippingType === 'sea' ? 'بحري' : 'جوي'}) التي شُحنت مع رحلة <strong>{trip.voyage}</strong> تحت بوليصة واحدة.
        </p>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <div className="d-flex gap-2 mb-3 flex-wrap">
          <TextField size="small" label="رقم البوليصة (اختياري)" value={billOfLading} onChange={e => setBillOfLading(e.target.value)} inputProps={{ dir: 'auto' }} sx={{ flex: 1, minWidth: 180 }} />
          {shippingType === 'sea' && (
            <TextField size="small" label="رقم الحاوية (اختياري)" value={containerNumber} onChange={e => setContainerNumber(e.target.value)} inputProps={{ dir: 'auto' }} sx={{ flex: 1, minWidth: 180 }} />
          )}
        </div>

        <TextField
          size="small"
          fullWidth
          type="search"
          label="ابحث عن رحلة (الاسم أو رقم البوليصة)"
          value={search}
          onChange={e => setSearch(e.target.value)}
          inputProps={{ dir: 'auto' }}
          InputProps={{ endAdornment: isSearching ? <CircularProgress size={16} /> : undefined }}
        />

        <div style={{ marginTop: 12, maxHeight: 320, overflowY: 'auto' }}>
          {candidates.length === 0 ? (
            <p style={{ color: '#5b6673', fontSize: '0.9rem' }}>
              {search.trim() ? 'لا توجد رحلات مناسبة في نتائج البحث.' : 'لا توجد اقتراحات. ابحث عن الرحلة باسمها أو برقم البوليصة.'}
            </p>
          ) : candidates.map(item => (
            <label key={item._id} className="d-flex align-items-center gap-2" style={{ cursor: 'pointer', padding: '4px 0' }}>
              <Checkbox size="small" checked={selectedIds.has(item._id)} onChange={() => toggle(item)} />
              <strong>{item.voyage}</strong>
              {suggestedIds.has(item._id) && <span className="inv-badge is-ok">مقترحة</span>}
              <span style={{ color: '#5b6673', fontSize: '0.85rem' }}>
                {[
                  item.billOfLading ? `بوليصة ${item.billOfLading}` : '',
                  item.packageCount !== undefined ? `${item.packageCount} طرد` : '',
                  item.arrivalDate ? `وصلت ${formatDate(item.arrivalDate)}` : '',
                ].filter(Boolean).join(' · ')}
              </span>
            </label>
          ))}
        </div>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <button type="button" className="inv-btn is-ghost" disabled={isSaving} onClick={onClose}>إلغاء</button>
        <button type="button" className="inv-btn is-primary" disabled={isSaving || !selected.length} onClick={save}>
          {isSaving ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : consolidation ? 'حفظ التعديل' : `ربط ${selected.length + 1} رحلات`}
        </button>
      </DialogActions>
    </Dialog>
  );
};

const ArrivalDialog = ({ consolidation, onClose, onDone }: { consolidation: Consolidation, onClose: () => void, onDone: () => void }) => {
  const [arrivalDate, setArrivalDate] = useState(moment(consolidation.arrivalDate || undefined).format('YYYY-MM-DD'));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!arrivalDate) { setError('اختر تاريخ الوصول'); return; }
    try {
      setIsSaving(true);
      setError('');
      await api.post(`trip-consolidations/${consolidation._id}/arrival`, { arrivalDate });
      onDone();
    } catch (err: any) {
      setError(errorText(err, 'تعذّر تسجيل الوصول'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onClose={() => !isSaving && onClose()} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: '12px' }, dir: 'rtl' }}>
      <DialogTitle sx={{ fontWeight: 700 }}>تسجيل وصول البوليصة</DialogTitle>
      <DialogContent>
        <p style={{ color: '#5b6673', fontSize: '0.9rem' }}>
          يُسجَّل تاريخ الوصول على كل رحلات البوليصة: {consolidation.trips.map(item => item.voyage).join('، ')}.
        </p>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <TextField size="small" fullWidth type="date" label="تاريخ الوصول" InputLabelProps={{ shrink: true }} value={arrivalDate} onChange={e => setArrivalDate(e.target.value)} />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <button type="button" className="inv-btn is-ghost" disabled={isSaving} onClick={onClose}>إلغاء</button>
        <button type="button" className="inv-btn is-primary" disabled={isSaving || !arrivalDate} onClick={save}>
          {isSaving ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : 'تسجيل الوصول'}
        </button>
      </DialogActions>
    </Dialog>
  );
};

const UnlinkDialog = ({ consolidation, onClose, onDone }: { consolidation: Consolidation, onClose: () => void, onDone: () => void }) => {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const unlink = async () => {
    try {
      setIsSaving(true);
      setError('');
      await api.delete(`trip-consolidations/${consolidation._id}`, {});
      onDone();
    } catch (err: any) {
      setError(errorText(err, 'تعذّر فك الربط'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onClose={() => !isSaving && onClose()} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: '12px' }, dir: 'rtl' }}>
      <DialogTitle sx={{ fontWeight: 700 }}>فك ربط البوليصة المجمّعة؟</DialogTitle>
      <DialogContent sx={{ fontSize: '0.9rem', color: '#5b6673' }}>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        تبقى الرحلات ({consolidation.trips.map(item => item.voyage).join('، ')}) كما هي بطرودها وأرقامها، ويُلغى الربط بينها فقط.
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <button type="button" className="inv-btn is-ghost" disabled={isSaving} onClick={onClose}>إلغاء</button>
        <button type="button" className="inv-btn is-danger-solid" disabled={isSaving} onClick={unlink}>
          {isSaving ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : 'فك الربط'}
        </button>
      </DialogActions>
    </Dialog>
  );
};

export default TripConsolidationPanel;
