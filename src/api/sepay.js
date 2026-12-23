import { api } from './client';
import { getAccessToken, refreshAccessToken } from './auth';

const BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8084').replace(/\/+$/, '');
const POLL_INTERVAL_MS = Math.max(
  2000,
  Number(import.meta.env.VITE_SEPAY_POLL_INTERVAL_MS) || 4000
);

export const SEPAY_CONFIG = {
  pollIntervalMs: POLL_INTERVAL_MS,
};

/**
 * Phương án B:
 * Gửi bản nháp đơn hàng lên BE để tạo phiên thanh toán SePay (PENDING),
 * sinh mã nội dung chuyển khoản duy nhất và link ảnh VietQR.
 * Khi SePay bắn Webhook về BE, BE sẽ tự chốt đơn hàng & trừ kho,
 * rồi đẩy sự kiện PAID kèm SaleOrderResponse qua SSE sang FE.
 */
export function createSepayIntent(orderDraft) {
  return api.post('/api/v1/payments/sepay/intents', orderDraft);
}

/**
 * Kiểm tra trạng thái phiên thanh toán SePay (dùng làm fallback polling & nút "Kiểm tra ngay").
 */
export function getSepayIntentStatus(paymentCode) {
  return api.get(`/api/v1/payments/sepay/intents/${encodeURIComponent(paymentCode)}`);
}

/**
 * Hủy phiên thanh toán đang chờ (khi thu ngân đóng modal hoặc đổi sang Tiền mặt).
 */
export function cancelSepayIntent(paymentCode) {
  if (!paymentCode) return Promise.resolve(null);
  return api.post(`/api/v1/payments/sepay/intents/${encodeURIComponent(paymentCode)}/cancel`);
}

function parseSseBlock(block) {
  const lines = block.split(/\r?\n/);
  let event = 'message';
  const dataLines = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  const rawData = dataLines.join('\n');
  let data = rawData;
  try {
    data = JSON.parse(rawData);
  } catch {
    // giữ nguyên chuỗi nếu không phải JSON
  }
  return { event, data };
}

/**
 * Mở kết nối SSE (Server-Sent Events) có gắn Bearer JWT để lắng nghe
 * tín hiệu thanh toán real-time từ BE (`GET /api/v1/payments/sepay/stream?code=...`).
 *
 * Trả về hàm `close()` để ngắt kết nối khi đóng modal hoặc đổi phương thức.
 */
export function subscribeSepayStream(
  paymentCode,
  { onConnected, onPaid, onFailed, onExpired, onError } = {}
) {
  const controller = new AbortController();
  let closed = false;

  const dispatchEvent = (evtName, payload) => {
    const status = String(payload?.status || evtName || '').toUpperCase();
    if (status === 'PAID' || status === 'COMPLETED') {
      onPaid?.(payload);
    } else if (status === 'FAILED') {
      onFailed?.(payload);
    } else if (status === 'EXPIRED' || status === 'CANCELLED') {
      onExpired?.(payload);
    } else if (status === 'CONNECTED') {
      onConnected?.(payload);
    }
  };

  (async () => {
    try {
      let token = getAccessToken();
      const url = `${BASE_URL}/api/v1/payments/sepay/stream?code=${encodeURIComponent(paymentCode)}`;

      const openFetch = (tk) =>
        fetch(url, {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream',
            'Accept-Language': 'vi',
            ...(tk ? { Authorization: `Bearer ${tk}` } : {}),
          },
          credentials: 'include',
          signal: controller.signal,
        });

      let res = await openFetch(token);
      if (res.status === 401) {
        const refreshed = await refreshAccessToken().catch(() => null);
        if (refreshed) {
          token = refreshed;
          res = await openFetch(token);
        }
      }

      if (!res.ok || !res.body) {
        throw new Error(`SSE HTTP ${res.status}`);
      }

      onConnected?.();

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE phân tách mỗi event bằng dòng trống (\n\n hoặc \r\n\r\n)
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() || '';
        for (const block of parts) {
          const parsed = parseSseBlock(block);
          if (parsed) {
            dispatchEvent(parsed.event, parsed.data);
          }
        }
      }
    } catch (err) {
      if (!closed && err?.name !== 'AbortError') {
        onError?.(err);
      }
    }
  })();

  return () => {
    closed = true;
    controller.abort();
  };
}
