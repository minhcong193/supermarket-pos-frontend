import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { authApi, branchesApi, shiftsApi, storeApi } from '../api/services';
import {
  clearTokens,
  exchangeCodeForToken,
  getAccessToken,
  isTokenExpired,
  logoutKeycloak,
  parseJwt,
  redirectToKeycloakLogin,
  refreshAccessToken,
} from '../api/auth';
import { useToast } from '../components/ToastContext';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const { toast } = useToast();
  const [authReady, setAuthReady] = useState(false);
  const [userInfo, setUserInfo] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [storeConfig, setStoreConfig] = useState(null);
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState(1);
  const [currentShift, setCurrentShift] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('pos_theme') || 'light');
  const [loadingBootstrap, setLoadingBootstrap] = useState(false);
  const initRan = useRef(false);

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('pos_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const hasPerm = useCallback((perm) => permissions.includes(perm), [permissions]);
  const hasAnyPerm = useCallback(
    (permList) => Array.isArray(permList) && permList.some((p) => permissions.includes(p)),
    [permissions]
  );
  const canViewCost = permissions.includes('product_cost.view');

  const refreshShift = useCallback(async () => {
    try {
      const sh = await shiftsApi.current();
      setCurrentShift(sh || null);
    } catch {
      setCurrentShift(null);
    }
  }, []);

  const refreshPosConfig = useCallback(async () => {
    try {
      const cfg = await storeApi.posConfig();
      setStoreConfig(cfg);
    } catch {
      // ignore polling error
    }
  }, []);

  const bootstrap = useCallback(async () => {
    setLoadingBootstrap(true);
    try {
      // 1. Luôn gọi /api/v1/role-permissions/me trước để xác định quyền
      const permsRaw = await authApi.myPermissions().catch(() => []);
      const perms = Array.isArray(permsRaw) ? permsRaw : [];
      setPermissions(perms);

      // 2. Chỉ gọi các API khởi tạo mà user có quyền
      const [cfg, branchList, sh] = await Promise.all([
        storeApi.posConfig().catch(() => null),
        perms.includes('branch.view') ? branchesApi.list().catch(() => []) : Promise.resolve([]),
        perms.includes('shift.view') ? shiftsApi.current().catch(() => null) : Promise.resolve(null),
      ]);
      if (cfg) setStoreConfig(cfg);
      if (Array.isArray(branchList) && branchList.length > 0) {
        setBranches(branchList);
        setBranchId((prev) =>
          branchList.some((b) => b.id === prev) ? prev : branchList[0].id
        );
      }
      setCurrentShift(sh || null);
    } catch (err) {
      toast(err.message || 'Không thể tải dữ liệu khởi tạo.', 'bad');
    } finally {
      setLoadingBootstrap(false);
    }
  }, [toast]);

  // Kiểm tra Keycloak callback (?code=...) hoặc access_token trong localStorage.
  // Nếu không có access_token -> tự động redirect sang trang đăng nhập Keycloak mặc định.
  useEffect(() => {
    if (initRan.current) return;
    initRan.current = true;

    async function initAuth() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');

      if (code) {
        try {
          await exchangeCodeForToken(code);
          // Xóa ?code=... khỏi URL
          window.history.replaceState({}, document.title, window.location.pathname || '/');
        } catch (err) {
          clearTokens();
          redirectToKeycloakLogin();
          return;
        }
      }

      let token = getAccessToken();
      if (token && isTokenExpired(token)) {
        token = await refreshAccessToken().catch(() => null);
      }

      if (!token) {
        redirectToKeycloakLogin();
        return;
      }

      const claims = parseJwt(token);
      setUserInfo({
        username: claims?.preferred_username || claims?.sub || 'User',
        name: claims?.name || claims?.preferred_username || 'Người dùng',
      });
      setAuthReady(true);
    }

    initAuth();
  }, []);

  useEffect(() => {
    if (authReady) {
      bootstrap();
    }
  }, [authReady, bootstrap]);

  // POS config polling every 60 seconds per API_SPECIFICATION.md Section 4.1
  useEffect(() => {
    if (!authReady) return;
    const id = setInterval(refreshPosConfig, 60000);
    return () => clearInterval(id);
  }, [authReady, refreshPosConfig]);

  const logout = useCallback(() => {
    logoutKeycloak();
  }, []);

  const activeBranch =
    branches.find((b) => b.id === branchId) ||
    branches[0] || { id: 1, name: 'Chi nhánh chính', code: 'CN01' };

  return (
    <AppContext.Provider
      value={{
        authReady,
        userInfo,
        logout,
        permissions,
        hasPerm,
        hasAnyPerm,
        canViewCost,
        storeConfig,
        setStoreConfig,
        refreshPosConfig,
        branches,
        setBranches,
        branchId,
        setBranchId,
        activeBranch,
        currentShift,
        setCurrentShift,
        refreshShift,
        theme,
        toggleTheme,
        loadingBootstrap,
        bootstrap,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
