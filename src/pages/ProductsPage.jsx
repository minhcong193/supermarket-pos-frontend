import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  inventoriesApi, normalizeProduct, productGroupsApi, productsApi, unitsApi
} from '../api/services';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/ToastContext';
import { ConfirmDialog, Drawer, EmptyState, Modal, Pager } from '../components/UI';
import { formatMoney, formatNumber, parseMoney } from '../utils/format';
import {
  Search, Plus, Edit2, Trash2, Package, Info, AlertTriangle, DollarSign, RotateCcw, FolderTree
} from 'lucide-react';

export default function ProductsPage() {
  const { branchId, canViewCost, hasPerm } = useApp();
  const { toast } = useToast();

  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [units, setUnits] = useState([]);
  const [q, setQ] = useState('');
  const [groupQ, setGroupQ] = useState('');
  const [groupId, setGroupId] = useState('');
  const [stockStatus, setStockStatus] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [page, setPage] = useState(1);

  // Add/Edit Product Group Modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [groupForm, setGroupForm] = useState({ code: '', name: '', parentId: '', description: '' });
  const [groupFormErr, setGroupFormErr] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);
  const [selectCreatedGroupInDrawer, setSelectCreatedGroupInDrawer] = useState(false);

  // Delete Product Group Modal
  const [delGroupTarget, setDelGroupTarget] = useState(null);
  const [transferToGroupId, setTransferToGroupId] = useState('');
  const [delGroupErr, setDelGroupErr] = useState('');
  const [deletingGroup, setDeletingGroup] = useState(false);

  // Add/Edit Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [convUnits, setConvUnits] = useState([]);
  const [formErr, setFormErr] = useState({});
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [delTarget, setDelTarget] = useState(null);

  // Cost adjustment modal (product_cost.update)
  const [costTarget, setCostTarget] = useState(null);
  const [newCost, setNewCost] = useState('');
  const [costReason, setCostReason] = useState('');
  const [costErr, setCostErr] = useState('');

  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 10;

  const load = useCallback(async () => {
    const [res, g, u, invs] = await Promise.all([
      productsApi.search({
        keyword: q.trim() || undefined,
        groupId: groupId || undefined,
        branchId,
        stockStatus: stockStatus || undefined,
        includeInactive,
        page: page - 1,
        size: pageSize,
      }),
      productGroupsApi.list(),
      unitsApi.list(),
      branchId ? inventoriesApi.byBranch(branchId).catch(() => []) : Promise.resolve([]),
    ]);
    const unitArr = Array.isArray(u) ? u : [];
    const unitNameById = {};
    unitArr.forEach((unit) => {
      if (unit?.id != null) unitNameById[unit.id] = unit.name;
    });
    const inventoryMap = {};
    (Array.isArray(invs) ? invs : []).forEach((inv) => {
      const pid = inv?.productId ?? inv?.product?.id;
      if (pid != null) inventoryMap[pid] = inv;
    });

    const rawItems = Array.isArray(res) ? res : res?.content || [];
    const merged = rawItems.map((p) => normalizeProduct(p, { inventoryMap, unitNameById }));

    if (Array.isArray(res)) {
      setProducts(merged);
      setTotalElements(merged.length);
      setTotalPages(1);
    } else {
      setProducts(merged);
      setTotalElements(res?.totalElements ?? merged.length);
      setTotalPages(Math.max(1, res?.totalPages || 1));
    }
    setGroups(Array.isArray(g) ? g : []);
    setUnits(unitArr);
  }, [branchId, includeInactive, q, groupId, stockStatus, page]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = products;
  const curPage = Math.min(page, totalPages);
  const pages = totalPages;

  const openEditor = (p = null) => {
    setEditing(p);
    setFormErr({});
    if (p) {
      setForm({
        name: p.name,
        sku: p.sku,
        barcode: p.barcode || '',
        groupId: String(p.groupId || groups[0]?.id || 1),
        unitId: String(p.unitId || units[0]?.id || 1),
        salePrice: String(p.salePrice ?? ''),
        costPrice: String(p.costPrice ?? ''),
        lowStockThreshold: String(p.lowStockThreshold ?? 5),
        description: p.description || '',
        allowFractionalSale: !!p.allowFractionalSale,
      });
      setConvUnits(
        (p.units || [])
          .filter((u) => !u.isBaseUnit)
          .map((u) => ({
            unitId: String(u.unitId),
            conversionRate: String(u.conversionRate),
            salePrice: String(u.salePrice),
            barcode: u.barcode || '',
          }))
      );
    } else {
      setForm({
        name: '',
        sku: '',
        barcode: '',
        groupId: String(groups[0]?.id || 1),
        unitId: String(units[0]?.id || 1),
        salePrice: '',
        costPrice: '',
        initialStock: '0',
        lowStockThreshold: '5',
        description: '',
        allowFractionalSale: false,
      });
      setConvUnits([]);
    }
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    const errs = {};
    if (!form.name || form.name.trim().length < 2) errs.name = 'Nhập tên sản phẩm (tối thiểu 2 ký tự).';
    const salePrice = parseMoney(form.salePrice);
    if (Number.isNaN(salePrice) || salePrice <= 0) errs.salePrice = 'Nhập giá bán lớn hơn 0.';
    if (Object.keys(errs).length > 0) {
      setFormErr(errs);
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await productsApi.update(editing.id, {
          name: form.name.trim(),
          sku: form.sku.trim() || null,
          barcode: form.barcode.trim() || null,
          groupId: Number(form.groupId),
          unitId: Number(form.unitId),
          salePrice,
          lowStockThreshold: parseMoney(form.lowStockThreshold) || 0,
          description: form.description || '',
          allowFractionalSale: !!form.allowFractionalSale,
          branchId,
          version: editing.version,
        });
        toast(`Đã cập nhật sản phẩm ${form.name.trim()}.`);
      } else {
        const res = await productsApi.create({
          name: form.name.trim(),
          sku: form.sku.trim() || null,
          barcode: form.barcode.trim() || null,
          groupId: Number(form.groupId),
          unitId: Number(form.unitId),
          salePrice,
          costPrice: parseMoney(form.costPrice) || 0,
          initialStock: parseMoney(form.initialStock) || 0,
          lowStockThreshold: parseMoney(form.lowStockThreshold) || 0,
          description: form.description || '',
          allowFractionalSale: !!form.allowFractionalSale,
          trackInventory: true,
          branchId,
          conversionUnits: convUnits
            .filter((c) => Number(c.conversionRate) > 1)
            .map((c) => ({
              unitId: Number(c.unitId),
              conversionRate: Number(c.conversionRate),
              salePrice: parseMoney(c.salePrice) || salePrice * Number(c.conversionRate),
              barcode: c.barcode.trim() || null,
            })),
        });
        toast(
          `Đã thêm ${res.name} (${res.sku}).${
            res.warnings?.length ? ` Cảnh báo: ${res.warnings.join('; ')}` : ''
          }`
        );
      }
      setDrawerOpen(false);
      await load();
    } catch (e) {
      toast(e.message || 'Không thể lưu sản phẩm.', 'bad');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!delTarget) return;
    try {
      const res = await productsApi.remove(delTarget.id);
      toast(
        res?.discontinued
          ? `Sản phẩm "${delTarget.name}" đã có giao dịch nên được chuyển Ngừng kinh doanh.`
          : `Đã xóa vĩnh viễn "${delTarget.name}".`
      );
      setDelTarget(null);
      await load();
    } catch (e) {
      toast(e.message || 'Không thể xóa sản phẩm.', 'bad');
    }
  };

  const handleUpdateCost = async () => {
    const val = parseMoney(newCost);
    if (Number.isNaN(val) || val < 0) {
      setCostErr('Nhập giá vốn hợp lệ.');
      return;
    }
    if (!costReason.trim()) {
      setCostErr('Bắt buộc nhập lý do điều chỉnh giá vốn.');
      return;
    }
    try {
      await inventoriesApi.updateCost({
        productId: costTarget.id,
        branchId,
        averageCost: val,
        reason: costReason.trim(),
        version: costTarget.version,
      });
      toast(`Đã điều chỉnh giá vốn cho ${costTarget.name} thành ${formatMoney(val)}.`);
      setCostTarget(null);
      await load();
    } catch (e) {
      setCostErr(e.message || 'Không thể cập nhật giá vốn.');
    }
  };

  const totalStockValue = useMemo(
    () => products.reduce((s, p) => s + Math.max(0, p.onHandQuantity || 0) * (p.costPrice || 0), 0),
    [products]
  );

  // Product Groups helpers
  const groupNameById = useMemo(() => {
    const map = {};
    groups.forEach((g) => {
      map[g.id] = g.name;
    });
    return map;
  }, [groups]);

  const topLevelGroups = useMemo(
    () => groups.filter((g) => !g.parentId),
    [groups]
  );

  const filteredGroups = useMemo(() => {
    const kw = groupQ.trim().toLowerCase();
    const list = kw
      ? groups.filter(
          (g) =>
            (g.code || '').toLowerCase().includes(kw) ||
            (g.name || '').toLowerCase().includes(kw) ||
            (g.description || '').toLowerCase().includes(kw) ||
            (g.parentId && (groupNameById[g.parentId] || '').toLowerCase().includes(kw))
        )
      : groups;
    // Sort parents first, then their children right below
    const sorted = [];
    const added = new Set();
    list
      .filter((g) => !g.parentId)
      .forEach((parent) => {
        sorted.push(parent);
        added.add(parent.id);
        list
          .filter((c) => c.parentId === parent.id)
          .forEach((child) => {
            sorted.push(child);
            added.add(child.id);
          });
      });
    list.forEach((g) => {
      if (!added.has(g.id)) sorted.push(g);
    });
    return sorted;
  }, [groups, groupQ, groupNameById]);

  const openGroupModal = (g = null, autoSelectInDrawer = false) => {
    setEditingGroup(g);
    setGroupFormErr('');
    setSelectCreatedGroupInDrawer(autoSelectInDrawer);
    if (g) {
      setGroupForm({
        code: g.code || '',
        name: g.name || '',
        parentId: g.parentId ? String(g.parentId) : '',
        description: g.description || '',
      });
    } else {
      setGroupForm({ code: '', name: '', parentId: '', description: '' });
    }
    setGroupModalOpen(true);
  };

  const editingGroupHasChildren = useMemo(
    () => (editingGroup ? groups.some((g) => g.parentId === editingGroup.id) : false),
    [editingGroup, groups]
  );

  const handleSaveGroup = async () => {
    const name = groupForm.name.trim();
    if (!name) {
      setGroupFormErr('Vui lòng nhập tên nhóm hàng.');
      return;
    }
    setSavingGroup(true);
    setGroupFormErr('');
    try {
      const payload = {
        code: groupForm.code.trim() || null,
        name,
        parentId: groupForm.parentId ? Number(groupForm.parentId) : null,
        description: groupForm.description.trim() || null,
      };
      if (editingGroup) {
        await productGroupsApi.update(editingGroup.id, {
          ...payload,
          version: editingGroup.version,
        });
        toast(`Đã cập nhật nhóm hàng "${name}".`);
      } else {
        const created = await productGroupsApi.create(payload);
        toast(`Đã thêm nhóm hàng "${created?.name || name}".`);
        if (selectCreatedGroupInDrawer && created?.id) {
          setForm((f) => ({ ...f, groupId: String(created.id) }));
        }
      }
      setGroupModalOpen(false);
      await load();
    } catch (e) {
      setGroupFormErr(e.message || 'Không thể lưu nhóm hàng.');
    } finally {
      setSavingGroup(false);
    }
  };

  const openDeleteGroup = (g) => {
    setDelGroupTarget(g);
    setDelGroupErr('');
    const other = groups.find((x) => x.id !== g.id);
    setTransferToGroupId(g.productCount > 0 && other ? String(other.id) : '');
  };

  const handleDeleteGroup = async () => {
    if (!delGroupTarget) return;
    if (delGroupTarget.productCount > 0 && !transferToGroupId) {
      setDelGroupErr('Nhóm đang có sản phẩm, vui lòng chọn nhóm đích để chuyển sản phẩm sang.');
      return;
    }
    setDeletingGroup(true);
    setDelGroupErr('');
    try {
      await productGroupsApi.remove(
        delGroupTarget.id,
        transferToGroupId ? Number(transferToGroupId) : undefined
      );
      toast(`Đã xóa nhóm hàng "${delGroupTarget.name}".`);
      if (String(groupId) === String(delGroupTarget.id)) {
        setGroupId('');
      }
      setDelGroupTarget(null);
      await load();
    } catch (e) {
      setDelGroupErr(e.message || 'Không thể xóa nhóm hàng.');
    } finally {
      setDeletingGroup(false);
    }
  };

  return (
    <div>
      <div className="tabs" role="tablist">
        <button
          type="button"
          className="tab"
          role="tab"
          aria-selected={tab === 'products'}
          onClick={() => setTab('products')}
        >
          Sản phẩm ({totalElements})
        </button>
        <button
          type="button"
          className="tab"
          role="tab"
          aria-selected={tab === 'groups'}
          onClick={() => setTab('groups')}
        >
          Nhóm hàng ({groups.length})
        </button>
      </div>

      {tab === 'products' && (
        <>
          {!canViewCost && (
            <div className="banner">
              <Info size={16} className="ic" />
              Bạn đang xem với quyền không có <code className="mono">product_cost.view</code>: trường giá vốn và giá trị tồn kho được ẩn theo phân quyền bảo mật.
            </div>
          )}

      <div className="toolbar">
        <div className="search">
          <Search size={16} className="ic" />
          <input
            className="input"
            placeholder="Tìm theo tên (không dấu), SKU hoặc mã vạch"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          className="input"
          style={{ width: 'auto' }}
          value={groupId}
          onChange={(e) => {
            setGroupId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả nhóm hàng</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <select
          className="input"
          style={{ width: 'auto' }}
          value={stockStatus}
          onChange={(e) => {
            setStockStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Mọi mức tồn</option>
          <option value="IN_STOCK">Đủ hàng</option>
          <option value="LOW_STOCK">Sắp hết</option>
          <option value="OUT_OF_STOCK">Hết hàng</option>
          <option value="NEGATIVE_STOCK">Âm kho</option>
        </select>
        <label className="check" style={{ alignItems: 'center' }}>
          <input
            type="checkbox"
            style={{ margin: 0 }}
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
          />
          Hiện ngừng KD
        </label>
        <span className="spacer" />
        {hasPerm('product.create') && (
          <button type="button" className="btn btn-primary" onClick={() => openEditor(null)}>
            <Plus size={16} /> Thêm sản phẩm
          </button>
        )}
      </div>

      <p className="muted" style={{ margin: '-4px 0 12px', fontSize: 13 }}>
        {totalElements} sản phẩm
        {canViewCost && (
          <>
            {' '}
            · tổng giá trị tồn kho theo giá vốn <b className="num">{formatMoney(totalStockValue)}</b>
          </>
        )}
      </p>

      {rows.length > 0 ? (
        <>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Mã hàng</th>
                  <th>Tên sản phẩm</th>
                  <th>Đơn vị</th>
                  {canViewCost && <th className="r">Giá vốn</th>}
                  <th className="r">Giá bán</th>
                  <th>Tồn kho</th>
                  {(hasPerm('product.update') || hasPerm('product.delete')) && <th className="acts" />}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="mono">{p.sku}</div>
                      <div className="cell-sub mono">{p.barcode || '—'}</div>
                    </td>
                    <td>
                      <div className="cell-title">
                        {p.name}{' '}
                        {!p.active && <span className="badge b-muted">Ngừng KD</span>}
                      </div>
                      <div className="cell-sub">
                        {p.groupName}
                        {p.units?.length > 1 && ` · ${p.units.length} đơn vị quy đổi`}
                      </div>
                    </td>
                    <td>{p.baseUnitName}</td>
                    {canViewCost && (
                      <td className="r">
                        {p.costPrice != null ? formatNumber(p.costPrice) : '—'}
                      </td>
                    )}
                    <td className="r">
                      <b>{formatNumber(p.salePrice)}</b>
                      {canViewCost && p.costPrice != null && p.salePrice < p.costPrice && (
                        <div className="cell-sub" style={{ color: 'var(--warn)' }}>
                          thấp hơn giá vốn
                        </div>
                      )}
                    </td>
                    <td>
                      {p.onHandQuantity <= 0 ? (
                        <span className="badge b-bad">Hết ({p.onHandQuantity})</span>
                      ) : p.onHandQuantity <= p.lowStockThreshold ? (
                        <span className="badge b-warn">{p.formattedStock} · sắp hết</span>
                      ) : (
                        <span className="badge b-muted">{p.formattedStock}</span>
                      )}
                    </td>
                    {(hasPerm('product.update') || hasPerm('product.delete')) && (
                      <td className="acts">
                        {hasPerm('product_cost.update') && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Điều chỉnh giá vốn"
                            onClick={() => {
                              setCostTarget(p);
                              setNewCost(String(p.costPrice ?? 0));
                              setCostReason('');
                              setCostErr('');
                            }}
                          >
                            <DollarSign size={15} />
                          </button>
                        )}
                        {!p.active && hasPerm('product.update') && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Mở kinh doanh lại"
                            onClick={async () => {
                              await productsApi.reactivate(p.id);
                              toast(`Đã mở kinh doanh lại ${p.name}.`);
                              load();
                            }}
                          >
                            <RotateCcw size={15} />
                          </button>
                        )}
                        {hasPerm('product.update') && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Sửa sản phẩm"
                            onClick={() => openEditor(p)}
                          >
                            <Edit2 size={15} />
                          </button>
                        )}
                        {hasPerm('product.delete') && p.active && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Xóa / Ngừng kinh doanh"
                            onClick={() => setDelTarget(p)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            page={curPage}
            pages={pages}
            total={totalElements}
            from={totalElements ? (curPage - 1) * pageSize + 1 : 0}
            to={Math.min(curPage * pageSize, totalElements)}
            onPage={setPage}
          />
        </>
      ) : (
        <EmptyState
          icon={<Package size={26} />}
          title="Không tìm thấy sản phẩm"
          description="Thử từ khóa khác hoặc thêm sản phẩm mới."
        />
      )}
        </>
      )}

      {tab === 'groups' && (
        <>
          <div className="toolbar">
            <div className="search">
              <Search size={16} className="ic" />
              <input
                className="input"
                placeholder="Tìm theo mã, tên hoặc mô tả nhóm hàng"
                value={groupQ}
                onChange={(e) => setGroupQ(e.target.value)}
              />
            </div>
            <span className="spacer" />
            {hasPerm('product.create') && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openGroupModal(null, false)}
              >
                <Plus size={16} /> Thêm nhóm hàng
              </button>
            )}
          </div>

          {filteredGroups.length > 0 ? (
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr>
                    <th>Mã nhóm</th>
                    <th>Tên nhóm hàng</th>
                    <th>Cấp / Nhóm cha</th>
                    <th>Mô tả</th>
                    <th className="r">Số SP</th>
                    {(hasPerm('product.update') || hasPerm('product.delete')) && <th className="acts" />}
                  </tr>
                </thead>
                <tbody>
                  {filteredGroups.map((g) => (
                    <tr key={g.id}>
                      <td className="mono">{g.code || '—'}</td>
                      <td>
                        <div
                          className="cell-title"
                          style={g.parentId ? { paddingLeft: 16 } : undefined}
                        >
                          {g.parentId ? '↳ ' : ''}
                          {g.name}
                        </div>
                      </td>
                      <td>
                        {g.parentId ? (
                          <span className="badge b-muted">
                            {groupNameById[g.parentId] || `#${g.parentId}`}
                          </span>
                        ) : (
                          <span className="muted">Nhóm cấp 1</span>
                        )}
                      </td>
                      <td className="muted">{g.description || '—'}</td>
                      <td className="r num">
                        {g.productCount != null ? formatNumber(g.productCount) : '—'}
                      </td>
                      {(hasPerm('product.update') || hasPerm('product.delete')) && (
                        <td className="acts">
                          {hasPerm('product.update') && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="Sửa nhóm hàng"
                              onClick={() => openGroupModal(g, false)}
                            >
                              <Edit2 size={15} />
                            </button>
                          )}
                          {hasPerm('product.delete') && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="Xóa nhóm hàng"
                              onClick={() => openDeleteGroup(g)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={<FolderTree size={26} />}
              title="Chưa có nhóm hàng nào"
              description="Tạo nhóm hàng để phân loại sản phẩm dễ dàng hơn."
              action={
                hasPerm('product.create') && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => openGroupModal(null, false)}
                  >
                    <Plus size={16} /> Thêm nhóm hàng
                  </button>
                )
              }
            />
          )}
        </>
      )}

      {/* Add / Edit Drawer */}
      <Drawer
        open={drawerOpen}
        title={editing ? `Sửa sản phẩm · ${editing.sku}` : 'Thêm sản phẩm mới'}
        onClose={() => setDrawerOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setDrawerOpen(false)}>
              Hủy
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={handleSave}
            >
              {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Thêm sản phẩm'}
            </button>
          </>
        }
      >
        <div className="field">
          <label>
            Tên sản phẩm <span className="req">*</span>
          </label>
          <input
            className="input"
            value={form.name || ''}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Ví dụ: Coca-Cola 330ml"
          />
          {formErr.name && <div className="err">{formErr.name}</div>}
        </div>

        <div className="grid2">
          <div className="field">
            <label>Mã SKU</label>
            <input
              className="input mono"
              value={form.sku || ''}
              onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
              placeholder="Để trống tự sinh SPxxxxxx"
            />
          </div>
          <div className="field">
            <label>Mã vạch đơn vị cơ bản</label>
            <input
              className="input mono"
              value={form.barcode || ''}
              onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
              placeholder="893xxxxxxxxxx"
            />
          </div>
        </div>

        <div className="grid2">
          <div className="field">
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Nhóm hàng</span>
              {hasPerm('product.create') && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '2px 8px', fontSize: 12, height: 'auto' }}
                  onClick={() => openGroupModal(null, true)}
                >
                  <Plus size={12} /> Thêm nhóm
                </button>
              )}
            </label>
            <select
              className="input"
              value={form.groupId || ''}
              onChange={(e) => setForm((f) => ({ ...f, groupId: e.target.value }))}
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.parentId ? `↳ ${g.name}` : g.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Đơn vị cơ bản</label>
            <select
              className="input"
              value={form.unitId || ''}
              onChange={(e) => setForm((f) => ({ ...f, unitId: e.target.value }))}
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid2">
          <div className="field">
            <label>
              Giá bán (₫) <span className="req">*</span>
            </label>
            <input
              className="input num"
              inputMode="numeric"
              value={form.salePrice || ''}
              onChange={(e) => setForm((f) => ({ ...f, salePrice: e.target.value }))}
            />
            {formErr.salePrice && <div className="err">{formErr.salePrice}</div>}
          </div>
          {!editing ? (
            <div className="field">
              <label>Giá vốn đầu kỳ (₫)</label>
              <input
                className="input num"
                inputMode="numeric"
                value={form.costPrice || ''}
                onChange={(e) => setForm((f) => ({ ...f, costPrice: e.target.value }))}
              />
            </div>
          ) : (
            <div className="field">
              <label>Tồn kho hiện tại</label>
              <div
                className="input"
                style={{ display: 'flex', alignItems: 'center', background: 'var(--sunken)' }}
              >
                {editing.formattedStock}
              </div>
            </div>
          )}
        </div>

        <div className="grid2">
          {!editing && (
            <div className="field">
              <label>Tồn đầu kỳ</label>
              <input
                className="input num"
                inputMode="numeric"
                value={form.initialStock || '0'}
                onChange={(e) => setForm((f) => ({ ...f, initialStock: e.target.value }))}
              />
            </div>
          )}
          <div className="field">
            <label>Định mức tồn tối thiểu</label>
            <input
              className="input num"
              inputMode="numeric"
              value={form.lowStockThreshold || '0'}
              onChange={(e) => setForm((f) => ({ ...f, lowStockThreshold: e.target.value }))}
            />
          </div>
        </div>

        <label className="check">
          <input
            type="checkbox"
            checked={!!form.allowFractionalSale}
            onChange={(e) => setForm((f) => ({ ...f, allowFractionalSale: e.target.checked }))}
          />
          <span>Cho phép bán lẻ số thập phân (hàng cân ký, tối đa 3 chữ số thập phân)</span>
        </label>

        {!editing && (
          <div className="card" style={{ padding: 14 }}>
            <div className="card-h" style={{ marginBottom: 10 }}>
              <h2 style={{ fontSize: 14 }}>Đơn vị quy đổi (tối đa 5)</h2>
              {convUnits.length < 5 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setConvUnits((prev) => [
                      ...prev,
                      { unitId: String(units[units.length - 1]?.id || 8), conversionRate: '6', salePrice: '', barcode: '' },
                    ])
                  }
                >
                  <Plus size={14} /> Thêm đơn vị
                </button>
              )}
            </div>
            {convUnits.length === 0 ? (
              <p className="help">Ví dụ: 1 Lốc = 6 Lon, 1 Thùng = 24 Lon.</p>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {convUnits.map((cu, idx) => (
                  <div key={idx} className="grid2" style={{ gap: 8, paddingBottom: 8, borderBottom: '1px solid var(--line)' }}>
                    <select
                      className="input input-sm"
                      value={cu.unitId}
                      onChange={(e) =>
                        setConvUnits((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, unitId: e.target.value } : x))
                        )
                      }
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                    <input
                      className="input input-sm num"
                      placeholder="Tỷ lệ quy đổi (VD: 24)"
                      value={cu.conversionRate}
                      onChange={(e) =>
                        setConvUnits((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, conversionRate: e.target.value } : x))
                        )
                      }
                    />
                    <input
                      className="input input-sm num"
                      placeholder="Giá bán đơn vị này"
                      value={cu.salePrice}
                      onChange={(e) =>
                        setConvUnits((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, salePrice: e.target.value } : x))
                        )
                      }
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="input input-sm mono"
                        placeholder="Mã vạch"
                        value={cu.barcode}
                        onChange={(e) =>
                          setConvUnits((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, barcode: e.target.value } : x))
                          )
                        }
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setConvUnits((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!delTarget}
        title={`Xóa "${delTarget?.name || ''}"?`}
        message="Nếu sản phẩm chưa phát sinh giao dịch sẽ bị xóa hẳn; nếu đã có giao dịch sẽ chuyển sang trạng thái Ngừng kinh doanh."
        okLabel="Xác nhận"
        danger
        onCancel={() => setDelTarget(null)}
        onConfirm={handleDelete}
      />

      {/* Manual cost adjustment modal */}
      <Modal
        open={!!costTarget}
        title={`Điều chỉnh giá vốn · ${costTarget?.name || ''}`}
        size="sm"
        onClose={() => setCostTarget(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setCostTarget(null)}>
              Hủy
            </button>
            <button type="button" className="btn btn-primary" onClick={handleUpdateCost}>
              Lưu giá vốn
            </button>
          </>
        }
      >
        <div className="field">
          <label>
            Giá vốn bình quân mới (₫) <span className="req">*</span>
          </label>
          <input
            className="input num"
            inputMode="numeric"
            value={newCost}
            onChange={(e) => {
              setNewCost(e.target.value);
              setCostErr('');
            }}
          />
        </div>
        <div className="field">
          <label>
            Lý do điều chỉnh <span className="req">*</span>
          </label>
          <textarea
            className="input"
            rows={2}
            placeholder="Bắt buộc nhập lý do (VD: Điều chỉnh sai sót nhập liệu)"
            value={costReason}
            onChange={(e) => {
              setCostReason(e.target.value);
              setCostErr('');
            }}
          />
        </div>
        {costErr && (
          <div className="err">
            <AlertTriangle size={14} /> {costErr}
          </div>
        )}
      </Modal>

      {/* Add / Edit Product Group Modal */}
      <Modal
        open={groupModalOpen}
        title={editingGroup ? `Sửa nhóm hàng · ${editingGroup.name}` : 'Thêm nhóm hàng mới'}
        size="sm"
        onClose={() => setGroupModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setGroupModalOpen(false)}>
              Hủy
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={savingGroup}
              onClick={handleSaveGroup}
            >
              {savingGroup ? 'Đang lưu…' : editingGroup ? 'Lưu thay đổi' : 'Thêm nhóm hàng'}
            </button>
          </>
        }
      >
        <div className="field">
          <label>Mã nhóm hàng</label>
          <input
            className="input mono"
            placeholder="Ví dụ: NH01 hoặc DO_UONG"
            value={groupForm.code}
            onChange={(e) => {
              setGroupForm((f) => ({ ...f, code: e.target.value }));
              setGroupFormErr('');
            }}
          />
        </div>
        <div className="field">
          <label>
            Tên nhóm hàng <span className="req">*</span>
          </label>
          <input
            className="input"
            placeholder="Ví dụ: Đồ uống, Bánh kẹo, Gia vị..."
            value={groupForm.name}
            onChange={(e) => {
              setGroupForm((f) => ({ ...f, name: e.target.value }));
              setGroupFormErr('');
            }}
          />
        </div>
        <div className="field">
          <label>Nhóm cha (tối đa 2 cấp)</label>
          <select
            className="input"
            value={groupForm.parentId}
            disabled={editingGroupHasChildren}
            onChange={(e) => setGroupForm((f) => ({ ...f, parentId: e.target.value }))}
          >
            <option value="">Không có (Nhóm cấp 1)</option>
            {topLevelGroups
              .filter((g) => !editingGroup || g.id !== editingGroup.id)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
          </select>
          {editingGroupHasChildren && (
            <div className="help">Nhóm này đang có nhóm con nên phải giữ ở cấp 1.</div>
          )}
        </div>
        <div className="field">
          <label>Mô tả</label>
          <textarea
            className="input"
            rows={2}
            placeholder="Mô tả ngắn (không bắt buộc)"
            value={groupForm.description}
            onChange={(e) => setGroupForm((f) => ({ ...f, description: e.target.value }))}
          />
        </div>
        {groupFormErr && (
          <div className="err">
            <AlertTriangle size={14} /> {groupFormErr}
          </div>
        )}
      </Modal>

      {/* Delete Product Group Modal */}
      <Modal
        open={!!delGroupTarget}
        title={`Xóa nhóm hàng "${delGroupTarget?.name || ''}"?`}
        size="sm"
        zConfirm
        onClose={() => setDelGroupTarget(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setDelGroupTarget(null)}>
              Quay lại
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={deletingGroup}
              onClick={handleDeleteGroup}
            >
              {deletingGroup ? 'Đang xóa…' : 'Xóa nhóm'}
            </button>
          </>
        }
      >
        <p style={{ marginTop: 0 }}>
          Nếu nhóm đang có sản phẩm, bạn cần chọn nhóm khác để chuyển toàn bộ sản phẩm sang trước khi xóa.
        </p>
        <div className="field">
          <label>Chuyển sản phẩm sang nhóm</label>
          <select
            className="input"
            value={transferToGroupId}
            onChange={(e) => {
              setTransferToGroupId(e.target.value);
              setDelGroupErr('');
            }}
          >
            <option value="">— Không chuyển (nhóm chưa có sản phẩm) —</option>
            {groups
              .filter((g) => !delGroupTarget || g.id !== delGroupTarget.id)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.parentId ? `↳ ${g.name}` : g.name}
                </option>
              ))}
          </select>
        </div>
        {delGroupErr && (
          <div className="err">
            <AlertTriangle size={14} /> {delGroupErr}
          </div>
        )}
      </Modal>
    </div>
  );
}
