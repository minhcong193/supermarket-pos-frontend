import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ordersApi, returnsApi } from '../api/services';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/ToastContext';
import { Drawer, Modal, EmptyState, Pager } from '../components/UI';
import { ORDER_STATUS_META, PAYMENT_METHOD_LABEL } from '../utils/constants';
import { formatDateTime, formatMoney, formatNumber, generateUUID, normalizeVi } from '../utils/format';
import { Search, Plus, Receipt, Printer, RotateCcw, Ban, AlertTriangle } from 'lucide-react';

export default function OrdersPage() {
  const { branchId, hasPerm, refreshShift } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelErr, setCancelErr] = useState('');

  // Return modal
  const [returnTarget, setReturnTarget] = useState(null);
  const [retItems, setRetItems] = useState({});
  const [retReason, setRetReason] = useState('Khách đổi ý');
  const [retIdemKey, setRetIdemKey] = useState('');
  const [retErr, setRetErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!hasPerm('order.view')) return;
    const list = await ordersApi.list({ branchId }).catch(() => []);
    setOrders(Array.isArray(list) ? list : []);
  }, [branchId, hasPerm]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const kw = normalizeVi(q);
    return orders.filter(
      (o) =>
        (!status || o.status === status) &&
        (!kw ||
          normalizeVi(o.code).includes(kw) ||
          normalizeVi(o.customerName).includes(kw) ||
          (o.customerPhone || '').includes(q.trim()))
    );
  }, [orders, q, status]);

  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(page, pages);
  const rows = filtered.slice((curPage - 1) * pageSize, curPage * pageSize);

  const handleCancelOrder = async () => {
    if (!cancelReason.trim()) {
      setCancelErr('Bắt buộc nhập lý do hủy đơn.');
      return;
    }
    setSubmitting(true);
    setCancelErr('');
    try {
      const updated = await ordersApi.cancel(cancelTarget.id, cancelReason.trim());
      toast(`Đã hủy đơn ${updated.code}. Tồn kho đã được hoàn lại.`);
      setCancelTarget(null);
      setCancelReason('');
      setSelected(updated);
      await load();
    } catch (e) {
      setCancelErr(e.message || 'Không thể hủy đơn.');
    } finally {
      setSubmitting(false);
    }
  };

  const openReturnModal = (order) => {
    setReturnTarget(order);
    const init = {};
    (order.items || []).forEach((it) => {
      init[it.id] = { qty: '', defective: false };
    });
    setRetItems(init);
    setRetReason('Hàng lỗi, hư hỏng');
    setRetIdemKey(generateUUID());
    setRetErr('');
  };

  const handleReturnSubmit = async () => {
    const itemsPayload = [];
    for (const it of returnTarget.items || []) {
      const entry = retItems[it.id];
      const qty = Number(entry?.qty) || 0;
      if (qty > 0) {
        const max = it.quantity - (it.returnedQuantity || 0);
        if (qty > max) {
          setRetErr(`"${it.productName}" chỉ được trả tối đa ${max}.`);
          return;
        }
        itemsPayload.push({
          originalOrderItemId: it.id,
          quantity: qty,
          defective: !!entry.defective,
        });
      }
    }
    if (itemsPayload.length === 0) {
      setRetErr('Nhập số lượng trả cho ít nhất một sản phẩm.');
      return;
    }
    setSubmitting(true);
    setRetErr('');
    try {
      const res = await returnsApi.create({
        originalOrderId: returnTarget.id,
        originalOrderCode: returnTarget.code,
        branchId: returnTarget.branchId,
        items: itemsPayload,
        reason: retReason.trim(),
        idempotencyKey: retIdemKey,
      });
      toast(
        `Đã lập phiếu trả ${res.code} · hoàn ${formatMoney(res.totalRefund)}.${
          res.autoDisposalCode ? ` Tự động tạo phiếu xuất hủy ${res.autoDisposalCode} (chờ duyệt).` : ''
        }`
      );
      setReturnTarget(null);
      setSelected(null);
      await Promise.all([load(), refreshShift()]);
    } catch (e) {
      setRetErr(e.message || 'Không thể tạo phiếu trả hàng.');
    } finally {
      setSubmitting(false);
    }
  };

  const canReturn =
    selected &&
    selected.status !== 'CANCELLED' &&
    selected.status !== 'FULLY_RETURNED' &&
    (selected.items || []).some((i) => i.quantity > (i.returnedQuantity || 0));

  const canCancel = selected && selected.status === 'COMPLETED' && hasPerm('order.delete');

  return (
    <div>
      <div className="toolbar">
        <div className="search">
          <Search size={16} className="ic" />
          <input
            className="input"
            placeholder="Tìm mã hóa đơn (HD...), tên hoặc SĐT khách"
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
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          {Object.entries(ORDER_STATUS_META).map(([k, m]) => (
            <option key={k} value={k}>
              {m.label}
            </option>
          ))}
        </select>
        <span className="spacer" />
        {hasPerm('order.create') && (
          <button type="button" className="btn btn-primary" onClick={() => navigate('/pos')}>
            <Plus size={16} /> Tạo đơn POS
          </button>
        )}
      </div>

      {filtered.length > 0 ? (
        <>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Mã hóa đơn</th>
                  <th>Thời gian</th>
                  <th>Khách hàng</th>
                  <th className="r">Số dòng</th>
                  <th className="r">Khách trả</th>
                  <th>Thanh toán</th>
                  <th>Trạng thái</th>
                  <th className="acts" />
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => {
                  const st = ORDER_STATUS_META[o.status] || { label: o.status, badge: 'b-muted' };
                  const pm = (o.payments || [])
                    .map((p) => PAYMENT_METHOD_LABEL[p.method] || p.method)
                    .join(' + ');
                  return (
                    <tr key={o.id} className="click" onClick={() => setSelected(o)}>
                      <td className="mono">{o.code}</td>
                      <td className="num">{formatDateTime(o.createdAt)}</td>
                      <td>
                        <div className="cell-title">{o.customerName || 'Khách lẻ'}</div>
                        {o.customerPhone && <div className="cell-sub mono">{o.customerPhone}</div>}
                      </td>
                      <td className="r">{o.items?.length || 0}</td>
                      <td className="r">
                        <b>{formatMoney(o.totalPayable)}</b>
                      </td>
                      <td>{pm || '—'}</td>
                      <td>
                        <span className={`badge ${st.badge}`}>{st.label}</span>
                      </td>
                      <td className="acts">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(o);
                          }}
                        >
                          Xem
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager
            page={curPage}
            pages={pages}
            total={filtered.length}
            from={(curPage - 1) * pageSize + 1}
            to={Math.min(curPage * pageSize, filtered.length)}
            onPage={setPage}
          />
        </>
      ) : (
        <EmptyState
          icon={<Receipt size={26} />}
          title="Không có hóa đơn phù hợp"
          description="Thử tìm theo mã HDxxxxxx, SĐT khách hàng hoặc bỏ lọc trạng thái."
          action={
            <button
              type="button"
              className="btn"
              onClick={() => {
                setQ('');
                setStatus('');
              }}
            >
              Xóa bộ lọc
            </button>
          }
        />
      )}

      {/* Order detail drawer */}
      <Drawer
        open={!!selected}
        title={selected ? `Hóa đơn ${selected.code}` : ''}
        onClose={() => setSelected(null)}
        footer={
          selected && (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => toast(`Đã gửi lệnh in lại hóa đơn ${selected.code} (theo snapshot cấu hình lúc bán).`)}
              >
                <Printer size={16} /> In lại
              </button>
              {canCancel && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    setCancelTarget(selected);
                    setCancelReason('');
                    setCancelErr('');
                  }}
                >
                  <Ban size={16} /> Hủy đơn
                </button>
              )}
              {hasPerm('return.create') && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canReturn}
                  onClick={() => openReturnModal(selected)}
                >
                  <RotateCcw size={16} /> Trả hàng
                </button>
              )}
            </>
          )
        }
      >
        {selected && (
          <>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className={`badge ${(ORDER_STATUS_META[selected.status] || {}).badge || 'b-muted'}`}>
                {(ORDER_STATUS_META[selected.status] || {}).label || selected.status}
              </span>
              <span className="muted">
                {formatDateTime(selected.createdAt)} · Thu ngân {selected.cashierName}
              </span>
            </div>

            <dl className="kv">
              <dt>Khách hàng</dt>
              <dd>
                {selected.customerName || 'Khách lẻ'}
                {selected.customerPhone ? ` · ${selected.customerPhone}` : ''}
              </dd>
              <dt>Thanh toán</dt>
              <dd>
                {(selected.payments || [])
                  .map((p) => `${PAYMENT_METHOD_LABEL[p.method] || p.method}: ${formatMoney(p.amount)}`)
                  .join(' | ')}
              </dd>
              {selected.cancelReason && (
                <>
                  <dt>Lý do hủy</dt>
                  <dd>{selected.cancelReason}</dd>
                </>
              )}
            </dl>

            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr>
                    <th>Hàng hóa</th>
                    <th className="r">SL</th>
                    <th className="r">Đơn giá</th>
                    <th className="r">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {(selected.items || []).map((it) => (
                    <tr key={it.id}>
                      <td>
                        <div className="cell-title">{it.productName}</div>
                        <div className="cell-sub">{it.invoiceLineLabel}</div>
                        {it.returnedQuantity > 0 && (
                          <div className="cell-sub" style={{ color: 'var(--warn)' }}>
                            Đã trả {it.returnedQuantity} {it.unitName} (−{formatMoney(it.refundedAmount)})
                          </div>
                        )}
                      </td>
                      <td className="r">{it.quantity}</td>
                      <td className="r">{formatNumber(it.unitPrice)}</td>
                      <td className="r">{formatNumber(it.lineRefundableTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <dl className="kv" style={{ justifyContent: 'end' }}>
              <dt>Tạm tính</dt>
              <dd>{formatMoney(selected.subtotal)}</dd>
              {selected.orderDiscountAmount > 0 && (
                <>
                  <dt>Giảm giá đơn</dt>
                  <dd>− {formatMoney(selected.orderDiscountAmount)}</dd>
                </>
              )}
              {selected.totalTax > 0 && (
                <>
                  <dt>Thuế VAT</dt>
                  <dd>{formatMoney(selected.totalTax)}</dd>
                </>
              )}
              {selected.roundingLabel && (
                <>
                  <dt>Làm tròn</dt>
                  <dd>{selected.roundingLabel}</dd>
                </>
              )}
              <dt>
                <b>Khách cần trả</b>
              </dt>
              <dd>
                <b>{formatMoney(selected.totalPayable)}</b>
              </dd>
              <dt>Khách đã đưa</dt>
              <dd>{formatMoney(selected.totalPaid)}</dd>
              {selected.changeAmount > 0 && (
                <>
                  <dt>Tiền thừa</dt>
                  <dd>{formatMoney(selected.changeAmount)}</dd>
                </>
              )}
            </dl>
          </>
        )}
      </Drawer>

      {/* Cancel order modal */}
      <Modal
        open={!!cancelTarget}
        title={`Hủy hóa đơn ${cancelTarget?.code || ''}`}
        size="sm"
        onClose={() => setCancelTarget(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setCancelTarget(null)}>
              Quay lại
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={submitting}
              onClick={handleCancelOrder}
            >
              Xác nhận hủy đơn
            </button>
          </>
        }
      >
        <p className="muted">
          Hủy đơn sẽ cộng lại toàn bộ tồn kho và ghi thẻ kho <code className="mono">SALE_CANCEL_IN</code>.
        </p>
        <div className="field">
          <label htmlFor="cancelReason">
            Lý do hủy <span className="req">*</span>
          </label>
          <textarea
            id="cancelReason"
            className="input"
            rows={2}
            placeholder="Ví dụ: Khách đổi ý, nhập nhầm sản phẩm..."
            value={cancelReason}
            onChange={(e) => {
              setCancelReason(e.target.value);
              setCancelErr('');
            }}
          />
          {cancelErr && (
            <div className="err">
              <AlertTriangle size={14} /> {cancelErr}
            </div>
          )}
        </div>
      </Modal>

      {/* Return goods modal */}
      <Modal
        open={!!returnTarget}
        title={`Trả hàng · ${returnTarget?.code || ''}`}
        size="md"
        onClose={() => setReturnTarget(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setReturnTarget(null)}>
              Hủy
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={handleReturnSubmit}
            >
              {submitting ? 'Đang xử lý…' : 'Xác nhận trả hàng'}
            </button>
          </>
        }
      >
        {returnTarget && (
          <>
            <p className="muted">
              Đánh dấu <b>Hàng lỗi / hỏng</b> sẽ tự động tạo kèm phiếu xuất hủy ở trạng thái{' '}
              <code className="mono">PENDING_APPROVAL</code> (và giữ tồn).
            </p>
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr>
                    <th>Hàng hóa</th>
                    <th className="r">Còn trả được</th>
                    <th className="r">SL trả</th>
                    <th className="c">Hàng lỗi?</th>
                  </tr>
                </thead>
                <tbody>
                  {(returnTarget.items || []).map((it) => {
                    const max = it.quantity - (it.returnedQuantity || 0);
                    const val = retItems[it.id] || { qty: '', defective: false };
                    return (
                      <tr key={it.id}>
                        <td>
                          <div className="cell-title">{it.productName}</div>
                          <div className="cell-sub">
                            {formatMoney(it.unitPrice)}/{it.unitName}
                          </div>
                        </td>
                        <td className="r">{max}</td>
                        <td className="r">
                          <input
                            className="input input-sm qty-in num"
                            inputMode="numeric"
                            disabled={max <= 0}
                            placeholder="0"
                            value={val.qty}
                            onChange={(e) =>
                              setRetItems((prev) => ({
                                ...prev,
                                [it.id]: { ...val, qty: e.target.value },
                              }))
                            }
                          />
                        </td>
                        <td className="c">
                          <input
                            type="checkbox"
                            disabled={max <= 0}
                            checked={val.defective}
                            onChange={(e) =>
                              setRetItems((prev) => ({
                                ...prev,
                                [it.id]: { ...val, defective: e.target.checked },
                              }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="field">
              <label htmlFor="retReason">Lý do trả hàng</label>
              <input
                id="retReason"
                className="input"
                value={retReason}
                onChange={(e) => setRetReason(e.target.value)}
              />
            </div>

            {retErr && (
              <div className="err">
                <AlertTriangle size={14} /> {retErr}
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
