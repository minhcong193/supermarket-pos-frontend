export const formatNumber = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '0';
  return Math.round(Number(n)).toLocaleString('vi-VN');
};

export const formatQty = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '0';
  const num = Number(n);
  return Number.isInteger(num)
    ? num.toLocaleString('vi-VN')
    : num.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
};

export const formatMoney = (n) => `${formatNumber(n)} ₫`;

export const parseMoney = (s) => {
  if (typeof s === 'number') return Number.isNaN(s) ? NaN : s;
  const v = String(s ?? '').replace(/[^\d]/g, '');
  return v === '' ? NaN : Number(v);
};

export const pad = (n, w = 2) => String(n).padStart(w, '0');

export const toDate = (d) => (d instanceof Date ? d : new Date(d));

export const formatTime = (d) => {
  if (!d) return '—';
  const dt = toDate(d);
  return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
};

export const formatDate = (d) => {
  if (!d) return '—';
  const dt = toDate(d);
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()}`;
};

export const formatDateISO = (d) => {
  const dt = toDate(d);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
};

export const formatDateTime = (d) => {
  if (!d) return '—';
  return `${formatTime(d)} · ${formatDate(d)}`;
};

export const normalizeVi = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

export const generateUUID = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const DOW_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
