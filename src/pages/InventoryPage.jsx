import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  inventoriesApi, normalizeProduct, productsApi, purchasesApi, suppliersApi, unitsApi
} from '../api/services';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/ToastContext';
import { NoPermission } from '../components/UI';
import { PURCHASE_STATUS_META } from '../utils/constants';
import {
  formatDateTime, formatMoney, formatNumber, generateUUID, parseMoney
} from '../utils/format';
import { Plus, Trash2, Check } from 'lucide-react';

export default function InventoryPage() {
  const { branchId, canViewCost, hasPerm } = useApp();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const canPurchaseView = hasPerm('purchase.view');

  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);

  // Purchase form
  const [supId, setSupId] = useState('');
  const [pNote, setPNote] = useState('');
  const [pLines, setPLines] = useState([]);
  const [addPid, setAddPid] = useState('');
  const [addUnitId, setAddUnitId] = useState('');
  const [addQty, setAddQty] = useState('');
  const [addPrice, setAddPrice] = useState('');

  const loadAll = useCallback(async () => {
    const [prods, sups, invs, unitList, pu] = await Promise.all([
      productsApi.list({ branchId }).catch(() => []),
      hasPerm('supplier.view') ? suppliersApi.list().catch(() => []) : [],
      branchId ? inventoriesApi.byBranch(branchId).catch(() => []) : [],
      unitsApi.list().catch(() => []),
      hasPerm('purchase.view') ? purchasesApi.list({ branchId }).catch(() => []) : [],
    ]);

    const unitNameById = {};
    (Array.isArray(unitList) ? unitList : []).forEach((u) => {
      if (u?.id != null) unitNameById[u.id] = u.name;
    });
    const inventoryMap = {};
    (Array.isArray(invs) ? invs : []).forEach((inv) => {
      const pid = inv?.productId ?? inv?.product?.id;
      if (pid != null) inventoryMap[pid] = inv;
    });

    const rawProds = Array.isArray(prods) ? prods : prods?.content || [];
    const normalizedProds = rawProds.map((p) => normalizeProduct(p, { inventoryMap, unitNameById }));

    setProducts(normalizedProds);
    setSuppliers(Array.isArray(sups) ? sups : []);
    setPurchases(Array.isArray(pu) ? pu : []);

    if (normalizedProds.length > 0 && !addPid) {
      setAddPid(String(normalizedProds[0].id));
      setAddUnitId(String(normalizedProds[0].units?.[0]?.id || ''));
    }
    if (Array.isArray(sups) && sups.length > 0 && !supId) {
      setSupId(String(sups[0].id));
    }
  }, [branchId, hasPerm, addPid, supId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Handle ?restock=productId from Dashboard
  useEffect(() => {
    const restockId = Number(searchParams.get('restock'));
    if (restockId && products.length > 0) {
      const p = products.find((x) => x.id === restockId);
      if (p) {
        setPLines((prev) => {
          if (prev.some((l) => l.productId === p.id)) return prev;
          const u = p.units?.[0];
          if (!u) return prev;
          const qty = Math.max(p.lowStockThreshold * 2 - p.onHandQuantity, p.lowStockThreshold || 10);
          return [
            ...prev,
            {
              productId: p.id,
              productName: p.name,
              productUnitId: u.id,
              unitName: u.unitName,
              conversionRate: u.conversionRate,
              quantity: qty,
              unitPrice: p.costPrice || p.salePrice,
            },
          ];
        });
      }
    }
  }, [searchParams, products]);

  if (!canPurchaseView) {
    return <NoPermission message="Bạn chưa có quyền truy cập mục Nhập hàng." />;
  }

  const selectedAddProduct = products.find((p) => String(p.id) === String(addPid));

  const handleAddPurchaseLine = () => {
    const p = selectedAddProduct;
    if (!p) return;
    const u = p.units.find((x) => String(x.id) === String(addUnitId)) || p.units[0];
    if (!u) return;
    const qty = Number(addQty);
    const price = addPrice === '' ? (p.costPrice || p.salePrice) * u.conversionRate : parseMoney(addPrice);
    if (!qty || qty <= 0) {
      toast('Nhập số lượng lớn hơn 0.', 'warn');
      return;
    }
    if (Number.isNaN(price) || price < 0) {
      toast('Nhập giá nhập hợp lệ.', 'warn');
      return;
    }
    setPLines((prev) => [
      ...prev,
      {
        productId: p.id,
        productName: p.name,
        productUnitId: u.id,
        unitName: u.unitName,
        conversionRate: u.conversionRate,
        quantity: qty,
        unitPrice: price,
      },
    ]);
    setAddQty('');
    setAddPrice('');
  };

  const handleSubmitPurchase = async (completeImmediately) => {
    if (pLines.length === 0) return;
    try {
      const res = await purchasesApi.create({
        branchId,
        supplierId: supId ? Number(supId) : null,
        items: pLines.map((l) => ({
          productId: l.productId,
          productUnitId: l.productUnitId,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          discountType: null,
          discountValue: 0,
        })),
        note: pNote.trim() || null,
        completeImmediately,
        idempotencyKey: generateUUID(),
      });
      toast(
        completeImmediately
          ? `Đã hoàn tất phiếu nhập ${res.code}. Tồn kho và giá vốn bình quân đã cập nhật.`
          : `Đã lưu nháp phiếu nhập ${res.code}.`
      );
      setPLines([]);
      setPNote('');
      await loadAll();
    } catch (e) {
      toast(e.message || 'Không thể tạo phiếu nhập.', 'bad');
    }
  };

  const purchaseTotal = pLines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);

  return (
    <div className="stack">
      {hasPerm('purchase.create') && (
        <section className="card stack">
          <div className="card-h" style={{ margin: 0 }}>
            <h2>Lập phiếu nhập hàng mới</h2>
          </div>

          <div className="grid2">
            <div className="field">
              <label>Nhà cung cấp</label>
              <select className="input" value={supId} onChange={(e) => setSupId(e.target.value)}>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Ghi chú phiếu nhập</label>
              <input
                className="input"
                placeholder="Ví dụ: Nhập hàng đợt 1"
                value={pNote}
                onChange={(e) => setPNote(e.target.value)}
              />
            </div>
          </div>

          <div className="inline-form">
            <div className="field">
              <label>Sản phẩm</label>
              <select
                className="input"
                value={addPid}
                onChange={(e) => {
                  const pid = e.target.value;
                  setAddPid(pid);
                  const p = products.find((x) => String(x.id) === pid);
                  setAddUnitId(String(p?.units?.[0]?.id || ''));
                  setAddPrice('');
                }}
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (tồn {p.onHandQuantity})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Đơn vị</label>
              <select
                className="input"
                value={addUnitId}
                onChange={(e) => setAddUnitId(e.target.value)}
              >
                {(selectedAddProduct?.units || []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.unitName} (×{u.conversionRate})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Số lượng</label>
              <input
                className="input num"
                inputMode="numeric"
                placeholder="0"
                value={addQty}
                onChange={(e) => setAddQty(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Giá nhập (₫)</label>
              <input
                className="input num"
                inputMode="numeric"
                placeholder="Mặc định giá vốn"
                value={addPrice}
                onChange={(e) => setAddPrice(e.target.value)}
              />
            </div>
            <button type="button" className="btn" onClick={handleAddPurchaseLine}>
              <Plus size={16} /> Thêm
            </button>
          </div>

          {pLines.length > 0 && (
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr>
                    <th>Sản phẩm</th>
                    <th>Đơn vị</th>
                    <th className="r">SL</th>
                    <th className="r">Giá nhập</th>
                    <th className="r">Thành tiền</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pLines.map((l, idx) => (
                    <tr key={idx}>
                      <td>{l.productName}</td>
                      <td>
                        {l.unitName} (×{l.conversionRate})
                      </td>
                      <td className="r">{l.quantity}</td>
                      <td className="r">{formatNumber(l.unitPrice)}</td>
                      <td className="r">
                        <b>{formatNumber(l.quantity * l.unitPrice)}</b>
                      </td>
                      <td className="acts">
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => setPLines((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="trow big">
            <span>Tổng tiền phiếu nhập</span>
            <span>{formatMoney(purchaseTotal)}</span>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              disabled={pLines.length === 0}
              onClick={() => handleSubmitPurchase(false)}
            >
              Lưu nháp (DRAFT)
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={pLines.length === 0}
              onClick={() => handleSubmitPurchase(true)}
            >
              <Check size={16} /> Hoàn tất nhập kho
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-h">
          <h2>Lịch sử phiếu nhập</h2>
        </div>
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Mã phiếu</th>
                <th>Thời gian</th>
                <th>Nhà cung cấp</th>
                {canViewCost && <th className="r">Tổng tiền</th>}
                <th>Trạng thái</th>
                <th className="acts" />
              </tr>
            </thead>
            <tbody>
              {purchases.map((pu) => {
                const st = PURCHASE_STATUS_META[pu.status] || { label: pu.status, badge: 'b-muted' };
                return (
                  <tr key={pu.id}>
                    <td className="mono">{pu.code}</td>
                    <td className="num">{formatDateTime(pu.createdAt)}</td>
                    <td>{pu.supplierName}</td>
                    {canViewCost && (
                      <td className="r">
                        <b>{pu.totalAmount != null ? formatMoney(pu.totalAmount) : '—'}</b>
                      </td>
                    )}
                    <td>
                      <span className={`badge ${st.badge}`}>{st.label}</span>
                    </td>
                    <td className="acts">
                      {pu.status === 'DRAFT' && hasPerm('purchase.create') && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={async () => {
                            await purchasesApi.complete(pu.id);
                            toast(`Đã hoàn tất phiếu nhập ${pu.code}.`);
                            loadAll();
                          }}
                        >
                          Hoàn tất
                        </button>
                      )}
                      {pu.status === 'COMPLETED' && hasPerm('purchase.delete') && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            try {
                              await purchasesApi.cancel(pu.id, 'Hủy phiếu nhập theo yêu cầu');
                              toast(`Đã hủy phiếu nhập ${pu.code}.`);
                              loadAll();
                            } catch (e) {
                              toast(e.message, 'bad');
                            }
                          }}
                        >
                          Hủy phiếu
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
