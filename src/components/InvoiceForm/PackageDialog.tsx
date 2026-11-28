import { ReactNode, useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment, MenuItem, Switch, TextField } from '@mui/material';
import LocalizationProvider from '@mui/lab/LocalizationProvider';
import AdapterDateFns from '@mui/lab/AdapterDateFns';
import DatePicker from '@mui/lab/DatePicker';
import { MdClose } from 'react-icons/md';
import ImageUploader from '../ImageUploader/ImageUploader';
import FilesPreviewers from '../FilesPreviewers/FilesPreviewers';
import SpecialPricePicker from '../SpecialPricePicker/SpecialPricePicker';
import { SpecialPrices, getShippingMode } from '../../utils/specialPrices';
import { SHIPMENT_METHODS, toDate, unitForMethod } from './constants';
import { NUMBER_INPUT, SelectField, blurOnWheel, formatMoney } from './parts';
import { cbmOf, usePackageSettings } from '../../utils/usePackageSettings';
import TrackingMatches from './TrackingMatches';

export type Volumetric = { enabled?: boolean, cbm?: any, length?: any, width?: any, height?: any, factor?: number, calculatedWeight?: number, chargeableWeight?: number | string | null };
export type DomesticFee = { amount?: any, currency?: string };

export type PackageDraft = {
  open: boolean
  // Row index in the order's packages, and the saved package's id (absent on a new row)
  id: number
  _id?: string
  trackingNumber: string
  shipmentMethod: string
  locationPlace: string
  packageWeight: number | string
  measureUnit: string
  exiosPrice: number | string
  boxesCount: number | string
  arrivedAt: any
  visableForClient: boolean
  images: any[]
  // Charged by volume (spec v8): packageWeight is then the volumetric weight and the scale's
  // weight is actualWeight
  volumetric: Volumetric
  actualWeight: number | string
  // Transport to another office, charged beside the shipping
  domesticFee: DomesticFee
  // Customs clearance sold to the customer with this package (a full container, say)
  customsFee: DomesticFee
  // A delivered package is view-only for every role.
  received?: boolean
}

export const CLOSED_PACKAGE: PackageDraft = {
  open: false, id: 0, trackingNumber: '', shipmentMethod: '', locationPlace: '', packageWeight: '', measureUnit: '', exiosPrice: '',
  boxesCount: '', arrivedAt: null, visableForClient: true, images: [], volumetric: {}, actualWeight: '', domesticFee: {}, customsFee: {}, received: false,
};

type Props = {
  value: PackageDraft
  onChange: (next: PackageDraft) => void
  onClose: () => void
  // The page's change handler; every field reports to it with the row index as its id
  handleChange: any
  specialPrices?: SpecialPrices
  disabled?: boolean
  onUploadFiles?: (event: any) => Promise<any[]>
  onDeleteFile?: (file: any, packageId: string) => Promise<any[]>
  // The order being edited and its customer, to warn about a tracking number that is elsewhere
  orderId?: string
  customerId?: string
  // Moves the order to the customer who reported the tracking number as a waiting package
  onUseCustomer?: (customerId: string) => void
  // A delivered package: its transport and customs fees are still added or changed, saved on
  // their own at once (owner 2026-11-28); resolves with a message to show, rejects with the error
  onSaveFees?: (packageId: string, fees: { domesticFee: DomesticFee, customsFee: DomesticFee }) => Promise<string | void>
}

const UNITS: [string, string][] = [['KG', 'KG'], ['CBM', 'CBM']];
const NUMERIC = ['packageWeight', 'exiosPrice', 'boxesCount', 'actualWeight'];

// Reports one field of a package row to the page
export const reportPackageField = (handleChange: any, row: number | string, name: string, value: any) => (
  handleChange({ target: { id: String(row), name, value, ...(NUMERIC.includes(name) ? { inputMode: 'numeric' } : {}) } }, undefined, undefined, name)
);

// A plain titled block. Not a <fieldset>: the admin's global stylesheet draws a border on those.
const Group = ({ title, children }: { title: string, children: ReactNode }) => (
  <div className="of-group" role="group" aria-label={title}>
    <h4 className="of-group__title">{title}</h4>
    {children}
  </div>
);

