import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { reportsApi } from '../api/services';
import { useApp } from '../context/AppContext';
import { EmptyState } from '../components/UI';
import { ORDER_STATUS_META, PAYMENT_METHOD_LABEL } from '../utils/constants';
import { DOW_VI, formatDateISO, formatMoney, formatNumber, formatTime, pad } from '../utils/format';
import { AlertTriangle, Check } from 'lucide-react';

export default function DashboardPage() {
  const { branchId, canViewCost, currentShift, hasPerm } = useApp();
  const navigate = useNavigate();
  const [dash, setDash] = useState(null);
  const [sales7, setSales7] = useState(null);
  const [topProducts, setTopProducts] = useState([]);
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
      const [d, s, tp] = await Promise.all([
        reportsApi.dashboard(branchId),
        canSales
          ? reportsApi.sales({ branchId, from: formatDateISO(from7), to: formatDateISO(today) }).catch(() => null)
          : Promise.resolve(null),
        canSales
          ? reportsApi.topProducts({ branchId, from: formatDateISO(from7), to: formatDateISO(today), limit: 5 }).catch(() => [])
          : Promise.resolve([]),
      ]);
      setDash(d);
      setSales7(s);
      setTopProducts(Array.isArray(tp) ? tp : []);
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
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="kpi" style={{ height: 100 }} />
          ))}
        </div>
      </div>
    );
  }

  const rev = dash.netRevenue || 0;
  const revY = dash.yesterdayRevenue || 0;
  const delta = revY ? Math.round(((rev - revY) / revY) * 100) : 0;
  const nOrders = dash.orderCount || 0;
  const days = sales7?.dailyBreakdown || [];
  const maxDay = Math.max(...days.map((x) => x.netRevenue || 0), 1);
  const scaleTop = Math.ceil(maxDay / 500000) * 500000 || 500000;
  const todayStr = formatDateISO(new Date());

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
          <span className="kpi-l">Doanh thu thuần hôm nay</span>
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
            TB {formatMoney(nOrders ? rev / nOrders : 0)}/đơn · Hoàn {formatMoney(dash.totalRefunds || 0)}
          </span>
        </div>

        {canViewCost ? (
          <div className="kpi">
            <span className="kpi-l">Lợi nhuận gộp</span>
            <span className="kpi-v">{formatMoney(dash.grossProfit || 0)}</span>
            <span className="kpi-s">
              Biên {rev ? Math.round(((dash.grossProfit || 0) / rev) * 100) : 0}% · giá vốn bình quân
            </span>
          </div>
        ) : (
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
          <span className="kpi-v">
            {(dash.lowStockCount || 0) + (dash.outOfStockCount || 0)} SP
          </span>
          <span className="kpi-s">
            <span className="down">{dash.outOfStockCount || 0} hết hàng</span> ·{' '}
            <span>{dash.lowStockCount || 0} sắp hết</span>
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
            <h2>Sắp hết & hết hàng</h2>
            <span className={`badge ${dash.lowStockProducts?.length ? 'b-warn' : 'b-good'}`}>
              {dash.lowStockProducts?.length || 0} mặt hàng
            </span>
          </div>
          {dash.lowStockProducts?.length > 0 ? (
            <div className="rows">
              {dash.lowStockProducts.map((p) => (
                <div key={p.id} className="row">
                  <div className="row-main">
                    <b>{p.name}</b>
                    <span>
                      Định mức {p.lowStockThreshold} {p.baseUnitName}
                    </span>
                  </div>
                  {p.onHandQuantity <= 0 ? (
                    <span className="badge b-bad">Hết hàng</span>
                  ) : (
                    <span className="badge b-warn">
                      Còn {p.onHandQuantity} {p.baseUnitName}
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
          <div className="rows">
            {(dash.recentOrders || []).map((o) => {
              const st = ORDER_STATUS_META[o.status] || { label: o.status, badge: 'b-muted' };
              const pm = o.payments?.[0]?.method ? PAYMENT_METHOD_LABEL[o.payments[0].method] : '';
              return (
                <div key={o.id} className="row">
                  <div className="row-main">
                    <b className="mono">{o.code}</b>
                    <span>
                      {formatTime(o.createdAt)} · {o.customerName || 'Khách lẻ'} {pm ? `· ${pm}` : ''}
                    </span>
                  </div>
                  {o.status !== 'COMPLETED' && <span className={`badge ${st.badge}`}>{st.label}</span>}
                  <div className="row-end">
                    <b>{formatMoney(o.totalPayable)}</b>
                  </div>
                </div>
              );
            })}
          </div>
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
                    {formatNumber(tp.baseQuantitySold)} {tp.unitName}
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
