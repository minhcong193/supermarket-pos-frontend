import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  inventoriesApi,
  normalizeProduct,
  ordersApi,
  productsApi,
  reportsApi,
  unitsApi,
} from '../api/services';
import { useApp } from '../context/AppContext';
import { EmptyState } from '../components/UI';
import { ORDER_STATUS_META, PAYMENT_METHOD_LABEL } from '../utils/constants';
import { DOW_VI, formatDateISO, formatMoney, formatNumber, formatQty, formatTime, pad } from '../utils/format';
import { AlertTriangle, Check } from 'lucide-react';

export default function DashboardPage() {
  const { branchId, canViewCost, currentShift, hasPerm } = useApp();
  const navigate = useNavigate();
  const [dash, setDash] = useState(null);
  const [sales7, setSales7] = useState(null);
  const [topProducts, setTopProducts] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [stockAlerts, setStockAlerts] = useState({ outOfStock: 0, lowStock: 0, items: [] });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!hasPerm('dashboard.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const today = new Date();
      const from7 = new Date();
      from7.setDate(today.getDate() - 6);
      const canSales = hasPerm('report_sales.view');
      const canOrder = hasPerm('order.view');
      const canProduct = hasPerm('product.view');
      const [d, s, tp, ords, prods, invs, unitList] = await Promise.all([
        reportsApi.dashboard(branchId),
        canSales
          ? reportsApi.sales({ branchId, from: formatDateISO(from7), to: formatDateISO(today) }).catch(() => null)
          : Promise.resolve(null),
        canSales
          ? reportsApi.topProducts({ branchId, from: formatDateISO(from7), to: formatDateISO(today), limit: 5 }).catch(() => [])
          : Promise.resolve([]),
        canOrder
          ? ordersApi.list({ branchId }).catch(() => [])
          : Promise.resolve([]),
        canProduct
          ? productsApi.list({ branchId, includeInactive: false }).catch(() => [])
          : Promise.resolve([]),
        canProduct && branchId
          ? inventoriesApi.byBranch(branchId).catch(() => [])
          : Promise.resolve([]),
        canProduct
          ? unitsApi.list().catch(() => [])
          : Promise.resolve([]),
      ]);
      setDash(d);
      setSales7(s);
      setTopProducts(Array.isArray(tp) ? tp : []);
      const orderArr = Array.isArray(ords) ? ords : ords?.content || [];
      const sortedOrders = [...orderArr].sort(
        (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
      );
      setRecentOrders(sortedOrders.slice(0, 5));

      const unitNameById = {};
      (Array.isArray(unitList) ? unitList : []).forEach((u) => {
        if (u?.id != null) unitNameById[u.id] = u.name;
      });
      const inventoryMap = {};
      (Array.isArray(invs) ? invs : []).forEach((inv) => {
        const pid = inv?.productId ?? inv?.product?.id;
        if (pid != null) inventoryMap[pid] = inv;
      });
      const prodArr = (Array.isArray(prods) ? prods : prods?.content || [])
        .map((p) => normalizeProduct(p, { inventoryMap, unitNameById }))
        .filter((p) => p.active !== false && p.trackInventory !== false);

      const outItems = [];
      const lowItems = [];
      prodArr.forEach((p) => {
        if (p.onHandQuantity <= 0) {
          outItems.push(p);
        } else if (p.lowStockThreshold > 0 && p.onHandQuantity <= p.lowStockThreshold) {
          lowItems.push(p);
        }
      });
      outItems.sort((a, b) => a.onHandQuantity - b.onHandQuantity);
      lowItems.sort(
        (a, b) =>
          a.onHandQuantity / Math.max(a.lowStockThreshold, 1) -
          b.onHandQuantity / Math.max(b.lowStockThreshold, 1)
      );
      setStockAlerts({
        outOfStock: outItems.length,
        lowStock: lowItems.length,
        items: [...outItems, ...lowItems],
      });
    } finally {
      setLoading(false);
    }
  }, [branchId, hasPerm]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !dash) {
    return (
      <div className="stack">
        <div className="kpis">
          {[1, 2, 3].map((i) => (
            <div key={i} className="kpi" style={{ height: 100 }} />
          ))}
        </div>
      </div>
    );
  }

  const days = sales7?.dailyBreakdown || [];
  const todayDate = new Date();
  const todayStr = formatDateISO(todayDate);
  const yesterdayDate = new Date(todayDate);
  yesterdayDate.setDate(todayDate.getDate() - 1);
  const yesterdayStr = formatDateISO(yesterdayDate);
  const todayRow = days.find((d) => d.date === todayStr);
  const yesterdayRow = days.find((d) => d.date === yesterdayStr);

  const rev = Number(dash.netRevenue ?? dash.todayRevenue ?? todayRow?.netRevenue ?? 0);
  const revY = Number(dash.yesterdayRevenue ?? yesterdayRow?.netRevenue ?? 0);
  const delta = revY ? Math.round(((rev - revY) / revY) * 100) : 0;
  const nOrders = Number(
    dash.orderCount ??
      dash.completedOrderCount ??
      dash.todayOrderCount ??
      dash.totalOrders ??
      todayRow?.orderCount ??
      0
  );
  const refunds = Number(
    dash.totalRefunds ?? dash.refundAmount ?? dash.refunds ?? todayRow?.totalRefunds ?? todayRow?.refundAmount ?? 0
  );
  const maxDay = Math.max(...days.map((x) => x.netRevenue || 0), 1);
  const scaleTop = Math.ceil(maxDay / 500000) * 500000 || 500000;

  const dashAlertList = Array.isArray(dash.lowStockProducts)
    ? dash.lowStockProducts
    : Array.isArray(dash.stockAlerts)
      ? dash.stockAlerts
      : Array.isArray(dash.lowStockItems)
        ? dash.lowStockItems
        : [];
  const alertItems =
    dashAlertList.length > 0
      ? dashAlertList.map((p) => ({
          ...p,
          id: p.id ?? p.productId,
          name: p.name || p.productName || '—',
          onHandQuantity: Number(p.onHandQuantity ?? p.quantityOnHand ?? p.quantity ?? 0),
          lowStockThreshold: Number(p.lowStockThreshold ?? p.minStock ?? 0),
          baseUnitName: p.baseUnitName || p.unitName || p.unit || '',
        }))
      : stockAlerts.items;
  const dashOutCount = Number(dash.outOfStockCount ?? dash.outOfStockProductCount ?? 0);
  const dashLowCount = Number(dash.lowStockCount ?? dash.lowStockProductCount ?? 0);
  const outOfStockCount = dashOutCount > 0 ? dashOutCount : stockAlerts.outOfStock;
  const lowStockCount = dashLowCount > 0 ? dashLowCount : stockAlerts.lowStock;
  const totalAlertCount = outOfStockCount + lowStockCount;

  return (
    <div className="stack">
      {dash.over24HourOpenShifts?.length > 0 && (
        <div className="banner warn" style={{ marginBottom: 0 }}>
          <AlertTriangle size={18} className="ic" />
          <div>
            <b>Cảnh báo ca mở quá 24 giờ:</b> Có {dash.over24HourOpenShifts.length} ca làm việc chưa đóng quá 24h. Vui lòng kiểm tra và đóng ca sớm.
          </div>
        </div>
      )}

      <div className="kpis">
        <div className="kpi">
          <span className="kpi-l">Doanh thu hôm nay</span>
          <span className="kpi-v">{formatMoney(rev)}</span>
          <span className="kpi-s">
            <b className={delta >= 0 ? 'up' : 'down'}>
              {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%
            </b>{' '}
            so với hôm qua ({formatMoney(revY)})
          </span>
        </div>

        <div className="kpi">
          <span className="kpi-l">Đơn hàng hôm nay</span>
          <span className="kpi-v">{nOrders}</span>
          <span className="kpi-s">
            TB {formatMoney(nOrders ? rev / nOrders : 0)}/đơn · Hoàn {formatMoney(refunds)}
          </span>
        </div>

        {!canViewCost && (
          <div className="kpi">
            <span className="kpi-l">Tiền mặt trong két</span>
            <span className="kpi-v">{currentShift ? formatMoney(currentShift.expectedCash) : '—'}</span>
            <span className="kpi-s">
              {currentShift ? `Đầu ca ${formatMoney(currentShift.openingCash)}` : 'Chưa mở ca'}
            </span>
          </div>
        )}

        <div className="kpi">
          <span className="kpi-l">Cảnh báo tồn kho</span>
          <span className="kpi-v">{totalAlertCount} SP</span>
          <span className="kpi-s">
            <span className="down">{outOfStockCount} hết hàng</span> ·{' '}
            <span>{lowStockCount} sắp hết</span>
          </span>
        </div>
      </div>

      <div className="dash">
        <section className="card">
          <div className="card-h">
            <h2>Doanh thu 7 ngày gần nhất</h2>
            <span className="muted" style={{ fontSize: 12 }}>
              Đơn vị: nghìn ₫
            </span>
          </div>
          {days.length > 0 ? (
            <>
              <div className="bars" role="img" aria-label="Biểu đồ doanh thu 7 ngày">
                <div className="gridline" style={{ bottom: '50%' }} />
                {days.map((d) => {
                  const isToday = d.date === todayStr;
                  const pct = Math.max(2, ((d.netRevenue || 0) / scaleTop) * 86);
                  return (
                    <div key={d.date} className="bar-col">
                      <span className="bar-v">{formatNumber((d.netRevenue || 0) / 1000)}</span>
                      <div
                        className={`bar ${isToday ? 'today' : ''}`}
                        style={{ height: `${pct}%` }}
                        title={`${d.date}: ${formatMoney(d.netRevenue)}`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="bar-x">
                {days.map((d) => {
                  const dt = new Date(d.date);
                  const isToday = d.date === todayStr;
                  return (
                    <span key={d.date}>
                      <b>{isToday ? 'Hôm nay' : DOW_VI[dt.getDay()]}</b>
                      {pad(dt.getDate())}/{pad(dt.getMonth() + 1)}
                    </span>
                  );
                })}
              </div>
            </>
          ) : (
            <EmptyState icon={<Check size={24} />} title="Chưa có dữ liệu 7 ngày" />
          )}
        </section>

        <section className="card">
          <div className="card-h">
            <h2>Sắp hết &amp; hết hàng</h2>
            <span className={`badge ${alertItems.length ? 'b-warn' : 'b-good'}`}>
              {alertItems.length} mặt hàng
            </span>
          </div>
          {alertItems.length > 0 ? (
            <div className="rows">
              {alertItems.map((p) => (
                <div key={p.id} className="row">
                  <div className="row-main">
                    <b>{p.name}</b>
                    <span>
                      Định mức {formatQty(p.lowStockThreshold)} {p.baseUnitName}
                    </span>
                  </div>
                  {p.onHandQuantity <= 0 ? (
                    <span className="badge b-bad">
                      {p.onHandQuantity < 0
                        ? `Âm ${formatQty(p.onHandQuantity)} ${p.baseUnitName}`
                        : 'Hết hàng'}
                    </span>
                  ) : (
                    <span className="badge b-warn">
                      Còn {formatQty(p.onHandQuantity)} {p.baseUnitName}
                    </span>
                  )}
                  {hasPerm('purchase.create') && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => navigate(`/inventory?tab=purchase&restock=${p.id}`)}
                    >
                      Nhập
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Check size={24} />}
              title="Tồn kho ổn định"
              description="Không có mặt hàng nào dưới định mức tối thiểu."
            />
          )}
        </section>
      </div>

      <div className="dash">
        <section className="card">
          <div className="card-h">
            <h2>Đơn hàng gần đây</h2>
            {hasPerm('order.view') && (
              <button type="button" className="btn btn-sm" onClick={() => navigate('/orders')}>
                Tất cả đơn
              </button>
            )}
          </div>
          {((dash.recentOrders?.length ? dash.recentOrders : recentOrders) || []).length > 0 ? (
            <div className="rows">
              {(dash.recentOrders?.length ? dash.recentOrders : recentOrders).map((o) => {
                const st = ORDER_STATUS_META[o.status] || { label: o.status, badge: 'b-muted' };
                const methodCode = o.payments?.[0]?.method || o.paymentMethod;
                const pm = methodCode ? PAYMENT_METHOD_LABEL[methodCode] || methodCode : '';
                return (
                  <div key={o.id} className="row">
                    <div className="row-main">
                      <b className="mono">{o.code}</b>
                      <span>
                        {formatTime(o.soldAt || o.createdAt)}
                        {pm ? ` · ${pm}` : ''}
                      </span>
                    </div>
                    {o.status !== 'COMPLETED' && <span className={`badge ${st.badge}`}>{st.label}</span>}
                    <div className="row-end">
                      <b>{formatMoney(o.totalPayable ?? o.finalAmount ?? o.totalAmount ?? 0)}</b>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={<Check size={24} />}
              title="Chưa có đơn hàng nào"
              description="Các đơn hàng mới nhất sẽ hiển thị tại đây."
            />
          )}
        </section>

        <section className="card">
          <div className="card-h">
            <h2>Bán chạy 7 ngày</h2>
          </div>
          <div className="rows">
            {topProducts.map((tp, idx) => (
              <div key={tp.productId} className="row">
                <span className="badge b-muted num">{idx + 1}</span>
                <div className="row-main">
                  <b>{tp.productName}</b>
                  <span className="mono">{tp.sku}</span>
                </div>
                <div className="row-end">
                  <b>{formatMoney(tp.netRevenue)}</b>
                  <div className="cell-sub">
                    SL: {formatQty(tp.baseQuantitySold)}
                    {tp.unitName ? ` ${tp.unitName}` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
