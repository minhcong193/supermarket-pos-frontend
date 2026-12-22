import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  disposalsApi, productsApi, purchasesApi, stockApi, stocktakesApi, suppliersApi
} from '../api/services';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/ToastContext';
import { EmptyState, NoPermission } from '../components/UI';
import {
  DISPOSAL_STATUS_META, MOVEMENT_TYPE_META, PURCHASE_STATUS_META, STOCKTAKE_STATUS_META
} from '../utils/constants';
import {
  formatDateTime, formatMoney, formatNumber, generateUUID, parseMoney
} from '../utils/format';
import { Plus, Trash2, Check, X, Warehouse, AlertTriangle } from 'lucide-react';

export default function InventoryPage() {
  const { branchId, canViewCost, hasPerm } = useApp();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canPurchaseView = hasPerm('purchase.view');
  const canStocktakeView = hasPerm('stocktake.view');
  const canDisposalView = hasPerm('disposal.view');
  const canStockView = hasPerm('stock.view');

  const allowedTabs = [
    canPurchaseView && 'purchase',
    canStocktakeView && 'stocktake',
    canDisposalView && 'disposal',
    canStockView && 'stock',
  ].filter(Boolean);

  const requestedTab = searchParams.get('tab');
  const tab = allowedTabs.includes(requestedTab) ? requestedTab : allowedTabs[0] || 'stock';

  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [stocktakes, setStocktakes] = useState([]);
  const [disposals, setDisposals] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [ledgerProdId, setLedgerProdId] = useState('');

  // Purchase form
  const [supId, setSupId] = useState('');
  const [pNote, setPNote] = useState('');
  const [pLines, setPLines] = useState([]);
  const [addPid, setAddPid] = useState('');
  const [addUnitId, setAddUnitId] = useState('');
  const [addQty, setAddQty] = useState('');
  const [addPrice, setAddPrice] = useState('');

  // Stocktake form
  const [counts, setCounts] = useState({});
  const [stNote, setStNote] = useState('');

  // Disposal form
  const [dispReason, setDispReason] = useState('');
  const [dispPid, setDispPid] = useState('');
  const [dispQty, setDispQty] = useState('');
  const [dispLines, setDispLines] = useState([]);

  const loadAll = useCallback(async () => {
    const [prods, sups, av, lg] = await Promise.all([
      productsApi.list({ branchId }).catch(() => []),
      hasPerm('supplier.view') ? suppliersApi.list().catch(() => []) : [],
      hasPerm('stock.view') ? stockApi.availability(branchId).catch(() => []) : [],
      hasPerm('stock.view')
        ? stockApi.ledger(ledgerProdId || undefined, branchId).catch(() => [])
        : [],
    ]);
    setProducts(Array.isArray(prods) ? prods : []);
    setSuppliers(Array.isArray(sups) ? sups : []);
    setAvailability(Array.isArray(av) ? av : []);
    setLedger(Array.isArray(lg) ? lg : []);

    if (prods.length > 0 && !addPid) {
      setAddPid(String(prods[0].id));
      setAddUnitId(String(prods[0].units?.[0]?.id || ''));
      setDispPid(String(prods[0].id));
    }
    if (sups.length > 0 && !supId) setSupId(String(sups[0].id));

    if (hasPerm('purchase.view')) {
      const pu = await purchasesApi.list({ branchId }).catch(() => []);
      setPurchases(Array.isArray(pu) ? pu : []);
    }
    if (hasPerm('stocktake.view')) {
      const st = await stocktakesApi.list({ branchId }).catch(() => []);
      setStocktakes(Array.isArray(st) ? st : []);
    }
    if (hasPerm('disposal.view')) {
      const dp = await disposalsApi.list({ branchId }).catch(() => []);
      setDisposals(Array.isArray(dp) ? dp : []);
    }
  }, [branchId, hasPerm, ledgerProdId, addPid, supId]);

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

  const setTab = (t) => setSearchParams({ tab: t });

  const selectedAddProduct = products.find((p) => String(p.id) === String(addPid));

  const handleAddPurchaseLine = () => {
    const p = selectedAddProduct;
    if (!p) return;
    const u = p.units.find((x) => String(x.id) === String(addUnitId)) || p.units[0];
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

  const handleCreateStocktake = async () => {
    const items = Object.entries(counts)
      .filter(([, v]) => v !== '' && !Number.isNaN(Number(v)))
      .map(([pid, v]) => ({ productId: Number(pid), countedBaseQuantity: Number(v) }));
    if (items.length === 0) {
      toast('Nhập số đếm thực tế cho ít nhất 1 sản phẩm.', 'warn');
      return;
    }
    try {
      const st = await stocktakesApi.create({
        branchId,
        items,
        note: stNote.trim() || 'Kiểm kê định kỳ',
        idempotencyKey: generateUUID(),
      });
      toast(`Đã tạo phiếu kiểm kê ${st.code} (Đang kiểm). Bấm Duyệt cân bằng để cập nhật tồn.`);
      setCounts({});
      setStNote('');
      await loadAll();
    } catch (e) {
      toast(e.message || 'Không thể tạo phiếu kiểm kê.', 'bad');
    }
  };

  const handleAddDisposalLine = () => {
    const p = products.find((x) => String(x.id) === String(dispPid));
    const qty = Number(dispQty);
    if (!p || !qty || qty <= 0) return;
    const u = p.units[0];
    setDispLines((prev) => [
      ...prev,
      { productId: p.id, productName: p.name, productUnitId: u.id, unitName: u.unitName, quantity: qty },
    ]);
    setDispQty('');
  };

  const handleCreateDisposal = async (submitImmediately) => {
    if (!dispReason.trim()) {
      toast('Bắt buộc nhập lý do xuất hủy.', 'bad');
      return;
    }
    if (dispLines.length === 0) {
      toast('Thêm ít nhất 1 sản phẩm vào phiếu xuất hủy.', 'warn');
      return;
    }
    try {
      const res = await disposalsApi.create({
        branchId,
        reason: dispReason.trim(),
        items: dispLines.map((l) => ({
          productId: l.productId,
          productUnitId: l.productUnitId,
          quantity: l.quantity,
        })),
        submitImmediately,
        idempotencyKey: generateUUID(),
      });
      toast(
        submitImmediately
          ? `Đã gửi duyệt phiếu xuất hủy ${res.code} và giữ tồn khả dụng.`
          : `Đã lưu nháp phiếu xuất hủy ${res.code}.`
      );
      setDispLines([]);
      setDispReason('');
      await loadAll();
    } catch (e) {
      toast(e.message || 'Không thể tạo phiếu xuất hủy.', 'bad');
    }
  };

  const purchaseTotal = pLines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);

  return (
    <div>
      <div className="tabs" role="tablist">
        {canPurchaseView && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'purchase'} onClick={() => setTab('purchase')}>
            Nhập hàng
          </button>
        )}
        {canStocktakeView && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'stocktake'} onClick={() => setTab('stocktake')}>
            Kiểm kê
          </button>
        )}
        {canDisposalView && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'disposal'} onClick={() => setTab('disposal')}>
            Xuất hủy ({disposals.filter((d) => d.status === 'PENDING_APPROVAL').length} chờ duyệt)
          </button>
        )}
        {canStockView && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'stock'} onClick={() => setTab('stock')}>
            Tồn khả dụng & Thẻ kho
          </button>
        )}
      </div>

      {/* TAB 1: PURCHASE */}
      {tab === 'purchase' && canPurchaseView && (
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
        )}

      {/* TAB 2: STOCKTAKE */}
      {tab === 'stocktake' && canStocktakeView && (
          <div className="stack">
            {hasPerm('stocktake.create') && (
            <section className="card stack">
              <div className="card-h" style={{ margin: 0 }}>
                <h2>Tạo phiếu kiểm kê mới</h2>
                <button type="button" className="btn btn-primary" onClick={handleCreateStocktake}>
                  <Plus size={16} /> Tạo phiếu kiểm kê
                </button>
              </div>
              <div className="field">
                <label>Ghi chú kiểm kê</label>
                <input
                  className="input"
                  placeholder="Ví dụ: Kiểm kê cuối tuần"
                  value={stNote}
                  onChange={(e) => setStNote(e.target.value)}
                />
              </div>
              <div className="table-wrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>Sản phẩm</th>
                      <th className="r">Tồn hệ thống</th>
                      <th className="r">Thực tế đếm</th>
                      <th className="r">Chênh lệch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.slice(0, 15).map((p) => {
                      const raw = counts[p.id] ?? '';
                      const diff = raw === '' || Number.isNaN(Number(raw)) ? null : Number(raw) - p.onHandQuantity;
                      return (
                        <tr key={p.id}>
                          <td>
                            <div className="cell-title">{p.name}</div>
                            <div className="cell-sub mono">{p.sku}</div>
                          </td>
                          <td className="r">
                            {p.onHandQuantity} {p.baseUnitName}
                          </td>
                          <td className="r">
                            <input
                              className="input input-sm qty-in num"
                              inputMode="numeric"
                              placeholder="—"
                              value={raw}
                              onChange={(e) => setCounts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                            />
                          </td>
                          <td className={`r ${diff > 0 ? 'pos-diff' : diff < 0 ? 'neg-diff' : ''}`}>
                            {diff === null ? '—' : diff === 0 ? 'Khớp' : `${diff > 0 ? '+' : ''}${diff}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            )}

            {stocktakes.length > 0 && (
              <section className="card">
                <div className="card-h">
                  <h2>Danh sách phiếu kiểm kê</h2>
                </div>
                <div className="table-wrap">
                  <table className="t">
                    <thead>
                      <tr>
                        <th>Mã phiếu</th>
                        <th>Thời gian</th>
                        <th>Người lập</th>
                        <th>Số mặt hàng</th>
                        <th>Trạng thái</th>
                        <th className="acts" />
                      </tr>
                    </thead>
                    <tbody>
                      {stocktakes.map((st) => {
                        const meta = STOCKTAKE_STATUS_META[st.status] || { label: st.status, badge: 'b-muted' };
                        return (
                          <tr key={st.id}>
                            <td className="mono">{st.code}</td>
                            <td className="num">{formatDateTime(st.createdAt)}</td>
                            <td>{st.createdBy}</td>
                            <td>{st.items?.length || 0} SP</td>
                            <td>
                              <span className={`badge ${meta.badge}`}>{meta.label}</span>
                            </td>
                            <td className="acts">
                              {st.status === 'COUNTING' && (
                                <>
                                  {hasPerm('stocktake_approval.update') && (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-primary"
                                      style={{ marginRight: 6 }}
                                      onClick={async () => {
                                        try {
                                          await stocktakesApi.approve(st.id);
                                          toast(`Đã duyệt cân bằng kho phiếu ${st.code}.`);
                                          loadAll();
                                        } catch (e) {
                                          toast(e.message, 'bad');
                                        }
                                      }}
                                    >
                                      Duyệt cân bằng
                                    </button>
                                  )}
                                  {hasPerm('stocktake.update') && (
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={async () => {
                                        await stocktakesApi.cancel(st.id);
                                        toast(`Đã hủy phiếu ${st.code}.`);
                                        loadAll();
                                      }}
                                    >
                                      Hủy
                                    </button>
                                  )}
                                </>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}

      {/* TAB 3: DISPOSAL */}
      {tab === 'disposal' && canDisposalView && (
          <div className="stack">
            {hasPerm('disposal.create') && (
            <section className="card stack">
              <div className="card-h" style={{ margin: 0 }}>
                <h2>Lập phiếu xuất hủy hàng hỏng / hết hạn</h2>
              </div>
              <div className="field">
                <label>
                  Lý do xuất hủy <span className="req">*</span>
                </label>
                <input
                  className="input"
                  placeholder="Ví dụ: Hàng hết hạn sử dụng, vỡ hỏng trong kho..."
                  value={dispReason}
                  onChange={(e) => setDispReason(e.target.value)}
                />
              </div>
              <div className="grid3" style={{ alignItems: 'end' }}>
                <div className="field">
                  <label>Sản phẩm</label>
                  <select className="input" value={dispPid} onChange={(e) => setDispPid(e.target.value)}>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (khả dụng {p.availableQuantity})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Số lượng hủy</label>
                  <input
                    className="input num"
                    inputMode="numeric"
                    value={dispQty}
                    onChange={(e) => setDispQty(e.target.value)}
                  />
                </div>
                <button type="button" className="btn" onClick={handleAddDisposalLine}>
                  <Plus size={16} /> Thêm dòng
                </button>
              </div>
              {dispLines.length > 0 && (
                <div className="rows">
                  {dispLines.map((l, idx) => (
                    <div key={idx} className="row">
                      <div className="row-main">
                        <b>{l.productName}</b>
                      </div>
                      <span className="badge b-warn">
                        {l.quantity} {l.unitName}
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setDispLines((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={dispLines.length === 0}
                  onClick={() => handleCreateDisposal(false)}
                >
                  Lưu nháp
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={dispLines.length === 0}
                  onClick={() => handleCreateDisposal(true)}
                >
                  Gửi duyệt & giữ tồn
                </button>
              </div>
            </section>
            )}

            <section className="card">
              <div className="card-h">
                <h2>Danh sách phiếu xuất hủy</h2>
              </div>
              <div className="table-wrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>Mã phiếu</th>
                      <th>Thời gian</th>
                      <th>Lý do</th>
                      <th>Người lập</th>
                      <th>Trạng thái</th>
                      <th className="acts" />
                    </tr>
                  </thead>
                  <tbody>
                    {disposals.map((d) => {
                      const meta = DISPOSAL_STATUS_META[d.status] || { label: d.status, badge: 'b-muted' };
                      return (
                        <tr key={d.id}>
                          <td className="mono">{d.code}</td>
                          <td className="num">{formatDateTime(d.createdAt)}</td>
                          <td>
                            <div className="cell-title">{d.reason}</div>
                            <div className="cell-sub">
                              {(d.items || []).map((i) => `${i.productName} (${i.quantity} ${i.unitName})`).join(', ')}
                            </div>
                          </td>
                          <td>{d.createdBy}</td>
                          <td>
                            <span className={`badge ${meta.badge}`}>{meta.label}</span>
                          </td>
                          <td className="acts">
                            {d.status === 'DRAFT' && hasPerm('disposal.create') && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={async () => {
                                  await disposalsApi.submit(d.id);
                                  toast(`Đã gửi duyệt ${d.code}.`);
                                  loadAll();
                                }}
                              >
                                Gửi duyệt
                              </button>
                            )}
                            {d.status === 'PENDING_APPROVAL' && hasPerm('disposal_approval.update') && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  style={{ marginRight: 6 }}
                                  onClick={async () => {
                                    try {
                                      await disposalsApi.approve(d.id);
                                      toast(`Đã duyệt xuất hủy ${d.code}. Tồn thực đã trừ.`);
                                      loadAll();
                                    } catch (e) {
                                      toast(e.message, 'bad');
                                    }
                                  }}
                                >
                                  Duyệt
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={async () => {
                                    await disposalsApi.reject(d.id, 'Không đạt điều kiện hủy');
                                    toast(`Đã từ chối ${d.code} và nhả tồn giữ.`);
                                    loadAll();
                                  }}
                                >
                                  Từ chối
                                </button>
                              </>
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
        )}

      {/* TAB 4: STOCK AVAILABILITY & LEDGER */}
      {tab === 'stock' && canStockView && (
        <div className="stack">
          <section className="card">
            <div className="card-h">
              <h2>Tồn thực · Tồn giữ · Tồn khả dụng</h2>
            </div>
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Sản phẩm</th>
                    <th className="r">Tồn thực</th>
                    <th className="r">Đang giữ</th>
                    <th className="r">Khả dụng</th>
                    {canViewCost && <th className="r">Giá vốn BQ</th>}
                    {canViewCost && <th className="r">Giá trị tồn</th>}
                  </tr>
                </thead>
                <tbody>
                  {availability.map((row) => (
                    <tr key={row.productId}>
                      <td className="mono">{row.sku}</td>
                      <td>
                        <div className="cell-title">{row.productName}</div>
                        <div className="cell-sub">{row.formattedStock}</div>
                      </td>
                      <td className="r">{formatNumber(row.onHandQuantity)}</td>
                      <td className="r">
                        {row.reservedQuantity > 0 ? (
                          <span className="badge b-warn">{row.reservedQuantity}</span>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td className="r">
                        <b>{formatNumber(row.availableQuantity)}</b>
                      </td>
                      {canViewCost && (
                        <td className="r">{row.averageCost != null ? formatNumber(row.averageCost) : '—'}</td>
                      )}
                      {canViewCost && (
                        <td className="r">
                          <b>{row.stockValue != null ? formatMoney(row.stockValue) : '—'}</b>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="card-h">
              <h2>Thẻ kho chi tiết (mới nhất trước)</h2>
              <select
                className="input input-sm"
                value={ledgerProdId}
                onChange={(e) => setLedgerProdId(e.target.value)}
              >
                <option value="">Tất cả sản phẩm</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            {ledger.length > 0 ? (
              <div className="table-wrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Chứng từ</th>
                      <th>Loại</th>
                      <th>Sản phẩm</th>
                      <th className="r">Biến động</th>
                      <th className="r">Tồn sau</th>
                      <th>Người thực hiện</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.slice(0, 60).map((l) => {
                      const meta = MOVEMENT_TYPE_META[l.movementType] || {
                        label: l.movementType,
                        badge: 'b-muted',
                      };
                      return (
                        <tr key={l.id}>
                          <td className="num">{formatDateTime(l.createdAt)}</td>
                          <td className="mono">{l.referenceCode}</td>
                          <td>
                            <span className={`badge ${meta.badge}`}>{meta.label}</span>
                          </td>
                          <td>{l.productName}</td>
                          <td className={`r ${l.quantityChange > 0 ? 'pos-diff' : 'neg-diff'}`}>
                            {l.quantityChange > 0 ? '+' : ''}
                            {l.quantityChange}
                          </td>
                          <td className="r">{formatNumber(l.balanceAfter)}</td>
                          <td>{l.createdBy}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={<Warehouse size={26} />} title="Chưa có biến động thẻ kho" />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
