import React, { useEffect, useState, useCallback } from 'react';
import { reportsApi } from '../api/services';
import { useApp } from '../context/AppContext';
import { EmptyState, NoPermission } from '../components/UI';
import { PAYMENT_METHOD_LABEL } from '../utils/constants';
import { formatDateISO, formatMoney, formatNumber } from '../utils/format';
import { BarChart3 } from 'lucide-react';

export default function ReportsPage() {
  const { branchId, canViewCost, hasPerm } = useApp();
  const canSales = hasPerm('report_sales.view');
  const canStock = hasPerm('report_stock.view');
  const [tab, setTab] = useState(canSales ? 'sales' : 'stock');

  useEffect(() => {
    if (tab === 'sales' && !canSales && canStock) setTab('stock');
    if (tab === 'stock' && !canStock && canSales) setTab('sales');
  }, [tab, canSales, canStock]);
  const [period, setPeriod] = useState('7');
  const [sales, setSales] = useState(null);
  const [topProducts, setTopProducts] = useState([]);
  const [stockReport, setStockReport] = useState(null);

  const getRange = useCallback(() => {
    const to = new Date();
    const from = new Date();
    const back = period === '1' ? 0 : period === '7' ? 6 : 29;
    from.setDate(to.getDate() - back);
    return { from: formatDateISO(from), to: formatDateISO(to) };
  }, [period]);

  const load = useCallback(async () => {
    const { from, to } = getRange();
    if (tab === 'sales' && hasPerm('report_sales.view')) {
      const [s, tp] = await Promise.all([
        reportsApi.sales({ branchId, from, to }),
        reportsApi.topProducts({ branchId, from, to, limit: 10 }),
      ]);
      setSales(s);
      setTopProducts(Array.isArray(tp) ? tp : []);
    } else if (tab === 'stock' && hasPerm('report_stock.view')) {
      const st = await reportsApi.stock({ branchId, from, to });
      setStockReport(st);
    }
  }, [branchId, tab, getRange, hasPerm]);

  useEffect(() => {
    load();
  }, [load]);

  if (!hasPerm('report_sales.view') && !hasPerm('report_stock.view')) {
    return (
      <NoPermission message="Báo cáo doanh thu, lợi nhuận và xuất-nhập-tồn chỉ dành cho Chủ cửa hàng / Quản lý." />
    );
  }

  const pmTotals = sales?.paymentMethodTotals || {};
  const pmSum = Object.values(pmTotals).reduce((s, v) => s + (v || 0), 0) || 1;

  return (
    <div>
      <div className="tabs" role="tablist">
        {canSales && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'sales'} onClick={() => setTab('sales')}>
            Doanh thu & Lợi nhuận
          </button>
        )}
        {canStock && (
          <button type="button" className="tab" role="tab" aria-selected={tab === 'stock'} onClick={() => setTab('stock')}>
            Xuất – Nhập – Tồn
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
      </div>

      {tab === 'sales' && sales && (
        <div className="stack">
          <div className="kpis">
            <div className="kpi">
              <span className="kpi-l">Doanh thu thuần</span>
              <span className="kpi-v">{formatMoney(sales.netRevenue)}</span>
              <span className="kpi-s">Đã trừ {formatMoney(sales.totalRefunds)} hoàn trả</span>
            </div>
            {canViewCost && (
              <>
                <div className="kpi">
                  <span className="kpi-l">Giá vốn hàng bán</span>
                  <span className="kpi-v">{formatMoney(sales.totalCogs || 0)}</span>
                  <span className="kpi-s">Bình quân gia quyền</span>
                </div>
                <div className="kpi">
                  <span className="kpi-l">Lợi nhuận gộp</span>
                  <span className="kpi-v">{formatMoney(sales.grossProfit || 0)}</span>
                  <span className="kpi-s">
                    Biên{' '}
                    {sales.netRevenue
                      ? (((sales.grossProfit || 0) / sales.netRevenue) * 100).toFixed(1)
                      : '0'}
                    %
                  </span>
                </div>
              </>
            )}
            <div className="kpi">
              <span className="kpi-l">Số đơn hoàn thành</span>
              <span className="kpi-v">{sales.orderCount}</span>
              <span className="kpi-s">
                TB {formatMoney(sales.orderCount ? sales.netRevenue / sales.orderCount : 0)}/đơn
              </span>
            </div>
          </div>

          {sales.orderCount > 0 ? (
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
                          <th className="r">Doanh thu thuần</th>
                          {canViewCost && <th className="r">Giá vốn</th>}
                          {canViewCost && <th className="r">Lợi nhuận</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {(sales.dailyBreakdown || [])
                          .filter((d) => d.orderCount > 0)
                          .reverse()
                          .map((d) => (
                            <tr key={d.date}>
                              <td className="mono">{d.date}</td>
                              <td className="r">{d.orderCount}</td>
                              <td className="r">{formatNumber(d.netRevenue)}</td>
                              {canViewCost && <td className="r">{formatNumber(d.cogs || 0)}</td>}
                              {canViewCost && (
                                <td className="r">
                                  <b>{formatNumber((d.netRevenue || 0) - (d.cogs || 0))}</b>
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
                        <th className="r">Doanh thu thuần</th>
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
                            {formatNumber(tp.baseQuantitySold)} {tp.unitName}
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

      {tab === 'stock' && stockReport && (
        <div className="stack">
          {canViewCost && stockReport.totalStockValue != null && (
            <div className="kpis">
              <div className="kpi">
                <span className="kpi-l">Tổng giá trị tồn cuối kỳ</span>
                <span className="kpi-v">{formatMoney(stockReport.totalStockValue)}</span>
                <span className="kpi-s">{stockReport.items?.length || 0} mặt hàng đang kinh doanh</span>
              </div>
            </div>
          )}

          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Sản phẩm</th>
                  <th className="r">Tồn đầu</th>
                  <th className="r">Tổng nhập</th>
                  <th className="r">Tổng xuất</th>
                  <th className="r">Tồn cuối</th>
                  <th className="r">Đang giữ</th>
                  <th className="r">Khả dụng</th>
                  {canViewCost && <th className="r">Giá trị tồn</th>}
                </tr>
              </thead>
              <tbody>
                {(stockReport.items || []).map((row) => (
                  <tr key={row.productId}>
                    <td className="mono">{row.sku}</td>
                    <td>{row.productName}</td>
                    <td className="r">{formatNumber(row.openingQuantity)}</td>
                    <td className="r pos-diff">+{formatNumber(row.totalInbound)}</td>
                    <td className="r neg-diff">−{formatNumber(row.totalOutbound)}</td>
                    <td className="r">
                      <b>{formatNumber(row.closingOnHand)}</b>
                    </td>
                    <td className="r">{formatNumber(row.reservedQuantity)}</td>
                    <td className="r">{formatNumber(row.availableQuantity)}</td>
                    {canViewCost && (
                      <td className="r">
                        <b>{row.closingStockValue != null ? formatMoney(row.closingStockValue) : '—'}</b>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
