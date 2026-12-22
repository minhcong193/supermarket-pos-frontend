import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from './components/ToastContext';
import { AppProvider, useApp } from './context/AppContext';
import { filterVisibleNav } from './utils/permissions';
import { NoPermission } from './components/UI';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import PosPage from './pages/PosPage';
import OrdersPage from './pages/OrdersPage';
import ProductsPage from './pages/ProductsPage';
import InventoryPage from './pages/InventoryPage';
import PartnersPage from './pages/PartnersPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';

function RequirePerm({ anyPerms, children }) {
  const { hasAnyPerm, loadingBootstrap } = useApp();
  if (loadingBootstrap) {
    return (
      <div className="card" style={{ padding: 24, textAlign: 'center' }}>
        <span className="muted">Đang tải quyền truy cập…</span>
      </div>
    );
  }
  if (!hasAnyPerm(anyPerms)) {
    return <NoPermission message="Tài khoản của bạn chưa được cấp quyền truy cập chức năng này." />;
  }
  return children;
}

function DefaultLanding() {
  const { permissions, loadingBootstrap } = useApp();
  if (loadingBootstrap) {
    return (
      <div className="card" style={{ padding: 24, textAlign: 'center' }}>
        <span className="muted">Đang tải quyền truy cập…</span>
      </div>
    );
  }
  const visible = filterVisibleNav(permissions);
  if (visible.length === 0) {
    return <NoPermission message="Tài khoản chưa được gán quyền nào trong hệ thống." />;
  }
  if (visible[0].to === '/') {
    return <DashboardPage />;
  }
  return <Navigate to={visible[0].to} replace />;
}

function AppRoutes() {
  const { authReady } = useApp();

  if (!authReady) {
    return (
      <div className="login-shell">
        <div className="card" style={{ textAlign: 'center', padding: 28 }}>
          <p className="muted">Đang xác thực phiên đăng nhập Keycloak…</p>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<DefaultLanding />} />
        <Route
          path="/pos"
          element={
            <RequirePerm anyPerms={['order.create', 'shift.create']}>
              <PosPage />
            </RequirePerm>
          }
        />
        <Route
          path="/orders"
          element={
            <RequirePerm anyPerms={['order.view', 'return.view']}>
              <OrdersPage />
            </RequirePerm>
          }
        />
        <Route
          path="/products"
          element={
            <RequirePerm anyPerms={['product.view']}>
              <ProductsPage />
            </RequirePerm>
          }
        />
        <Route
          path="/inventory"
          element={
            <RequirePerm anyPerms={['purchase.view', 'stocktake.view', 'disposal.view', 'stock.view']}>
              <InventoryPage />
            </RequirePerm>
          }
        />
        <Route
          path="/partners"
          element={
            <RequirePerm anyPerms={['customer.view', 'supplier.view']}>
              <PartnersPage />
            </RequirePerm>
          }
        />
        <Route
          path="/reports"
          element={
            <RequirePerm anyPerms={['report_sales.view', 'report_stock.view']}>
              <ReportsPage />
            </RequirePerm>
          }
        />
        <Route
          path="/settings"
          element={
            <RequirePerm anyPerms={['store.view', 'branch.view', 'staff.view', 'role.view']}>
              <SettingsPage />
            </RequirePerm>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AppProvider>
          <AppRoutes />
        </AppProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
