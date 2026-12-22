import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { reportsApi, stockApi } from '../api/services';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/ToastContext';
import { Drawer, EmptyState, NoPermission } from '../components/UI';
import { MOVEMENT_TYPE_META, PAYMENT_METHOD_LABEL } from '../utils/constants';
import {
  formatDateISO,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatQty,
  normalizeVi,
} from '../utils/format';
import { BarChart3, ArrowUpDown, Search, History } from 'lucide-react';

export default function ReportsPage() {
  const { branchId, canViewCost, hasPerm } = useApp();
  const { toast } = useToast();
  const canSales = hasPerm('report_sales.view');
  const canStock = hasPerm('report_stock.view');
  const canLedger = hasPerm('stock.view');

  const [tab, setTab] = useState(canSales ? 'sales' : 'stock');
  const [period, setPeriod] = useState('7');
  const [sales, setSales] = useState(null);
  const [topProducts, setTopProducts] = useState([]);
  const [stockReport, setStockReport] = useState(null);
  const [loading, setLoading] = useState(false);

  const [stockQuery, setStockQuery] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);

  const [ledgerProduct, setLedgerProduct] = useState(null);
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerScope, setLedgerScope] = useState('period');

  useEffect(() => {
    if (tab === 'sales' && !canSales && canStock) setTab('stock');
    if (tab === 'stock' && !canStock && canSales) setTab('sales');
  }, [tab, canSales, canStock]);

  const getRange = useCallback(() => {
    const to = new Date();
    const from = new Date();
    const back = period === '1' ? 0 : period === '7' ? 6 : 29;
    from.setDate(to.getDate() - back);
    return { from: formatDateISO(from), to: formatDateISO(to) };
  }, [period]);

  const load = useCallback(async () => {
    const { from, to } = getRange();
    setLoading(true);
    try {
      if (tab === 'sales' && canSales) {
        const [s, tp] = await Promise.all([
          reportsApi.sales({ branchId, from, to }),
          reportsApi.topProducts({ branchId, from, to, limit: 10 }),
        ]);
        setSales(s);
        setTopProducts(Array.isArray(tp) ? tp : []);
      } else if (tab === 'stock' && canStock) {
        const sr = await reportsApi.stock({ branchId, from, to });
        setStockReport(sr);
      }
    } catch (e) {
      toast(e.message || 'Không thể tải dữ liệu báo cáo.', 'bad');
    } finally {
      setLoading(false);
    }
  }, [branchId, tab, canSales, canStock, getRange, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openLedger = useCallback(
    async (item) => {
      if (!canLedger || !item?.productId) return;
      setLedgerProduct(item);
      setLedgerEntries([]);
      setLedgerLoading(true);
      try {
        const res = await stockApi.ledger(item.productId, branchId);
        const raw = Array.isArray(res)
          ? res
          : res?.items || res?.content || res?.entries || res?.movements || [];
        const normalized = raw.map((row, idx) => {
          const type = row.movementType || row.type || '';
          const rawSigned =
            row.quantityChange ?? row.quantityDelta ?? row.delta ?? row.baseQuantityChange;
          let delta;
          if (rawSigned != null) {
            delta = Number(rawSigned);
          } else {
            const rawQty = Number(row.baseQuantity ?? row.quantity ?? 0);
            delta = type.endsWith('_OUT') ? -Math.abs(rawQty) : rawQty;
          }
          const balanceAfter =
            row.balanceAfter ??
            row.quantityAfter ??
            row.afterQuantity ??
            row.closingQuantity ??
            row.stockAfter ??
            row.onHandAfter ??
            null;
          const time =
            row.createdAt || row.movementAt || row.occurredAt || row.timestamp || row.date || null;
          return {
            ...row,
            _key: row.id ?? `${time || 'row'}-${idx}`,
            type,
            delta,
            balanceAfter: balanceAfter != null ? Number(balanceAfter) : null,
            time,
            dateIso: time ? formatDateISO(time) : null,
            referenceCode:
              row.referenceCode || row.documentCode || row.refCode || row.referenceNumber || '',
            actor:
              row.createdByName ||
              row.employeeName ||
              row.performedByName ||
              row.performedBy ||
              row.createdBy ||
              '',
            note: row.note || row.reason || '',
          };
        });
        setLedgerEntries(normalized);
        const { from: f, to: t } = getRange();
        const hasInPeriod = normalized.some((e) => e.dateIso && e.dateIso >= f && e.dateIso <= t);
        setLedgerScope(hasInPeriod ? 'period' : 'all');
      } catch (e) {
        toast(e.message || 'Không thể tải thẻ kho chi tiết.', 'bad');
      } finally {
        setLedgerLoading(false);
      }
    },
    [branchId, canLedger, getRange, toast]
  );

  const { from, to } = getRange();

  const ledgerInPeriod = useMemo(
    () => ledgerEntries.filter((e) => e.dateIso && e.dateIso >= from && e.dateIso <= to),
    [ledgerEntries, from, to]
  );

  const visibleLedger = ledgerScope === 'period' ? ledgerInPeriod : ledgerEntries;

  const stockItems = useMemo(() => {
    const raw = Array.isArray(stockReport)
      ? stockReport
      : stockReport?.items || stockReport?.products || stockReport?.rows || [];
    return raw.map((item) => {
      const openingQuantity = Number(item.openingQuantity ?? 0);
      const totalInbound = Number(item.totalInbound ?? item.inboundQuantity ?? item.inQuantity ?? 0);
      const totalOutbound = Number(item.totalOutbound ?? item.outboundQuantity ?? item.outQuantity ?? 0);
      const closingOnHand = Number(
        item.closingOnHand ?? item.closingQuantity ?? item.onHandQuantity ?? openingQuantity + totalInbound - totalOutbound
      );
      const reservedQuantity = Number(item.reservedQuantity ?? 0);
      const availableQuantity = Number(item.availableQuantity ?? closingOnHand - reservedQuantity);
      const averageCost = item.averageCost != null ? Number(item.averageCost) : null;
      const closingStockValue =
        item.closingStockValue != null
          ? Number(item.closingStockValue)
          : item.stockValue != null
            ? Number(item.stockValue)
            : null;
      return {
        ...item,
        productId: item.productId ?? item.id,
        productName: item.productName || item.name || '—',
        sku: item.sku || item.productSku || '',
        unitName: item.baseUnitName || item.unitName || item.unit || '',
        openingQuantity,
        totalInbound,
        totalOutbound,
        netChange: totalInbound - totalOutbound,
        closingOnHand,
        reservedQuantity,
        availableQuantity,
        averageCost,
        closingStockValue,
      };
    });
  }, [stockReport]);

  const filteredStockItems = useMemo(() => {
    const q = normalizeVi(stockQuery.trim());
    return stockItems.filter((item) => {
      if (onlyChanged && item.totalInbound === 0 && item.totalOutbound === 0) return false;
      if (!q) return true;
      return (
        normalizeVi(item.productName).includes(q) ||
        normalizeVi(item.sku).includes(q)
      );
    });
  }, [stockItems, stockQuery, onlyChanged]);

  const stockSummary = useMemo(() => {
    const totalInbound = stockItems.reduce((s, i) => s + i.totalInbound, 0);
    const totalOutbound = stockItems.reduce((s, i) => s + i.totalOutbound, 0);
    const totalClosingOnHand = stockItems.reduce((s, i) => s + i.closingOnHand, 0);
    const inboundCount = stockItems.filter((i) => i.totalInbound > 0).length;
    const outboundCount = stockItems.filter((i) => i.totalOutbound > 0).length;
    const computedValue = stockItems.reduce((s, i) => s + (i.closingStockValue ?? 0), 0);
    const totalStockValue =
      stockReport && !Array.isArray(stockReport) && stockReport.totalStockValue != null
        ? Number(stockReport.totalStockValue)
        : computedValue;
    return {
      totalInbound,
      totalOutbound,
      netChange: totalInbound - totalOutbound,
      totalClosingOnHand,
      inboundCount,
      outboundCount,
      totalStockValue,
    };
  }, [stockItems, stockReport]);

  if (!canSales && !canStock) {
    return (
      <NoPermission message="Báo cáo doanh thu và nhập xuất tồn chỉ dành cho Chủ cửa hàng / Quản lý." />
    );
  }

  const pmTotals = sales?.paymentMethodTotals || {};
  const pmSum = Object.values(pmTotals).reduce((s, v) => s + (v || 0), 0) || 1;
  const cogs = sales?.costOfGoodsSold ?? sales?.totalCogs ?? 0;
  const grossProfit = sales?.grossProfit ?? 0;
  const grossMarginText =
    sales?.grossMarginPercent != null
      ? Number(sales.grossMarginPercent).toFixed(1)
      : sales?.netRevenue
        ? ((grossProfit / sales.netRevenue) * 100).toFixed(1)
        : '0';
  const completedOrders = sales?.completedOrderCount ?? sales?.orderCount ?? 0;
  const avgOrderValue =
    sales?.averageOrderValue ?? (completedOrders ? (sales?.netRevenue || 0) / completedOrders : 0);

  return (
    <div>
      <div className="tabs" role="tablist" aria-label="Loại báo cáo">
        {canSales && (
          <button
            type="button"
            className="tab"
            role="tab"
            aria-selected={tab === 'sales'}
            onClick={() => setTab('sales')}
          >
            Doanh thu &amp; lợi nhuận
          </button>
        )}
        {canStock && (
          <button
            type="button"
            className="tab"
            role="tab"
            aria-selected={tab === 'stock'}
            onClick={() => setTab('stock')}
          >
            Nhập – Xuất
          </button>
        )}
      </div>

      <div className="toolbar">
        <div className="seg" role="group" aria-label="Kỳ báo cáo">
          {[
            ['1', 'Hôm nay'],
            ['7', '7 ngày'],
            ['30', '30 ngày'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              style={{ height: 36, padding: '0 16px' }}
              aria-pressed={period === k}
              onClick={() => setPeriod(k)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'stock' && (
          <>
            <div className="search" style={{ maxWidth: 280 }}>
              <Search size={16} className="ic" />
              <input
                className="input"
                placeholder="Tìm tên hàng hóa, SKU…"
                value={stockQuery}
                onChange={(e) => setStockQuery(e.target.value)}
              />
            </div>
            <label className="check" style={{ alignItems: 'center', marginLeft: 4 }}>
              <input
                type="checkbox"
                checked={onlyChanged}
                onChange={(e) => setOnlyChanged(e.target.checked)}
                style={{ marginTop: 0 }}
              />
              <span>Chỉ hàng có phát sinh</span>
            </label>
          </>
        )}
      </div>

      {tab === 'sales' && sales && (
        <div className="stack">
          <div className="kpis">
            <div className="kpi">
              <span className="kpi-l">Doanh thu</span>
              <span className="kpi-v">{formatMoney(sales.netRevenue)}</span>
              <span className="kpi-s">Đã trừ {formatMoney(sales.totalRefunds)} hoàn trả</span>
            </div>
            {canViewCost && (
              <>
                <div className="kpi">
                  <span className="kpi-l">Giá vốn hàng bán</span>
                  <span className="kpi-v">{formatMoney(cogs)}</span>
                  <span className="kpi-s">Bình quân gia quyền</span>
                </div>
                <div className="kpi">
                  <span className="kpi-l">Lợi nhuận</span>
                  <span className="kpi-v">{formatMoney(grossProfit)}</span>
                  <span className="kpi-s">Biên {grossMarginText}%</span>
                </div>
              </>
            )}
            <div className="kpi">
              <span className="kpi-l">Số đơn hoàn thành</span>
              <span className="kpi-v">{completedOrders}</span>
              <span className="kpi-s">TB {formatMoney(avgOrderValue)}/đơn</span>
            </div>
          </div>

          {completedOrders > 0 ? (
            <>
              <div className="dash">
                <section className="card">
                  <div className="card-h">
                    <h2>Doanh thu theo ngày</h2>
                  </div>
                  <div className="table-wrap">
                    <table className="t">
                      <thead>
                        <tr>
                          <th>Ngày</th>
                          <th className="r">Đơn</th>
                          <th className="r">Doanh thu</th>
                          {canViewCost && <th className="r">Giá vốn</th>}
                          {canViewCost && <th className="r">Lợi nhuận</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {(sales.dailyBreakdown || [])
                          .filter((d) => (d.completedOrderCount ?? d.orderCount ?? 0) > 0)
                          .reverse()
                          .map((d) => {
                            const dayOrders = d.completedOrderCount ?? d.orderCount ?? 0;
                            const dayCogs = d.costOfGoodsSold ?? d.cogs ?? 0;
                            const dayProfit = d.grossProfit ?? (d.netRevenue || 0) - dayCogs;
                            return (
                              <tr key={d.date}>
                                <td className="mono">{d.date}</td>
                                <td className="r">{dayOrders}</td>
                                <td className="r">{formatNumber(d.netRevenue)}</td>
                                {canViewCost && <td className="r">{formatNumber(dayCogs)}</td>}
                                {canViewCost && (
                                  <td className="r">
                                    <b>{formatNumber(dayProfit)}</b>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="card">
                  <div className="card-h">
                    <h2>Theo phương thức thanh toán</h2>
                  </div>
                  <div className="split">
                    {Object.entries(pmTotals).map(([method, val]) => (
                      <div key={method}>
                        <div className="trow" style={{ fontSize: 13 }}>
                          <span>{PAYMENT_METHOD_LABEL[method] || method}</span>
                          <span className="num">
                            {formatMoney(val)} · {Math.round(((val || 0) / pmSum) * 100)}%
                          </span>
                        </div>
                        <div className="split-bar">
                          <i style={{ width: `${((val || 0) / pmSum) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              <section className="card">
                <div className="card-h">
                  <h2>Top sản phẩm bán chạy</h2>
                </div>
                <div className="table-wrap">
                  <table className="t">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Sản phẩm</th>
                        <th className="r">SL cơ bản</th>
                        <th className="r">Doanh thu</th>
                        {canViewCost && <th className="r">Lợi nhuận</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {topProducts.map((tp, idx) => (
                        <tr key={tp.productId}>
                          <td className="num">{idx + 1}</td>
                          <td>
                            <div className="cell-title">{tp.productName}</div>
                            <div className="cell-sub mono">{tp.sku}</div>
                          </td>
                          <td className="r">
                            {formatQty(tp.baseQuantitySold)}
                            {tp.unitName ? ` ${tp.unitName}` : ''}
                          </td>
                          <td className="r">{formatNumber(tp.netRevenue)}</td>
                          {canViewCost && (
                            <td className="r">
                              <b>{tp.grossProfit != null ? formatNumber(tp.grossProfit) : '—'}</b>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <EmptyState
              icon={<BarChart3 size={26} />}
              title="Chưa có đơn hàng trong kỳ này"
              description="Khi có đơn bán hàng, số liệu doanh thu và lợi nhuận sẽ hiển thị tại đây."
            />
          )}
        </div>
      )}

      {tab === 'stock' && (
        <div className="stack">
          <div className="kpis">
            <div className="kpi">
              <span className="kpi-l">Tổng số lượng tăng (Nhập)</span>
              <span className="kpi-v up">+{formatQty(stockSummary.totalInbound)}</span>
              <span className="kpi-s">{stockSummary.inboundCount} hàng hóa có nhập</span>
            </div>
            <div className="kpi">
              <span className="kpi-l">Tổng số lượng giảm (Xuất)</span>
              <span className="kpi-v down">−{formatQty(stockSummary.totalOutbound)}</span>
              <span className="kpi-s">{stockSummary.outboundCount} hàng hóa có xuất</span>
            </div>
            <div className="kpi">
              <span className="kpi-l">Biến động ròng</span>
              <span
                className={`kpi-v ${
                  stockSummary.netChange > 0 ? 'up' : stockSummary.netChange < 0 ? 'down' : ''
                }`}
              >
                {stockSummary.netChange > 0
                  ? `+${formatQty(stockSummary.netChange)}`
                  : stockSummary.netChange < 0
                    ? `−${formatQty(Math.abs(stockSummary.netChange))}`
                    : '0'}
              </span>
              <span className="kpi-s">Tổng tăng − Tổng giảm trong kỳ</span>
            </div>
            {canViewCost ? (
              <div className="kpi">
                <span className="kpi-l">Giá trị tồn cuối kỳ</span>
                <span className="kpi-v">{formatMoney(stockSummary.totalStockValue)}</span>
                <span className="kpi-s">
                  Tổng tồn: {formatQty(stockSummary.totalClosingOnHand)} ({stockItems.length} mặt hàng)
                </span>
              </div>
            ) : (
              <div className="kpi">
                <span className="kpi-l">Tổng tồn cuối kỳ</span>
                <span className="kpi-v">{formatQty(stockSummary.totalClosingOnHand)}</span>
                <span className="kpi-s">{stockItems.length} mặt hàng</span>
              </div>
            )}
          </div>

          {loading && !stockReport ? (
            <div className="card" style={{ padding: 24, textAlign: 'center' }}>
              <span className="muted">Đang tải báo cáo nhập xuất…</span>
            </div>
          ) : filteredStockItems.length > 0 ? (
            <section className="card">
              <div className="card-h">
                <h2>Biến động nhập – xuất hàng hóa</h2>
                <span className="muted mono" style={{ fontSize: 12 }}>
                  {from} → {to} · {filteredStockItems.length} mặt hàng
                </span>
              </div>
              <div className="table-wrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>Hàng hóa</th>
                      <th>ĐVT</th>
                      <th className="r">Tồn đầu</th>
                      <th className="r">Tăng (Nhập)</th>
                      <th className="r">Giảm (Xuất)</th>
                      <th className="r">Chênh lệch</th>
                      <th className="r">Tồn cuối</th>
                      {canViewCost && <th className="r">Giá vốn</th>}
                      {canViewCost && <th className="r">Giá trị tồn</th>}
                      {canLedger && <th className="r">Chi tiết</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStockItems.map((item) => (
                      <tr
                        key={item.productId ?? item.sku ?? item.productName}
                        onClick={() => canLedger && openLedger(item)}
                        style={canLedger ? { cursor: 'pointer' } : undefined}
                      >
                        <td>
                          <div className="cell-title">{item.productName}</div>
                          {item.sku && <div className="cell-sub mono">{item.sku}</div>}
                        </td>
                        <td className="muted">{item.unitName || '—'}</td>
                        <td className="r num">{formatQty(item.openingQuantity)}</td>
                        <td className="r num">
                          {item.totalInbound > 0 ? (
                            <span className="pos-diff">+{formatQty(item.totalInbound)}</span>
                          ) : (
                            <span className="muted">0</span>
                          )}
                        </td>
                        <td className="r num">
                          {item.totalOutbound > 0 ? (
                            <span className="neg-diff">−{formatQty(item.totalOutbound)}</span>
                          ) : (
                            <span className="muted">0</span>
                          )}
                        </td>
                        <td className="r num">
                          {item.netChange > 0 ? (
                            <span className="pos-diff">+{formatQty(item.netChange)}</span>
                          ) : item.netChange < 0 ? (
                            <span className="neg-diff">−{formatQty(Math.abs(item.netChange))}</span>
                          ) : (
                            <span className="muted">0</span>
                          )}
                        </td>
                        <td className="r num">
                          <b>{formatQty(item.closingOnHand)}</b>
                          {item.reservedQuantity > 0 && (
                            <div className="cell-sub">
                              Giữ {formatQty(item.reservedQuantity)} · Khả dụng{' '}
                              {formatQty(item.availableQuantity)}
                            </div>
                          )}
                        </td>
                        {canViewCost && (
                          <td className="r num">
                            {item.averageCost != null ? formatNumber(item.averageCost) : '—'}
                          </td>
                        )}
                        {canViewCost && (
                          <td className="r num">
                            <b>
                              {item.closingStockValue != null
                                ? formatNumber(item.closingStockValue)
                                : '—'}
                            </b>
                          </td>
                        )}
                        {canLedger && (
                          <td className="r" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => openLedger(item)}
                            >
                              <History size={14} /> Thẻ kho
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <EmptyState
              icon={<ArrowUpDown size={26} />}
              title={
                stockItems.length > 0
                  ? 'Không có hàng hóa khớp bộ lọc'
                  : 'Chưa có dữ liệu nhập xuất trong kỳ này'
              }
              description={
                stockItems.length > 0
                  ? 'Thử xóa từ khóa tìm kiếm hoặc bỏ chọn "Chỉ hàng có phát sinh".'
                  : 'Khi phát sinh nhập hàng, bán hàng, kiểm kê hoặc xuất hủy, số lượng tăng/giảm sẽ hiển thị tại đây.'
              }
            />
          )}
        </div>
      )}

      <Drawer
        open={!!ledgerProduct}
        title={
          ledgerProduct
            ? `Nhật ký nhập xuất · ${ledgerProduct.productName}`
            : 'Nhật ký nhập xuất'
        }
        onClose={() => setLedgerProduct(null)}
        footer={
          <button type="button" className="btn" onClick={() => setLedgerProduct(null)}>
            Đóng
          </button>
        }
      >
        {ledgerProduct && (
          <div className="stack" style={{ gap: 14 }}>
            <div className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
                <div>
                  <div className="cell-title">{ledgerProduct.productName}</div>
                  <div className="cell-sub mono">
                    {ledgerProduct.sku || '—'}
                    {ledgerProduct.unitName ? ` · ĐVT: ${ledgerProduct.unitName}` : ''}
                  </div>
                </div>
                <span className="muted mono" style={{ fontSize: 12 }}>
                  {from} → {to}
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--line)',
                }}
              >
                <div>
                  <div className="cell-sub">Tồn đầu</div>
                  <div className="num" style={{ fontWeight: 600 }}>
                    {formatQty(ledgerProduct.openingQuantity)}
                  </div>
                </div>
                <div>
                  <div className="cell-sub">Tăng (Nhập)</div>
                  <div className="num pos-diff">+{formatQty(ledgerProduct.totalInbound)}</div>
                </div>
                <div>
                  <div className="cell-sub">Giảm (Xuất)</div>
                  <div className="num neg-diff">−{formatQty(ledgerProduct.totalOutbound)}</div>
                </div>
                <div>
                  <div className="cell-sub">Tồn cuối</div>
                  <div className="num" style={{ fontWeight: 700 }}>
                    {formatQty(ledgerProduct.closingOnHand)}
                  </div>
                </div>
              </div>
            </div>

            <div className="seg" role="group" aria-label="Phạm vi nhật ký" style={{ alignSelf: 'flex-start' }}>
              <button
                type="button"
                style={{ height: 32, padding: '0 12px', fontSize: 13 }}
                aria-pressed={ledgerScope === 'period'}
                onClick={() => setLedgerScope('period')}
              >
                Trong kỳ ({ledgerInPeriod.length})
              </button>
              <button
                type="button"
                style={{ height: 32, padding: '0 12px', fontSize: 13 }}
                aria-pressed={ledgerScope === 'all'}
                onClick={() => setLedgerScope('all')}
              >
                Tất cả ({ledgerEntries.length})
              </button>
            </div>

            {ledgerLoading ? (
              <div className="card" style={{ padding: 24, textAlign: 'center' }}>
                <span className="muted">Đang tải nhật ký nhập xuất…</span>
              </div>
            ) : visibleLedger.length > 0 ? (
              <div className="card">
                <div className="table-wrap">
                  <table className="t">
                    <thead>
                      <tr>
                        <th>Thời gian / Chứng từ</th>
                        <th>Loại</th>
                        <th className="r">Tăng / Giảm</th>
                        <th className="r">Tồn sau</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleLedger.map((entry) => {
                        const meta = MOVEMENT_TYPE_META[entry.type] || {
                          label: entry.type || 'Khác',
                          badge: 'b-muted',
                        };
                        return (
                          <tr key={entry._key}>
                            <td>
                              <div className="cell-title mono" style={{ fontSize: 13 }}>
                                {entry.referenceCode || '—'}
                              </div>
                              <div className="cell-sub">
                                {formatDateTime(entry.time)}
                                {entry.actor ? ` · ${entry.actor}` : ''}
                              </div>
                              {entry.note && (
                                <div className="cell-sub" style={{ fontStyle: 'italic' }}>
                                  {entry.note}
                                </div>
                              )}
                            </td>
                            <td>
                              <span className={`badge ${meta.badge}`}>{meta.label}</span>
                            </td>
                            <td className="r num">
                              {entry.delta > 0 ? (
                                <span className="pos-diff">+{formatQty(entry.delta)}</span>
                              ) : entry.delta < 0 ? (
                                <span className="neg-diff">−{formatQty(Math.abs(entry.delta))}</span>
                              ) : (
                                <span className="muted">0</span>
                              )}
                            </td>
                            <td className="r num">
                              <b>{entry.balanceAfter != null ? formatQty(entry.balanceAfter) : '—'}</b>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<History size={24} />}
                title={
                  ledgerScope === 'period' && ledgerEntries.length > 0
                    ? 'Không có phát sinh trong kỳ này'
                    : 'Chưa có nhật ký nhập xuất'
                }
                description={
                  ledgerScope === 'period' && ledgerEntries.length > 0
                    ? 'Chuyển sang tab "Tất cả" để xem toàn bộ lịch sử thẻ kho của hàng hóa này.'
                    : 'Hàng hóa này chưa ghi nhận giao dịch nhập xuất nào tại chi nhánh.'
                }
              />
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
