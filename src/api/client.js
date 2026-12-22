import { API_ERROR_MESSAGES } from '../utils/constants';
import {
  clearTokens, getAccessToken, redirectToKeycloakLogin, refreshAccessToken
} from './auth';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8084';

export class ApiError extends Error {
  constructor({ status, code, message, result }) {
    super(message || API_ERROR_MESSAGES[code] || 'Có lỗi xảy ra khi gọi máy chủ.');
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.result = result;
  }
}

function buildUrl(path, params) {
  const url = new URL(path.startsWith('http') ? path : `${BASE_URL}${path}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    });
  }
  return url.toString();
}

async function doFetch(method, path, { params, body, isFormData = false, token }) {
  const headers = {
    'Accept-Language': 'vi',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  return fetch(buildUrl(path, params), {
    method,
    headers,
    credentials: 'include',
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });
}

export async function apiRequest(method, path, { params, body, isFormData = false } = {}) {
  let token = getAccessToken();
  if (!token) {
    redirectToKeycloakLogin();
    throw new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'Chưa có access_token.' });
  }

  let res;
  try {
    res = await doFetch(method, path, { params, body, isFormData, token });
  } catch {
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: `Không thể kết nối tới Backend (${BASE_URL}). Kiểm tra server đang chạy và cấu hình CORS.`,
      result: null,
    });
  }

  // Nếu 401 -> thử refresh token 1 lần, nếu vẫn không có thì redirect về trang đăng nhập Keycloak
  if (res.status === 401) {
    const newToken = await refreshAccessToken().catch(() => null);
    if (newToken) {
      res = await doFetch(method, path, { params, body, isFormData, token: newToken });
    }
    if (res.status === 401) {
      clearTokens();
      redirectToKeycloakLogin();
      throw new ApiError({
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Phiên đăng nhập đã hết hạn. Đang chuyển về trang đăng nhập Keycloak...',
        result: null,
      });
    }
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    throw new ApiError({
      status: res.status,
      code: payload?.code || `HTTP_${res.status}`,
      message: payload?.message || API_ERROR_MESSAGES[payload?.code] || res.statusText,
      result: payload?.result ?? null,
    });
  }

  // Standard BaseResponse<T>: { status: 200, code: "00", message, result }
  if (payload && typeof payload === 'object' && 'result' in payload && 'code' in payload) {
    return payload.result;
  }
  return payload;
}

export const api = {
  get: (path, params) => apiRequest('GET', path, { params }),
  post: (path, body, params) => apiRequest('POST', path, { body, params }),
  put: (path, body, params) => apiRequest('PUT', path, { body, params }),
  del: (path, params) => apiRequest('DELETE', path, { params }),
  upload: (path, formData) => apiRequest('POST', path, { body: formData, isFormData: true }),
};
