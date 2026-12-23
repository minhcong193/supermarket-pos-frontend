import React, { useState, useMemo } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Clock, AlertTriangle, Sun, Moon, LogOut, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { filterVisibleNav, NAV_ITEMS } from '../utils/permissions';
import { formatTime } from '../utils/format';
import CloseShiftModal from './CloseShiftModal';

export default function Layout() {
  const {
    userInfo, logout, permissions, hasPerm,
    storeConfig, branches, branchId, setBranchId, activeBranch,
    currentShift, theme, toggleTheme,
  } = useApp();
  const location = useLocation();
  const [closeShiftOpen, setCloseShiftOpen] = useState(false);

  const visibleNav = useMemo(() => filterVisibleNav(permissions), [permissions]);

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) || visibleNav[0] || NAV_ITEMS[0];

  return (
    <div className="app">
      <aside className="side" aria-label="Điều hướng chính">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            {(storeConfig?.name || 'HX').slice(0, 2).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-name">{storeConfig?.name || 'HX POS'}</div>
            <div className="brand-sub">{activeBranch?.name || 'Chi nhánh chính'}</div>
          </div>
        </div>

        <nav className="nav">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => (isActive ? 'active' : '')}
              >
                <Icon size={18} className="ic" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="side-foot">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <User size={14} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <b style={{ color: 'var(--side-strong)' }}>{userInfo?.name || userInfo?.username || 'User'}</b>
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1, background: 'rgba(255,255,255,.07)', borderColor: 'rgba(255,255,255,.14)', color: 'var(--side-strong)' }}
              onClick={toggleTheme}
              title="Đổi giao diện Sáng / Tối"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              {theme === 'dark' ? 'Sáng' : 'Tối'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1, background: 'rgba(255,255,255,.07)', borderColor: 'rgba(255,255,255,.14)', color: 'var(--side-strong)' }}
              onClick={logout}
              title="Đăng xuất khỏi Keycloak"
            >
              <LogOut size={14} />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="tb-title">
            <h1>{currentNav.label}</h1>
            {currentNav.desc && <p>{currentNav.desc}</p>}
          </div>
          <div className="tb-right">
            {hasPerm('branch.view') && branches.length > 0 && (
              <label className="role" htmlFor="branchSel">
                Chi nhánh
                <select
                  id="branchSel"
                  className="input input-sm"
                  value={branchId}
                  onChange={(e) => setBranchId(Number(e.target.value))}
                >
                  {branches
                    .filter((b) => b.active !== false)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} · {b.name}
                      </option>
                    ))}
                </select>
              </label>
            )}

            {hasPerm('shift.view') &&
              (currentShift ? (
                <>
                  <span className={`status ${currentShift.over24Hours ? 'bad' : 'ok'}`}>
                    <Clock size={15} /> Ca mở {formatTime(currentShift.openedAt)} · {currentShift.employeeName}
                  </span>
                  {hasPerm('shift.update') && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setCloseShiftOpen(true)}
                    >
                      Đóng ca
                    </button>
                  )}
                </>
              ) : (
                <span className="status warn">
                  <AlertTriangle size={15} /> Chưa mở ca
                </span>
              ))}

            <button
              type="button"
              className="btn btn-sm"
              onClick={logout}
              title="Đăng xuất khỏi hệ thống"
            >
              <LogOut size={14} /> Đăng xuất
            </button>
          </div>
        </header>

        <main className="view-main">
          <Outlet />
        </main>
      </div>

      <CloseShiftModal open={closeShiftOpen} onClose={() => setCloseShiftOpen(false)} />
    </div>
  );
}
