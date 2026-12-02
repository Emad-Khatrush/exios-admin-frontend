import api from '../../api';
import { RawRow } from './readWorkbook';
import { ImportBatch, ImportSummary } from './types';

// The smart shipment import API (Exios-Api/routes/shipmentImports.js)

export type BatchEdit = {
  rows?: ({ _id: string } & Record<string, unknown>)[]
  groups?: ({ key: string } & Record<string, unknown>)[]
  addRows?: RawRow[]
  removeRowIds?: string[]
  settings?: Record<string, unknown>
  // One order per package, or back to one order (owner 2026-12-02)
  split?: { baseKey: string, separate: boolean }[]
};

const data = async <T>(request: Promise<any>): Promise<T> => (await request).data as T;

export const createImport = (body: { fileName: string, settings: { country: string, activityText: string }, rows: RawRow[] }) =>
  data<ImportBatch>(api.post('shipment-imports', body));
export const listImports = (days = 30) => data<ImportSummary[]>(api.get('shipment-imports', { days }));
export const getImport = (id: string) => data<ImportBatch>(api.get(`shipment-imports/${id}`));
export const editImport = (id: string, edit: BatchEdit) => data<ImportBatch>(api.update(`shipment-imports/${id}`, edit));
// Only a batch none of whose orders was created (the API checks)
export const deleteImport = (id: string) => api.delete(`shipment-imports/${id}`, {});
export const startCreate = (id: string) => api.post(`shipment-imports/${id}/create`, {});
export const startSend = (id: string) => api.post(`shipment-imports/${id}/send`, {});
export const editMessage = (id: string, messageId: string, body: { text?: string, status?: 'pending' | 'skipped' }) =>
  data<ImportBatch>(api.update(`shipment-imports/${id}/messages/${messageId}`, body));
// target: a package's photos { rowId } or the order's admin photos { groupKey }
export type PhotoTarget = { rowId: string } | { groupKey: string };
export const deleteRowImage = (id: string, target: PhotoTarget, path: string) =>
  data<ImportBatch>(api.delete(`shipment-imports/${id}/files`, { ...target, path }));

// Photos go as multipart through fetchFormData (never api.post: axios would send JSON)
export const uploadRowImages = async (id: string, target: PhotoTarget, files: File[]): Promise<ImportBatch> => {
  const body = new FormData();
  files.forEach((file) => body.append('files', file));
  Object.entries(target).forEach(([key, value]) => body.append(key, value));
  const response: any = await api.fetchFormData(`shipment-imports/${id}/files`, 'POST', body);
  if (response instanceof Error || response?.success === false || !response?._id) throw new Error(response?.message || 'تعذر رفع الصور');
  return response as ImportBatch;
};
