import React, { useEffect, useState, useCallback } from 'react';
import { branchesApi, employeesApi, rolesApi, storeApi } from '../api/services';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/ToastContext';
import { ConfirmDialog, Modal, NoPermission } from '../components/UI';
import {
  BUSINESS_TYPES, EMPLOYEE_STATUS_META, PAPER_SIZES, ROUNDING_UNITS, VAT_MODES
} from '../utils/constants';
import { Plus, Printer, Check, X, Building2, Trash2, Shield, Search } from 'lucide-react';

function extractPermKeys(raw, functionsList = [], actionsList = []) {
  const keys = new Set();
  const fnIdByCode = {};
  functionsList.forEach((f) => {
    if (f?.code != null && f?.id != null) fnIdByCode[String(f.code).toLowerCase()] = f.id;
  });
  const actIdByCode = {};
  actionsList.forEach((a) => {
    if (a?.code != null && a?.id != null) actIdByCode[String(a.code).toLowerCase()] = a.id;
  });

  const resolveFnId = (idVal, codeVal) => {
    if (idVal != null && idVal !== '') return idVal;
    if (codeVal != null) return fnIdByCode[String(codeVal).toLowerCase()] ?? null;
    return null;
  };
  const resolveActId = (idVal, codeVal) => {
    if (idVal != null && idVal !== '') return idVal;
    if (codeVal != null) return actIdByCode[String(codeVal).toLowerCase()] ?? null;
    return null;
  };
  const addFromPermString = (str) => {
    const parts = String(str).trim().split('.');
    if (parts.length >= 2) {
      const aCode = parts.pop();
      const fCode = parts.join('.');
      const fid = resolveFnId(null, fCode);
      const aid = resolveActId(null, aCode);
      if (fid != null && aid != null) keys.add(`${fid}:${aid}`);
    }
  };

  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.permissions)
      ? raw.permissions
      : Array.isArray(raw?.rolePermissions)
        ? raw.rolePermissions
        : Array.isArray(raw?.content)
          ? raw.content
          : Array.isArray(raw?.data)
            ? raw.data
            : [];

  list.forEach((item) => {
    if (typeof item === 'string') {
      addFromPermString(item);
      return;
    }
    if (!item || typeof item !== 'object') return;

    const permStr = item.permissionCode || item.permission || (typeof item.code === 'string' && item.code.includes('.') ? item.code : null);
    if (typeof permStr === 'string' && permStr.includes('.')) {
      addFromPermString(permStr);
      return;
    }

    const fid = resolveFnId(
      item.functionId ?? item.function_id ?? item.function?.id ?? item.id?.functionId ?? (Array.isArray(item.actions) ? item.id : null),
      item.functionCode ?? item.function_code ?? item.function?.code ?? (Array.isArray(item.actions) ? item.code : null)
    );
    if (fid == null) return;

    if (Array.isArray(item.actionIds)) {
      item.actionIds.forEach((aid) => {
        if (aid != null) keys.add(`${fid}:${aid}`);
      });
      return;
    }
    if (Array.isArray(item.actionCodes)) {
      item.actionCodes.forEach((ac) => {
        const aid = resolveActId(null, ac);
        if (aid != null) keys.add(`${fid}:${aid}`);
      });
      return;
    }
    if (Array.isArray(item.actions)) {
      item.actions.forEach((act) => {
        const aid = typeof act === 'object'
          ? resolveActId(act?.id ?? act?.actionId, act?.code ?? act?.actionCode)
          : resolveActId(typeof act === 'number' ? act : null, typeof act === 'string' ? act : null);
        if (aid != null) keys.add(`${fid}:${aid}`);
      });
      return;
    }

    const aid = resolveActId(
      item.actionId ?? item.action_id ?? item.action?.id ?? item.id?.actionId,
      item.actionCode ?? item.action_code ?? item.action?.code
    );
    if (aid != null) keys.add(`${fid}:${aid}`);
  });

  return keys;
}