// Everything about one package of the order: what it is, what it weighs and costs, where it is
const PackageDialog = ({ value, onChange, onClose, handleChange, specialPrices, disabled: formDisabled, onUploadFiles, onDeleteFile, orderId, customerId, onUseCustomer, onSaveFees }: Props) => {
  const filesRef = useRef();
  const { volumetricFactor } = usePackageSettings();
  const disabled = formDisabled || !!value.received;
  const measuresLocked = disabled;
  const savedDetailsLocked = disabled;
  // Delivered: only the fees stay open, saved by their own button (not with the invoice)
  const feesOnTheirOwn = !!value.received && !!value._id && !!onSaveFees;
  const feesDisabled = feesOnTheirOwn ? false : disabled;
  const [feeSaving, setFeeSaving] = useState(false);
  const [feeMessage, setFeeMessage] = useState<{ ok: boolean, text: string } | null>(null);
  useEffect(() => { setFeeMessage(null); }, [value._id, value.open]);
  const setFee = (patch: Partial<PackageDraft>) => {
    if (!feesOnTheirOwn) return set(patch);
    setFeeMessage(null);
    onChange({ ...value, ...patch });
  };
  const saveFees = async () => {
    if (!onSaveFees || !value._id || feeSaving) return;
    setFeeSaving(true);
    try {
      const text = await onSaveFees(value._id, { domesticFee: value.domesticFee || {}, customsFee: value.customsFee || {} });
      setFeeMessage({ ok: true, text: text || 'حُفظت الرسوم' });
    } catch (error: any) {
      setFeeMessage({ ok: false, text: error?.message || 'تعذر حفظ الرسوم' });
    } finally {
      setFeeSaving(false);
    }
  };

  // Shows the changes here and reports each one to the page under the package's row
  const set = (patch: Partial<PackageDraft>) => {
    if (disabled) return;
    onChange({ ...value, ...patch });
    Object.entries(patch).forEach(([name, next]) => reportPackageField(handleChange, value.id, name, next));
  };
  const text = (name: keyof PackageDraft) => (event: any) => set({ [name]: event.target.value });

  // Air is weighed in KG and sea is measured in CBM, so the unit follows the method
  const changeMethod = (method: string) => set({ shipmentMethod: method, ...(unitForMethod(method) ? { measureUnit: unitForMethod(method) } : {}) });

  const charge = Number(value.packageWeight || 0) * Number(value.exiosPrice || 0);
  const unit = value.measureUnit || 'unit';
  const volumetric = value.volumetric || {};
  const byVolume = !!volumetric.enabled && unit !== 'CBM';
  const cbm = cbmOf(volumetric);
  const calculatedWeight = cbm > 0 ? Math.round(cbm * (value.received && volumetric.factor ? volumetric.factor : volumetricFactor) * 100) / 100 : 0;
  const manualWeight = volumetric.chargeableWeight !== undefined && volumetric.chargeableWeight !== null;
  const fee = value.domesticFee || {};
  const customs = value.customsFee || {};

  // Changing dimensions starts a fresh calculation; any discount can then be reapplied.
  const setVolume = (patch: Volumetric) => {
    const next = { ...volumetric, ...patch, chargeableWeight: null };
    const nextCbm = cbmOf(next);
    set({ volumetric: next, ...(next.enabled && nextCbm > 0 ? { packageWeight: Math.round(nextCbm * volumetricFactor * 100) / 100 } : {}) });
  };
  const setChargeableWeight = (amount: string) => set({
    volumetric: { ...volumetric, chargeableWeight: amount === '' ? null : amount },
    packageWeight: amount === '' ? calculatedWeight : amount,
  });
  const toggleVolume = (enabled: boolean) => {
    if (enabled) {
      const nextCbm = cbmOf(volumetric);
      set({ volumetric: { ...volumetric, enabled, chargeableWeight: null }, actualWeight: value.actualWeight || value.packageWeight, ...(nextCbm > 0 ? { packageWeight: Math.round(nextCbm * volumetricFactor * 100) / 100 } : {}) });
    } else {
      set({ volumetric: { ...volumetric, enabled, chargeableWeight: null }, packageWeight: value.actualWeight || value.packageWeight });
    }
  };

  return (
    <Dialog fullWidth maxWidth="md" open={value.open} onClose={onClose}>
      <DialogTitle className="of-dialog__title">
        <div>
          Package {value.id + 1}
          {value.trackingNumber && <span className="of-dialog__sub">{value.trackingNumber}</span>}
        </div>
        <IconButton aria-label="Close" onClick={onClose} size="small"><MdClose /></IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Group title="Package">
          <div className="of-grid of-grid--3">
            <TextField label="Tracking number" value={value.trackingNumber || ''} onChange={text('trackingNumber')} disabled={savedDetailsLocked} autoFocus={!savedDetailsLocked} />
            <SelectField label="Shipment method" name="shipmentMethod" options={SHIPMENT_METHODS} value={value.shipmentMethod} onChange={(event) => changeMethod(event.target.value)} disabled={disabled} />
            <TextField label="Boxes count" type="number" inputProps={{ ...NUMBER_INPUT, step: 1 }} onWheel={blurOnWheel} value={value.boxesCount ?? ''} onChange={text('boxesCount')} disabled={savedDetailsLocked} />
          </div>
          {value.open && !value.received && <TrackingMatches number={value.trackingNumber} orderId={orderId} customerId={customerId} method={value.shipmentMethod} onUseCustomer={disabled ? undefined : onUseCustomer} />}
        </Group>

        <Group title="Weight and price">
          <div className="of-grid of-grid--3">
            {byVolume
              ? <TextField label="Actual weight (scale)" type="number" inputProps={NUMBER_INPUT} onWheel={blurOnWheel} value={value.actualWeight ?? ''} onChange={text('actualWeight')} disabled={measuresLocked} helperText={`Charged on ${value.packageWeight || 0} KG (volumetric)`} />
              : <TextField label="Weight" type="number" inputProps={NUMBER_INPUT} onWheel={blurOnWheel} value={value.packageWeight ?? ''} onChange={text('packageWeight')} disabled={measuresLocked} />}
            <SelectField label="Unit" name="measureUnit" options={UNITS} value={value.measureUnit} onChange={(event) => set({ measureUnit: event.target.value })} disabled={measuresLocked} />
            <TextField
              label={`Exios price per ${unit}`} type="number" inputProps={NUMBER_INPUT} onWheel={blurOnWheel} value={value.exiosPrice ?? ''} onChange={text('exiosPrice')} disabled={savedDetailsLocked}
              InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
            />
          </div>
          <SpecialPricePicker
            prices={specialPrices}
            mode={getShippingMode(value.measureUnit, value.shipmentMethod)}
            selected={value.exiosPrice}
            onPick={(price: number) => set({ exiosPrice: price })}
            disabled={savedDetailsLocked}
          />
          {unit !== 'CBM' && (
            <FormControlLabel
              className="of-switch"
              label={`Charge by volumetric weight (CBM x ${volumetricFactor})`}
              control={<Checkbox checked={!!volumetric.enabled} onChange={(event) => toggleVolume(event.target.checked)} disabled={measuresLocked} />}
            />
          )}
          {byVolume && (
            <div className="of-grid of-grid--3">
              <TextField label="Volume (CBM)" type="number" inputProps={NUMBER_INPUT} onWheel={blurOnWheel} value={volumetric.cbm ?? ''} onChange={(event) => setVolume({ cbm: event.target.value })} disabled={measuresLocked}
                helperText={!Number(volumetric.cbm) && cbm > 0 ? `${cbm.toFixed(4)} CBM from the dimensions` : 'Or type the dimensions'} />
              <TextField label="Calculated volumetric weight (KG)" value={calculatedWeight || ''} disabled helperText="الوزن الأصلي المحسوب من المتر المكعب" />
              <div>
                <TextField fullWidth label="Chargeable weight (KG)" type="number" inputProps={{ ...NUMBER_INPUT, min: .01 }} onWheel={blurOnWheel} value={manualWeight ? volumetric.chargeableWeight : calculatedWeight || ''} onChange={event => setChargeableWeight(event.target.value)} disabled={measuresLocked || !calculatedWeight}
                  error={manualWeight && (!Number.isFinite(Number(volumetric.chargeableWeight)) || Number(volumetric.chargeableWeight) <= 0)} helperText="يمكن تعديل وزن الفوترة لتطبيق تخفيض للعميل" />
                {manualWeight && <Button size="small" type="button" disabled={measuresLocked} onClick={() => setChargeableWeight('')}>الرجوع للحساب التلقائي</Button>}
              </div>
              {(['length', 'width', 'height'] as const).map((side) => (
                <TextField key={side} label={`${side[0].toUpperCase()}${side.slice(1)} (cm)`} type="number" inputProps={NUMBER_INPUT} onWheel={blurOnWheel} value={volumetric[side] ?? ''}
                  onChange={(event) => setVolume({ [side]: event.target.value, cbm: '' })} disabled={measuresLocked} />
              ))}
            </div>
          )}
          <div className="of-charge">
            <span>Shipping charge for the customer{byVolume ? ' (volumetric)' : ''}</span>
            <strong>{value.packageWeight || 0} {value.measureUnit} x {formatMoney(Number(value.exiosPrice || 0))} = {formatMoney(charge)}</strong>
          </div>
        </Group>

        <Group title="Where it is">
          <div className="of-grid of-grid--2">
            <LocalizationProvider dateAdapter={AdapterDateFns}>
              <DatePicker
                label="Arrived at origin warehouse" inputFormat="dd/MM/yyyy" value={toDate(value.arrivedAt)} disabled={savedDetailsLocked}
                renderInput={(params: any) => <TextField {...params} helperText="Our warehouse abroad (China, UAE, Turkey), not Libya" />}
                onChange={(date) => set({ arrivedAt: date })}
              />
            </LocalizationProvider>
            <TextField label="Placed at" value={value.locationPlace || ''} onChange={text('locationPlace')} disabled={disabled} helperText="Shelf or spot where the package is kept" />
          </div>
          <FormControlLabel
            className="of-switch"
            label="The customer can see this package"
            control={<Switch checked={value.visableForClient !== false} onChange={(event) => set({ visableForClient: event.target.checked })} disabled={disabled} />}
          />
        </Group>

        <Group title="Transport to another office (optional)">
          <div className="of-grid of-grid--3">
            <TextField label="Transport fee" type="number" inputProps={NUMBER_INPUT} onWheel={blurOnWheel} value={fee.amount ?? ''} onChange={(event) => setFee({ domesticFee: { currency: fee.currency || 'LYD', amount: event.target.value } })} disabled={feesDisabled || feeSaving}
              helperText="Charged on this package beside its shipping, when the office sends it on" />
            <TextField select label="Currency" value={fee.currency || 'LYD'} onChange={(event) => setFee({ domesticFee: { amount: fee.amount, currency: event.target.value } })} disabled={feesDisabled || feeSaving}>
              <MenuItem value="LYD">LYD</MenuItem>
              <MenuItem value="USD">USD</MenuItem>
            </TextField>
          </div>
        </Group>

        <Group title="Customs clearance sold to the customer (optional)">
          <div className="of-grid of-grid--3">
            <TextField label="Customs clearance price" type="number" inputProps={NUMBER_INPUT} onWheel={blurOnWheel} value={customs.amount ?? ''} onChange={(event) => setFee({ customsFee: { currency: customs.currency || 'LYD', amount: event.target.value } })} disabled={feesDisabled || feeSaving}
              helperText="What the customer pays for the clearance, beside the shipping. The agent's invoice is entered in accounting (supplier bill, line kind: customs)" />
            <TextField select label="Currency" value={customs.currency || 'LYD'} onChange={(event) => setFee({ customsFee: { amount: customs.amount, currency: event.target.value } })} disabled={feesDisabled || feeSaving}>
              <MenuItem value="LYD">LYD</MenuItem>
              <MenuItem value="USD">USD</MenuItem>
            </TextField>
          </div>
        </Group>

        {feesOnTheirOwn && (
          <div className="of-group" dir="rtl">
            <p className="of-empty">الطرد مُسلَّم: الرسوم وحدها تُعدَّل وتُحفظ بهذا الزر مباشرة. غير المدفوع منها يبقى على العميل ويُدفع من تبويب Payments، وإذا خُفِّض رسم مدفوع يرجع الزائد لمحفظته.</p>
            <Button variant="contained" type="button" onClick={saveFees} disabled={feeSaving}>{feeSaving ? 'جارٍ الحفظ…' : 'حفظ الرسوم'}</Button>
            {feeMessage && <Alert className="mt-2" severity={feeMessage.ok ? 'success' : 'error'}>{feeMessage.text}</Alert>}
          </div>
        )}

        <Group title="Files">
          {disabled ? <FilesPreviewers previewFiles={value.images || []} files={value.images || []} /> : value._id && onUploadFiles ? (
            <ImageUploader
              id={value._id}
              inputFileRef={filesRef}
              fileUploaderHandler={async (event: any) => onChange({ ...value, images: await onUploadFiles(event) })}
              previewFiles={value.images || []}
              deleteImage={onDeleteFile ? async (file: any) => onChange({ ...value, images: await onDeleteFile(file, value._id!) }) : undefined}
            />
          ) : (
            <p className="of-empty">Files can be attached after the package is saved. Press Done, save the invoice, then open the package again.</p>
          )}
        </Group>
      </DialogContent>

      <DialogActions>
        <span className="of-dialog__hint">Changes are kept with the form and stored when you save the invoice.</span>
        <Button variant="contained" onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  );
};

export default PackageDialog;
