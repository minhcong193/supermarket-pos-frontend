const KEYCLOAK_URL = import.meta.env.VITE_KEYCLOAK_URL || 'http://localhost:8180';
const KEYCLOAK_REALM = import.meta.env.VITE_KEYCLOAK_REALM || 'supermaker-pos';
const KEYCLOAK_CLIENT_ID = import.meta.env.VITE_KEYCLOAK_CLIENT_ID || 'pos-web';
const REDIRECT_URI = import.meta.env.VITE_REDIRECT_URI || 'http://localhost:4200/';

const TOKEN_KEY = 'access_token';
const REFRESH_KEY = 'refresh_token';
const ID_TOKEN_KEY = 'id_token';

export function getKeycloakAuthUrl() {
  return (
    `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/auth` +
    `?client_id=${encodeURIComponent(KEYCLOAK_CLIENT_ID)}` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&response_type=code&scope=openid`
  );
}

export function redirectToKeycloakLogin() {
  window.location.href = getKeycloakAuthUrl();
}

export function getAccessToken() {
  return (
    localStorage.getItem(TOKEN_KEY) ||
    sessionStorage.getItem(TOKEN_KEY) ||
    localStorage.getItem('pos_access_token') ||
    ''
  );
}

export function saveTokens({ access_token, refresh_token, id_token }) {
  if (access_token) localStorage.setItem(TOKEN_KEY, access_token);
  if (refresh_token) localStorage.setItem(REFRESH_KEY, refresh_token);
  if (id_token) localStorage.setItem(ID_TOKEN_KEY, id_token);
}

export function clearTokens() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(ID_TOKEN_KEY);
  localStorage.removeItem('pos_access_token');
  localStorage.removeItem('pos_api_mode');
  sessionStorage.removeItem(TOKEN_KEY);
}

export function parseJwt(token) {
  if (!token) return null;
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function isTokenExpired(token) {
  const payload = parseJwt(token);
  if (!payload || !payload.exp) return false;
  return Date.now() >= payload.exp * 1000 - 10000;
}

/**
 * Đổi authorization code từ Keycloak callback (?code=...) lấy access_token
 */
export async function exchangeCodeForToken(code) {
  const tokenUrl = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token`;
  const form = new URLSearchParams();
  form.set('grant_type', 'authorization_code');
  form.set('client_id', KEYCLOAK_CLIENT_ID);
  form.set('redirect_uri', REDIRECT_URI);
  form.set('code', code);

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Không thể đổi mã code lấy access_token.');
  }
  saveTokens(data);
  return data;
}

/**
 * Thử refresh access_token nếu có refresh_token
 */
export async function refreshAccessToken() {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return null;

  const tokenUrl = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/token`;
  const form = new URLSearchParams();
  form.set('grant_type', 'refresh_token');
  form.set('client_id', KEYCLOAK_CLIENT_ID);
  form.set('refresh_token', refreshToken);

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    clearTokens();
    return null;
  }
  saveTokens(data);
  return data.access_token;
}

/**
 * Đăng xuất: xóa token local và gọi Keycloak logout rồi quay về app (tự redirect sang màn đăng nhập Keycloak)
 */
export function logoutKeycloak() {
  const idToken = localStorage.getItem(ID_TOKEN_KEY);
  clearTokens();
  const params = new URLSearchParams({
    client_id: KEYCLOAK_CLIENT_ID,
    post_logout_redirect_uri: REDIRECT_URI,
  });
  if (idToken) params.set('id_token_hint', idToken);
  window.location.href = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/logout?${params.toString()}`;
}