export default function SettingsPage() {
  const { hasPerm, refreshPosConfig, setBranches, bootstrap, branchId, activeBranch } = useApp();
  const { toast } = useToast();
  const canStoreView = hasPerm('store.view');
  const canBranchView = hasPerm('branch.view');
  const canStaffView = hasPerm('staff.view');
  const canRoleView = hasPerm('role.view');

  const allowedTabs = [
    canStoreView && 'store',
    canBranchView && 'branches',
    canStaffView && 'staff',
    canRoleView && 'roles',
  ].filter(Boolean);

  const [tab, setTab] = useState(allowedTabs[0] || 'store');

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(tab)) {
      setTab(allowedTabs[0]);
    }
  }, [allowedTabs.join(','), tab]);

  // Store config
  const [store, setStore] = useState(null);
  const [savingStore, setSavingStore] = useState(false);

  // Branches
  const [branchList, setBranchList] = useState([]);
  const [newBranchOpen, setNewBranchOpen] = useState(false);
  const [bForm, setBForm] = useState({ name: '', address: '', phone: '' });
  const [deactTarget, setDeactTarget] = useState(null);
  const [deactCheck, setDeactCheck] = useState(null);
  const [confirmName, setConfirmName] = useState('');

  // Employees & Roles
  const [employees, setEmployees] = useState([]);
  const [roles, setRoles] = useState([]);
  const [empOpen, setEmpOpen] = useState(false);
  const [empForm, setEmpForm] = useState({ name: '', username: '', roleId: '3' });

  // Role & Permissions editor
  const [functionsList, setFunctionsList] = useState([]);
  const [actionsList, setActionsList] = useState([]);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleForm, setRoleForm] = useState({ name: '', description: '', active: true });
  const [selectedPermKeys, setSelectedPermKeys] = useState(() => new Set());
  const [roleLoadingPerms, setRoleLoadingPerms] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [roleErr, setRoleErr] = useState('');
  const [funcFilter, setFuncFilter] = useState('');
  const [delRoleTarget, setDelRoleTarget] = useState(null);

  const loadAll = useCallback(async () => {
    if (hasPerm('store.view')) {
      const st = await storeApi.get().catch(() => null);
      if (st) setStore(st);
    }
    if (hasPerm('branch.view')) {
      const bl = await branchesApi.list().catch(() => []);
      setBranchList(Array.isArray(bl) ? bl : []);
      setBranches(Array.isArray(bl) ? bl : []);
    }
    if (hasPerm('staff.view') || hasPerm('role.view')) {
      const [emps, rls] = await Promise.all([
        hasPerm('staff.view') ? employeesApi.list().catch(() => []) : [],
        rolesApi.list().catch(() => []),
      ]);
      setEmployees(Array.isArray(emps) ? emps : []);
      const roleArr = Array.isArray(rls) ? rls : [];
      setRoles(roleArr);
      if (roleArr.length > 0) {
        setEmpForm((prev) =>
          roleArr.some((r) => String(r.id) === String(prev.roleId))
            ? prev
            : { ...prev, roleId: String(roleArr[0].id) }
        );
      }
    }
  }, [hasPerm, setBranches]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!canStoreView && !canBranchView && !canStaffView && !canRoleView) {
    return (
      <NoPermission message="Bạn chưa có quyền truy cập mục Cửa hàng & Hệ thống." />
    );
  }

  const handleSaveStore = async (e) => {
    e.preventDefault();
    if (!store) return;
    setSavingStore(true);
    try {
      const updated = await storeApi.update(store);
      setStore(updated);
      await refreshPosConfig();
      toast('Đã lưu cấu hình cửa hàng.');
    } catch (err) {
      toast(err.message || 'Không thể lưu cấu hình.', 'bad');
    } finally {
      setSavingStore(false);
    }
  };

  const handleTestPrint = async () => {
    try {
      const res = await storeApi.testPrint();
      toast(`In thử (${res.paperSize}): thành công!`);
    } catch (err) {
      toast(err.message || 'Lỗi in thử.', 'bad');
    }
  };

  const handleCreateBranch = async () => {
    if (!bForm.name.trim()) return;
    try {
      const b = await branchesApi.create(bForm);
      toast(`Đã tạo chi nhánh ${b.code} · ${b.name} kèm kho ${b.warehouseCode}.`);
      setNewBranchOpen(false);
      setBForm({ name: '', address: '', phone: '' });
      await loadAll();
    } catch (err) {
      toast(err.message || 'Không thể tạo chi nhánh.', 'bad');
    }
  };

  const openDeactivateBranch = async (b) => {
    setDeactTarget(b);
    setConfirmName('');
    try {
      const chk = await branchesApi.deactivateCheck(b.id);
      setDeactCheck(chk);
    } catch (err) {
      toast(err.message, 'bad');
    }
  };

  const handleDeactivateBranch = async () => {
    try {
      await branchesApi.deactivate(deactTarget.id, confirmName.trim());
      toast(`Đã ngừng hoạt động chi nhánh ${deactTarget.name}.`);
      setDeactTarget(null);
      await loadAll();
    } catch (err) {
      toast(err.message, 'bad');
    }
  };

  const handleCreateEmployee = async () => {
    if (!empForm.name.trim() || !empForm.username.trim()) return;
    try {
      const created = await employeesApi.create({
        name: empForm.name.trim(),
        username: empForm.username.trim(),
        roleId: Number(empForm.roleId),
      });
      if (created?.id && branchId) {
        try {
          await branchesApi.assignEmployee(branchId, {
            employeeId: created.id,
            isPrimary: true,
          });
          toast(`Đã tạo nhân viên ${empForm.name.trim()} và gán vào chi nhánh ${activeBranch?.name || `#${branchId}`}.`);
        } catch (assignErr) {
          toast(
            `Đã tạo nhân viên ${empForm.name.trim()}, nhưng chưa gán được vào chi nhánh: ${assignErr.message || 'Lỗi không xác định'}`,
            'warn'
          );
        }
      } else {
        toast(`Đã tạo nhân viên ${empForm.name.trim()}.`);
      }
      setEmpOpen(false);
      setEmpForm({ name: '', username: '', roleId: String(roles[0]?.id || '3') });
      await loadAll();
    } catch (err) {
      toast(err.message || 'Không thể tạo nhân viên.', 'bad');
    }
  };

  const canEditRole = editingRole
    ? hasPerm('role.update') || hasPerm('role.create')
    : hasPerm('role.create');

  const openRoleEditor = async (role = null) => {
    setEditingRole(role);
    setRoleErr('');
    setFuncFilter('');
    setRoleForm(
      role
        ? {
            name: role.name || '',
            description: role.description || '',
            active: role.active !== false,
          }
        : { name: '', description: '', active: true }
    );
    setSelectedPermKeys(new Set());
    setRoleModalOpen(true);
    setRoleLoadingPerms(true);
    try {
      const [fns, acts, rolePerms] = await Promise.all([
        functionsList.length > 0 ? Promise.resolve(functionsList) : rolesApi.functions(),
        actionsList.length > 0 ? Promise.resolve(actionsList) : rolesApi.actions(),
        role ? rolesApi.rolePermissions(role.id) : Promise.resolve([]),
      ]);
      const fnArr = Array.isArray(fns) ? fns : [];
      const actArr = Array.isArray(acts) ? acts : [];
      setFunctionsList(fnArr);
      setActionsList(actArr);
      setSelectedPermKeys(extractPermKeys(rolePerms, fnArr, actArr));
    } catch (err) {
      setRoleErr(err.message || 'Không thể tải danh sách chức năng / quyền của vai trò.');
    } finally {
      setRoleLoadingPerms(false);
    }
  };

  const togglePermKey = (fid, aid) => {
    const key = `${fid}:${aid}`;
    setSelectedPermKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleFunctionRow = (fid) => {
    const allChecked =
      actionsList.length > 0 && actionsList.every((a) => selectedPermKeys.has(`${fid}:${a.id}`));
    setSelectedPermKeys((prev) => {
      const next = new Set(prev);
      actionsList.forEach((a) => {
        const key = `${fid}:${a.id}`;
        if (allChecked) next.delete(key);
        else next.add(key);
      });
      return next;
    });
  };

  const toggleActionCol = (aid, visibleFuncs) => {
    const allChecked =
      visibleFuncs.length > 0 && visibleFuncs.every((f) => selectedPermKeys.has(`${f.id}:${aid}`));
    setSelectedPermKeys((prev) => {
      const next = new Set(prev);
      visibleFuncs.forEach((f) => {
        const key = `${f.id}:${aid}`;
        if (allChecked) next.delete(key);
        else next.add(key);
      });
      return next;
    });
  };

  const selectAllPerms = (selectAll) => {
    if (!selectAll) {
      setSelectedPermKeys(new Set());
      return;
    }
    const next = new Set();
    functionsList.forEach((f) => {
      actionsList.forEach((a) => {
        next.add(`${f.id}:${a.id}`);
      });
    });
    setSelectedPermKeys(next);
  };

  const handleSaveRole = async () => {
    const name = roleForm.name.trim();
    if (!name) {
      setRoleErr('Vui lòng nhập tên vai trò.');
      return;
    }
    setSavingRole(true);
    setRoleErr('');
    try {
      let targetRoleId = editingRole?.id;
      const rolePayload = {
        name,
        description: roleForm.description.trim() || null,
        active: !!roleForm.active,
      };
      if (editingRole) {
        if (hasPerm('role.update')) {
          await rolesApi.update(editingRole.id, rolePayload);
        }
      } else {
        const created = await rolesApi.create(rolePayload);
        targetRoleId = created?.id;
      }

      if (targetRoleId != null && hasPerm('role.create')) {
        const byFunc = {};
        selectedPermKeys.forEach((key) => {
          const [fid, aid] = key.split(':').map(Number);
          if (!byFunc[fid]) byFunc[fid] = [];
          byFunc[fid].push(aid);
        });
        const permissionsPayload = Object.entries(byFunc).map(([functionId, actionIds]) => ({
          functionId: Number(functionId),
          actionIds,
        }));
        await rolesApi.assignBulk({
          roleId: targetRoleId,
          permissions: permissionsPayload,
        });
      }

      toast(editingRole ? `Đã cập nhật vai trò "${name}" và phân quyền.` : `Đã tạo vai trò "${name}".`);
      setRoleModalOpen(false);
      await loadAll();
      await bootstrap();
    } catch (err) {
      setRoleErr(err.message || 'Không thể lưu vai trò.');
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!delRoleTarget) return;
    try {
      await rolesApi.remove(delRoleTarget.id);
      toast(`Đã xóa vai trò "${delRoleTarget.name}".`);
      setDelRoleTarget(null);
      await loadAll();
    } catch (err) {
      toast(err.message || 'Không thể xóa vai trò.', 'bad');
    }
  };

  const visibleFunctions = funcFilter.trim()
    ? functionsList.filter((f) => {
        const kw = funcFilter.trim().toLowerCase();
        return (
          (f.name || '').toLowerCase().includes(kw) ||
          (f.code || '').toLowerCase().includes(kw) ||
          (f.description || '').toLowerCase().includes(kw)
        );
      })
    : functionsList;

  return (
    <div>
      <div className="tabs" role="tablist">
        {canStoreView && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'store'} onClick={() => setTab('store')}>
            Cấu hình cửa hàng
          </button>
        )}
        {canBranchView && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'branches'} onClick={() => setTab('branches')}>
            Chi nhánh ({branchList.length})
          </button>
        )}
        {canStaffView && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'staff'} onClick={() => setTab('staff')}>
            Nhân viên ({employees.length})
          </button>
        )}
        {canRoleView && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'roles'} onClick={() => setTab('roles')}>
            Vai trò ({roles.length})
          </button>
        )}
      </div>

      {/* TAB 1: STORE */}
      {tab === 'store' && store && (
        <form className="card stack" style={{ maxWidth: 780 }} onSubmit={handleSaveStore}>
          <div className="card-h" style={{ margin: 0 }}>
            <h2>Thông tin & Thông số vận hành</h2>
            <button type="button" className="btn btn-sm" onClick={handleTestPrint}>
              <Printer size={15} /> In thử hóa đơn
            </button>
          </div>

          <div className="grid2">
            <div className="field">
              <label>Tên cửa hàng</label>
              <input
                className="input"
                value={store.name || ''}
                onChange={(e) => setStore({ ...store, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Số điện thoại</label>
              <input
                className="input mono"
                value={store.phone || ''}
                onChange={(e) => setStore({ ...store, phone: e.target.value })}
              />
            </div>
          </div>

          <div className="grid2">
            <div className="field">
              <label>Địa chỉ</label>
              <input
                className="input"
                value={store.addressDetail || ''}
                onChange={(e) => setStore({ ...store, addressDetail: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Mã số thuế</label>
              <input
                className="input mono"
                placeholder="10 số, 10-3 số hoặc 12 số"
                value={store.taxCode || ''}
                onChange={(e) => setStore({ ...store, taxCode: e.target.value })}
              />
            </div>
          </div>

          <div className="grid3">
            <div className="field">
              <label>Mô hình kinh doanh</label>
              <select
                className="input"
                value={store.businessType || 'MINI_MART'}
                onChange={(e) => setStore({ ...store, businessType: e.target.value })}
              >
                {BUSINESS_TYPES.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Đơn vị làm tròn tổng đơn</label>
              <select
                className="input"
                value={store.roundingUnit ?? 0}
                onChange={(e) => setStore({ ...store, roundingUnit: Number(e.target.value) })}
              >
                {ROUNDING_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u === 0 ? 'Không làm tròn' : `${u.toLocaleString('vi-VN')} ₫`}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Chế độ thuế VAT</label>
              <select
                className="input"
                value={store.vatMode || 'NOT_APPLICABLE'}
                onChange={(e) => setStore({ ...store, vatMode: e.target.value })}
              >
                {VAT_MODES.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid2">
            <div className="field">
              <label>Khổ giấy in hóa đơn</label>
              <select
                className="input"
                value={store.paperSize || 'K80'}
                onChange={(e) => setStore({ ...store, paperSize: e.target.value })}
              >
                {PAPER_SIZES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Tự khóa màn POS sau (phút)</label>
              <input
                className="input num"
                type="number"
                min={0}
                value={store.posAutoLockMinutes ?? 10}
                onChange={(e) => setStore({ ...store, posAutoLockMinutes: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="stack" style={{ gap: 8 }}>
            <label className="check">
              <input
                type="checkbox"
                checked={!!store.requireShiftOpen}
                onChange={(e) => setStore({ ...store, requireShiftOpen: e.target.checked })}
              />
              <span>Bắt buộc mở ca trước khi bán hàng POS</span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={!!store.allowNegativeStock}
                onChange={(e) => setStore({ ...store, allowNegativeStock: e.target.checked })}
              />
              <span>Cho phép bán âm kho khi hết tồn khả dụng</span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={!!store.autoPrintAfterPayment}
                onChange={(e) => setStore({ ...store, autoPrintAfterPayment: e.target.checked })}
              />
              <span>Tự động mở hộp thoại in hóa đơn sau khi thanh toán</span>
            </label>
          </div>

          {hasPerm('store.update') && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={savingStore}>
                {savingStore ? 'Đang lưu…' : 'Lưu cấu hình cửa hàng'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* TAB 2: BRANCHES */}
      {tab === 'branches' && (
        <div className="stack">
          <div className="toolbar">
            <span className="muted">
              Đang hoạt động {branchList.filter((b) => b.active).length} / {store?.maxActiveBranches || '∞'} chi nhánh theo gói.
            </span>
            <span className="spacer" />
            {hasPerm('branch.create') && (
              <button type="button" className="btn btn-primary" onClick={() => setNewBranchOpen(true)}>
                <Plus size={16} /> Thêm chi nhánh
              </button>
            )}
          </div>

          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Tên chi nhánh</th>
                  <th>Kho gắn kèm</th>
                  <th>Địa chỉ</th>
                  <th>Trạng thái</th>
                  <th className="acts" />
                </tr>
              </thead>
              <tbody>
                {branchList.map((b) => (
                  <tr key={b.id}>
                    <td className="mono">{b.code}</td>
                    <td>
                      <div className="cell-title">{b.name}</div>
                      <div className="cell-sub mono">{b.phone}</div>
                    </td>
                    <td>
                      <span className="badge b-info">{b.warehouseCode}</span>
                    </td>
                    <td>{b.address || '—'}</td>
                    <td>
                      <span className={`badge ${b.active ? 'b-good' : 'b-muted'}`}>
                        {b.active ? 'Đang hoạt động' : 'Đã ngừng'}
                      </span>
                    </td>
                    <td className="acts">
                      {b.active && hasPerm('branch.delete') && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openDeactivateBranch(b)}
                        >
                          Ngừng CN
                        </button>
                      )}
                      {!b.active && hasPerm('branch.update') && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={async () => {
                            await branchesApi.reactivate(b.id);
                            toast(`Đã mở lại chi nhánh ${b.name}.`);
                            loadAll();
                          }}
                        >
                          Mở lại
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: EMPLOYEES & ROLES */}
      {tab === 'staff' && (
        <div className="stack">
          <div className="toolbar">
            <span className="muted">Quản lý tài khoản nhân viên & vai trò phân quyền (HT-02).</span>
            <span className="spacer" />
            {hasPerm('staff.create') && (
              <button type="button" className="btn btn-primary" onClick={() => setEmpOpen(true)}>
                <Plus size={16} /> Thêm nhân viên
              </button>
            )}
          </div>

          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th>Username (Keycloak)</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th className="acts" />
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => {
                  const st = EMPLOYEE_STATUS_META[e.status] || { label: e.status, badge: 'b-muted' };
                  const rid = e.roleId ?? e.role?.id;
                  const roleObj = roles.find((r) => String(r.id) === String(rid));
                  const roleLabel = e.roleName || e.role?.name || roleObj?.name || (rid != null ? `Role #${rid}` : '—');
                  return (
                    <tr key={e.id}>
                      <td className="cell-title">{e.name}</td>
                      <td className="mono">{e.username}</td>
                      <td>
                        <span className="badge b-info">{roleLabel}</span>
                      </td>
                      <td>
                        <span className={`badge ${st.badge}`}>{st.label}</span>
                      </td>
                      <td className="acts">
                        {e.status === 'active' && hasPerm('staff.delete') && e.id !== 1 && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={async () => {
                              await employeesApi.remove(e.id);
                              toast(`Đã chuyển nhân viên ${e.name} sang trạng thái nghỉ việc.`);
                              loadAll();
                            }}
                          >
                            Cho nghỉ
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: ROLES */}
      {tab === 'roles' && canRoleView && (
        <div className="stack">
          <div className="toolbar">
            <span className="muted" style={{ fontSize: 13 }}>
              Quản lý vai trò và ma trận phân quyền theo Chức năng × Hành động.
            </span>
            <span className="spacer" />
            {hasPerm('role.create') && (
              <button type="button" className="btn btn-primary" onClick={() => openRoleEditor(null)}>
                <Plus size={16} /> Thêm vai trò
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Tên vai trò</th>
                  <th>Mô tả</th>
                  <th>Trạng thái</th>
                  <th className="acts" />
                </tr>
              </thead>
              <tbody>
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.id}</td>
                    <td className="cell-title">{r.name}</td>
                    <td>{r.description || '—'}</td>
                    <td>
                      <span className={`badge ${r.active !== false ? 'b-good' : 'b-muted'}`}>
                        {r.active !== false ? 'Đang dùng' : 'Ngừng dùng'}
                      </span>
                    </td>
                    <td className="acts">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => openRoleEditor(r)}
                      >
                        <Shield size={14} />{' '}
                        {hasPerm('role.update') || hasPerm('role.create') ? 'Sửa & Phân quyền' : 'Xem quyền'}
                      </button>
                      {hasPerm('role.delete') && (
                        <button
                          type="button"
                          className="icon-btn"
                          title="Xóa vai trò"
                          onClick={() => setDelRoleTarget(r)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create branch modal */}
      <Modal
        open={newBranchOpen}
        title="Tạo chi nhánh mới"
        size="sm"
        onClose={() => setNewBranchOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setNewBranchOpen(false)}>
              Hủy
            </button>
            <button type="button" className="btn btn-primary" onClick={handleCreateBranch}>
              <Building2 size={15} /> Tạo chi nhánh
            </button>
          </>
        }
      >
        <div className="field">
          <label>
            Tên chi nhánh <span className="req">*</span>
          </label>
          <input
            className="input"
            value={bForm.name}
            onChange={(e) => setBForm({ ...bForm, name: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Số điện thoại</label>
          <input
            className="input mono"
            value={bForm.phone}
            onChange={(e) => setBForm({ ...bForm, phone: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Địa chỉ</label>
          <input
            className="input"
            value={bForm.address}
            onChange={(e) => setBForm({ ...bForm, address: e.target.value })}
          />
        </div>
      </Modal>

      {/* Deactivate branch modal */}
      <Modal
        open={!!deactTarget}
        title={`Ngừng hoạt động · ${deactTarget?.name || ''}`}
        size="sm"
        onClose={() => setDeactTarget(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setDeactTarget(null)}>
              Đóng
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={!deactCheck?.canDeactivate || confirmName.trim() !== deactTarget?.name}
              onClick={handleDeactivateBranch}
            >
              Xác nhận ngừng chi nhánh
            </button>
          </>
        }
      >
        {deactCheck && (
          <div className="rows">
            {(deactCheck.checks || []).map((c) => (
              <div key={c.code} className="row">
                {c.passed ? (
                  <Check size={16} className="up" />
                ) : (
                  <X size={16} className="down" />
                )}
                <div className="row-main">{c.label}</div>
              </div>
            ))}
          </div>
        )}
        <div className="field">
          <label>
            Nhập chính xác tên chi nhánh "{deactTarget?.name}" để xác nhận:
          </label>
          <input
            className="input"
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
          />
        </div>
      </Modal>

      {/* Create employee modal */}
      <Modal
        open={empOpen}
        title="Thêm nhân viên mới"
        size="sm"
        onClose={() => setEmpOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setEmpOpen(false)}>
              Hủy
            </button>
            <button type="button" className="btn btn-primary" onClick={handleCreateEmployee}>
              Tạo nhân viên
            </button>
          </>
        }
      >
        <div className="field">
          <label>
            Họ tên <span className="req">*</span>
          </label>
          <input
            className="input"
            value={empForm.name}
            onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
          />
        </div>
        <div className="field">
          <label>
            Username <span className="req">*</span>
          </label>
          <input
            className="input mono"
            placeholder="VD: hoa.cashier"
            value={empForm.username}
            onChange={(e) => setEmpForm({ ...empForm, username: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Vai trò</label>
          <select
            className="input"
            value={empForm.roleId}
            onChange={(e) => setEmpForm({ ...empForm, roleId: e.target.value })}
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      </Modal>

      {/* Role & Permissions Editor Modal */}
      <Modal
        open={roleModalOpen}
        title={
          editingRole
            ? `${canEditRole ? 'Sửa vai trò & phân quyền' : 'Chi tiết phân quyền'} · ${editingRole.name}`
            : 'Thêm vai trò mới'
        }
        size="lg"
        onClose={() => setRoleModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setRoleModalOpen(false)}>
              {canEditRole ? 'Hủy' : 'Đóng'}
            </button>
            {canEditRole && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingRole || roleLoadingPerms}
                onClick={handleSaveRole}
              >
                {savingRole ? 'Đang lưu…' : editingRole ? 'Lưu vai trò & quyền' : 'Tạo vai trò'}
              </button>
            )}
          </>
        }
      >
        <div className="grid2">
          <div className="field">
            <label>
              Tên vai trò <span className="req">*</span>
            </label>
            <input
              className="input"
              disabled={!canEditRole || (editingRole && !hasPerm('role.update'))}
              placeholder="Ví dụ: Quản lý cửa hàng, Thu ngân..."
              value={roleForm.name}
              onChange={(e) => {
                setRoleForm((f) => ({ ...f, name: e.target.value }));
                setRoleErr('');
              }}
            />
          </div>
          <div className="field">
            <label>Mô tả</label>
            <input
              className="input"
              disabled={!canEditRole || (editingRole && !hasPerm('role.update'))}
              placeholder="Mô tả ngắn vai trò"
              value={roleForm.description}
              onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
        </div>

        <label className="check">
          <input
            type="checkbox"
            disabled={!canEditRole || (editingRole && !hasPerm('role.update'))}
            checked={!!roleForm.active}
            onChange={(e) => setRoleForm((f) => ({ ...f, active: e.target.checked }))}
          />
          <span>Đang hoạt động</span>
        </label>

        <div className="stack" style={{ gap: 10 }}>
          <div className="toolbar" style={{ margin: 0 }}>
            <div className="search" style={{ minWidth: 200 }}>
              <Search size={15} className="ic" />
              <input
                className="input input-sm"
                placeholder="Lọc chức năng (tên hoặc mã)..."
                value={funcFilter}
                onChange={(e) => setFuncFilter(e.target.value)}
              />
            </div>
            <span className="muted" style={{ fontSize: 13 }}>
              Đã chọn <b className="num">{selectedPermKeys.size}</b> quyền
            </span>
            <span className="spacer" />
            {canEditRole && hasPerm('role.create') && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={roleLoadingPerms}
                  onClick={() => selectAllPerms(true)}
                >
                  Chọn tất cả
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={roleLoadingPerms}
                  onClick={() => selectAllPerms(false)}
                >
                  Bỏ chọn
                </button>
              </>
            )}
          </div>

          {roleLoadingPerms ? (
            <div className="muted" style={{ padding: '24px 0', textAlign: 'center' }}>
              Đang tải danh sách chức năng và quyền…
            </div>
          ) : functionsList.length === 0 || actionsList.length === 0 ? (
            <div className="muted" style={{ padding: '16px 0', textAlign: 'center' }}>
              Không có dữ liệu chức năng hoặc hành động.
            </div>
          ) : (
            <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
              <table className="t">
                <thead>
                  <tr>
                    <th style={{ minWidth: 210 }}>Chức năng</th>
                    {actionsList.map((act) => {
                      const colChecked =
                        visibleFunctions.length > 0 &&
                        visibleFunctions.every((f) => selectedPermKeys.has(`${f.id}:${act.id}`));
                      return (
                        <th key={act.id} style={{ textAlign: 'center', minWidth: 74 }}>
                          <label
                            style={{
                              display: 'inline-flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              gap: 4,
                              cursor: canEditRole && hasPerm('role.create') ? 'pointer' : 'default',
                            }}
                            title={`Chọn / bỏ cột ${act.name || act.code}`}
                          >
                            <span>{act.name || act.code}</span>
                            <span className="cell-sub mono" style={{ fontWeight: 400 }}>
                              {act.code}
                            </span>
                            {canEditRole && hasPerm('role.create') && (
                              <input
                                type="checkbox"
                                checked={colChecked}
                                onChange={() => toggleActionCol(act.id, visibleFunctions)}
                              />
                            )}
                          </label>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {visibleFunctions.map((fn) => {
                    const rowChecked =
                      actionsList.length > 0 &&
                      actionsList.every((a) => selectedPermKeys.has(`${fn.id}:${a.id}`));
                    return (
                      <tr key={fn.id}>
                        <td>
                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              cursor: canEditRole && hasPerm('role.create') ? 'pointer' : 'default',
                            }}
                          >
                            {canEditRole && hasPerm('role.create') && (
                              <input
                                type="checkbox"
                                checked={rowChecked}
                                onChange={() => toggleFunctionRow(fn.id)}
                              />
                            )}
                            <div>
                              <div className="cell-title">{fn.name || fn.code}</div>
                              <div className="cell-sub mono">{fn.code}</div>
                            </div>
                          </label>
                        </td>
                        {actionsList.map((act) => {
                          const checked = selectedPermKeys.has(`${fn.id}:${act.id}`);
                          return (
                            <td key={act.id} style={{ textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                disabled={!canEditRole || !hasPerm('role.create')}
                                checked={checked}
                                onChange={() => togglePermKey(fn.id, act.id)}
                                aria-label={`${fn.name || fn.code} - ${act.name || act.code}`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {roleErr && <div className="err">{roleErr}</div>}
      </Modal>

      {/* Delete role confirm */}
      <ConfirmDialog
        open={!!delRoleTarget}
        title={`Xóa vai trò "${delRoleTarget?.name || ''}"?`}
        message="Vai trò bị xóa sẽ không thể khôi phục. Đảm bảo không còn nhân viên nào đang gán vai trò này."
        okLabel="Xóa vai trò"
        danger
        onCancel={() => setDelRoleTarget(null)}
        onConfirm={handleDeleteRole}
      />
    </div>
  );
}
