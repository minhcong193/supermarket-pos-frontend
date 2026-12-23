import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  inventoriesApi, normalizeProduct, ordersApi, productGroupsApi, productsApi, shiftsApi, unitsApi
} from '../api/services';
import {
  SEPAY_CONFIG,
  cancelSepayIntent,
  createSepayIntent,
  getSepayIntentStatus,
  subscribeSepayStream,
} from '../api/sepay';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/ToastContext';
import { ConfirmDialog, EmptyState, Modal, QrSvg } from '../components/UI';
import { PAYMENT_METHODS } from '../utils/constants';
import {
  formatDateTime, formatMoney, formatNumber, generateUUID, normalizeVi, parseMoney
} from '../utils/format';
import {
  Search, ShoppingCart, Plus, X, Trash2, Wallet,
  Check, AlertTriangle, RefreshCw, CheckCircle2
} from 'lucide-react';

let cartIdSeq = 1;
const createCart = () => ({
  id: cartIdSeq++,
  items: [], // { product, productUnitId, quantity }
  discountType: 'AMOUNT',
  discountValue: '',
});

export default function PosPage() {
  const { branchId, storeConfig, currentShift, setCurrentShift, refreshShift, hasPerm } = useApp();
  const { toast } = useToast();

  const [products, setProducts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [groupId, setGroupId] = useState('');
  const [query, setQuery] = useState('');

  // Multi-tab carts
  const [tabs, setTabs] = useState([createCart()]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [closeTabConfirm, setCloseTabConfirm] = useState(null);

  // Server preview
  const [preview, setPreview] = useState(null);
  const [previewErr, setPreviewErr] = useState('');

  // Open shift gate state
  const [openingCash, setOpeningCash] = useState('500000');
  const [shiftErr, setShiftErr] = useState('');
  const [openingShift, setOpeningShift] = useState(false);

  // Payment modal state
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('CASH');
  const [payGiven, setPayGiven] = useState('');
  const [payIdemKey, setPayIdemKey] = useState('');
  const [payErr, setPayErr] = useState('');
  const [paying, setPaying] = useState(false);

  // SePay Option B state (BE tạo QR + Webhook tự chốt đơn + đẩy SSE sang FE)
  const [sepayIntent, setSepayIntent] = useState(null);
  const [sepayState, setSepayState] = useState('idle'); // 'idle' | 'creating' | 'listening' | 'paid' | 'failed' | 'expired' | 'error'
  const [sepayMatch, setSepayMatch] = useState(null);
  const [sepayErr, setSepayErr] = useState('');
  const [sepayChecking, setSepayChecking] = useState(false);
  const [sepaySseOnline, setSepaySseOnline] = useState(false);
  const [sepayNow, setSepayNow] = useState(() => Date.now());
  const sepayCompletedRef = useRef(false);
  const handleSepayPaidRef = useRef(null);

  // Receipt modal state
  const [receiptOrder, setReceiptOrder] = useState(null);

  const scanRef = useRef(null);
  const cart = tabs[activeIdx] || tabs[0];

  const loadCatalog = useCallback(async () => {
    const [prods, grps, invs, unitList] = await Promise.all([
      hasPerm('product.view') ? productsApi.list({ branchId }).catch(() => []) : Promise.resolve([]),
      hasPerm('product.view') ? productGroupsApi.list().catch(() => []) : Promise.resolve([]),
      hasPerm('product.view') && branchId ? inventoriesApi.byBranch(branchId).catch(() => []) : Promise.resolve([]),
      hasPerm('product.view') ? unitsApi.list().catch(() => []) : Promise.resolve([]),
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
    setProducts(rawProds.map((p) => normalizeProduct(p, { inventoryMap, unitNameById })));
    setGroups(Array.isArray(grps) ? grps : []);
  }, [branchId, hasPerm]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const updateCart = useCallback(
    (updater) => {
      setTabs((prev) =>
        prev.map((c, i) => (i === activeIdx ? (typeof updater === 'function' ? updater(c) : updater) : c))
      );
    },
    [activeIdx]
  );

  // Live 8-step order preview via API
  useEffect(() => {
    if (!cart || cart.items.length === 0) {
      setPreview(null);
      setPreviewErr('');
      return;
    }
    let cancelled = false;
    const discVal = parseMoney(cart.discountValue);
    const payload = {
      branchId,
      customerId: null,
      items: cart.items.map((it) => ({
        productId: it.product.id,
        productUnitId: it.productUnitId,
        quantity: it.quantity,
        discountType: null,
        discountValue: 0,
        taxRate: 0,
      })),
      orderDiscountType: !Number.isNaN(discVal) && discVal > 0 ? cart.discountType : null,
      orderDiscountValue: !Number.isNaN(discVal) && discVal > 0 ? discVal : 0,
    };

    ordersApi
      .preview(payload)
      .then((res) => {
        if (!cancelled) {
          setPreview(res);
          setPreviewErr('');
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setPreviewErr(e.message || 'Lỗi tính tiền đơn hàng.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cart, branchId]);

  // Keyboard shortcuts: / to focus scan, F9 to pay
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (e.key === '/' && !typing && !payOpen && !receiptOrder) {
        e.preventDefault();
        scanRef.current?.focus();
      } else if (e.key === 'F9' && !payOpen && !receiptOrder && cart.items.length > 0 && !previewErr) {
        e.preventDefault();
        openPayment();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const addProductToCart = (product, forcedUnitId = null) => {
    const allowNeg = !!storeConfig?.allowNegativeStock;
    const unitId = forcedUnitId || product.units?.find((u) => u.isDefaultSale)?.id || product.units?.[0]?.id;
    const unit = product.units?.find((u) => u.id === unitId) || product.units?.[0];
    const rate = unit?.conversionRate || 1;

    if (!allowNeg && product.availableQuantity < rate) {
      toast(`${product.name} không đủ tồn khả dụng (còn ${product.availableQuantity} ${product.baseUnitName}).`, 'bad');
      return;
    }

    updateCart((c) => {
      const idx = c.items.findIndex((x) => x.product.id === product.id && x.productUnitId === unitId);
      const totalUsedBase = c.items
        .filter((x) => x.product.id === product.id)
        .reduce((s, x) => {
          const u = x.product.units.find((uu) => uu.id === x.productUnitId);
          return s + x.quantity * (u?.conversionRate || 1);
        }, 0);

      if (!allowNeg && totalUsedBase + rate > product.availableQuantity) {
        toast(`Chỉ còn ${product.availableQuantity} ${product.baseUnitName} khả dụng trong kho.`, 'warn');
        return c;
      }

      if (idx >= 0) {
        const nextItems = [...c.items];
        nextItems[idx] = { ...nextItems[idx], quantity: nextItems[idx].quantity + 1 };
        return { ...c, items: nextItems };
      }
      return { ...c, items: [...c.items, { product, productUnitId: unitId, quantity: 1 }] };
    });
  };

  const handleScanEnter = async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;
    try {
      const hit = await productsApi.byBarcode(raw, { branchId });
      if (hit?.product) {
        addProductToCart(hit.product, hit.matchedUnit?.id);
        setQuery('');
        return;
      }
    } catch {
      // fallback to filtered list single match
    }
    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      setQuery('');
    } else if (filteredProducts.length === 0) {
      toast(`Không tìm thấy sản phẩm với mã "${raw}".`, 'bad');
    } else {
      toast(`Có ${filteredProducts.length} sản phẩm khớp. Chạm vào sản phẩm để thêm.`, 'warn');
    }
  };

  const filteredProducts = useMemo(() => {
    const kw = normalizeVi(query);
    return products.filter(
      (p) =>
        (!groupId || p.groupId === Number(groupId)) &&
        (!kw ||
          normalizeVi(p.name).includes(kw) ||
          normalizeVi(p.sku).includes(kw) ||
          (p.units || []).some((u) => (u.barcode || '').includes(query.trim())))
    );
  }, [products, groupId, query]);

  const handleOpenShift = async (e) => {
    e.preventDefault();
    const val = parseMoney(openingCash);
    if (Number.isNaN(val)) {
      setShiftErr('Nhập số tiền đầu ca hợp lệ (nhập 0 nếu két trống).');
      return;
    }
    setOpeningShift(true);
    setShiftErr('');
    try {
      const sh = await shiftsApi.open({ branchId, openingCash: val });
      setCurrentShift(sh);
      toast(`Đã mở ca với ${formatMoney(val)} tiền đầu ca.`);
    } catch (err) {
      setShiftErr(err.message || 'Không thể mở ca.');
    } finally {
      setOpeningShift(false);
    }
  };

  const buildOrderDraft = useCallback(
    (idemKey) => {
      const discVal = parseMoney(cart.discountValue);
      return {
        branchId,
        customerId: null,
        items: cart.items.map((it) => ({
          productId: it.product.id,
          productUnitId: it.productUnitId,
          quantity: it.quantity,
          overrideUnitPrice: null,
          discountType: null,
          discountValue: 0,
          taxRate: 0,
        })),
        orderDiscountType: !Number.isNaN(discVal) && discVal > 0 ? cart.discountType : null,
        orderDiscountValue: !Number.isNaN(discVal) && discVal > 0 ? discVal : 0,
        clientExpectedTotal: preview?.totalPayable ?? 0,
        idempotencyKey: idemKey,
        note: null,
      };
    },
    [branchId, cart, preview?.totalPayable]
  );

  const finalizeOrderSuccess = useCallback(
    async (order, { fromSepay = false, referenceCode = null } = {}) => {
      setPayOpen(false);
      setSepayIntent(null);
      setSepayState('idle');
      setSepaySseOnline(false);
      setReceiptOrder(order);
      if (fromSepay) {
        toast(
          `SePay đã nhận thanh toán${referenceCode ? ` (${referenceCode})` : ''} · Chốt đơn ${order.code}`
        );
      } else {
        toast(`Đã chốt đơn ${order.code} · ${formatMoney(order.totalPayable)}`);
      }

      // Reset or close current cart tab
      setTabs((prev) => {
        if (prev.length > 1) {
          const next = prev.filter((_, i) => i !== activeIdx);
          setActiveIdx(Math.max(0, activeIdx - 1));
          return next;
        }
        return [createCart()];
      });
      await Promise.all([loadCatalog(), refreshShift()]);
    },
    [activeIdx, loadCatalog, refreshShift, toast]
  );

  const handleSepayPaid = useCallback(
    async (payload) => {
      if (sepayCompletedRef.current) return;
      sepayCompletedRef.current = true;
      setSepayState('paid');
      setSepayMatch(payload);
      setSepayErr('');

      try {
        let order = payload?.order || null;
        if (!order && payload?.orderId) {
          order = await ordersApi.get(payload.orderId);
        }
        if (order) {
          await finalizeOrderSuccess(order, {
            fromSepay: true,
            referenceCode: payload?.referenceCode || payload?.reference || null,
          });
        } else {
          // Trường hợp BE chỉ báo PAID nhưng chưa trả object order
          toast('Đã nhận thanh toán qua SePay. Đang làm mới dữ liệu…');
          setPayOpen(false);
          await Promise.all([loadCatalog(), refreshShift()]);
        }
      } catch (err) {
        sepayCompletedRef.current = false;
        setSepayErr(err.message || 'Đã nhận tiền nhưng không tải được chi tiết đơn hàng.');
      }
    },
    [finalizeOrderSuccess, loadCatalog, refreshShift, toast]
  );

  handleSepayPaidRef.current = handleSepayPaid;

  const initSepayIntent = useCallback(
    async (forceNewKey = false) => {
      if (!preview || cart.items.length === 0) return;
      const nextIdemKey = forceNewKey || !payIdemKey ? generateUUID() : payIdemKey;
      if (nextIdemKey !== payIdemKey) setPayIdemKey(nextIdemKey);

      setSepayState('creating');
      setSepayErr('');
      setSepayMatch(null);
      setSepaySseOnline(false);
      sepayCompletedRef.current = false;

      try {
        const intent = await createSepayIntent(buildOrderDraft(nextIdemKey));
        setSepayIntent(intent);
        setSepayNow(Date.now());
        const status = String(intent?.status || 'PENDING').toUpperCase();
        if (status === 'PAID' || status === 'COMPLETED') {
          await handleSepayPaidRef.current?.(intent);
        } else if (status === 'FAILED') {
          setSepayState('failed');
          setSepayMatch(intent);
          setSepayErr(intent?.errorMessage || 'Không thể tự động chốt đơn sau khi nhận tiền.');
        } else if (status === 'EXPIRED' || status === 'CANCELLED') {
          setSepayState('expired');
        } else {
          setSepayState('listening');
        }
      } catch (err) {
        setSepayState('error');
        setSepayErr(err.message || 'Không thể khởi tạo mã QR SePay từ máy chủ.');
      }
    },
    [buildOrderDraft, cart.items.length, payIdemKey, preview]
  );

  const cancelPendingSepay = useCallback(
    (intentToCancel) => {
      if (intentToCancel?.paymentCode && !sepayCompletedRef.current) {
        cancelSepayIntent(intentToCancel.paymentCode).catch(() => {});
      }
    },
    []
  );

  const openPayment = () => {
    if (!preview || cart.items.length === 0 || previewErr) return;
    setPayMethod('CASH');
    setPayGiven(String(preview.totalPayable));
    setPayIdemKey(generateUUID());
    setPayErr('');
    setSepayIntent(null);
    setSepayState('idle');
    setSepayMatch(null);
    setSepayErr('');
    setSepaySseOnline(false);
    sepayCompletedRef.current = false;
    setPayOpen(true);
  };

  const closePaymentModal = () => {
    if (paying) return;
    cancelPendingSepay(sepayIntent);
    setSepayIntent(null);
    setSepayState('idle');
    setSepaySseOnline(false);
    setPayOpen(false);
  };

  const handleSelectPayMethod = (nextMethod) => {
    if (nextMethod === payMethod) return;
    setPayErr('');
    if (payMethod === 'BANK_TRANSFER' && nextMethod === 'CASH') {
      cancelPendingSepay(sepayIntent);
      setSepayIntent(null);
      setSepayState('idle');
      setSepaySseOnline(false);
      setPayIdemKey(generateUUID());
    }
    setPayMethod(nextMethod);
    if (nextMethod === 'BANK_TRANSFER') {
      initSepayIntent(false);
    }
  };

  const handleCheckout = async () => {
    if (!preview) return;
    const total = preview.totalPayable;
    const given = payMethod === 'CASH' ? parseMoney(payGiven) : total;
    if (payMethod === 'CASH' && (Number.isNaN(given) || given < total)) {
      setPayErr(`Tiền khách đưa chưa đủ (cần tối thiểu ${formatMoney(total)}).`);
      return;
    }

    const paymentRef =
      payMethod === 'BANK_TRANSFER'
        ? sepayMatch?.referenceCode || sepayIntent?.paymentCode || null
        : null;

    setPaying(true);
    setPayErr('');
    try {
      const order = await ordersApi.create({
        ...buildOrderDraft(payIdemKey),
        payments: [{ method: payMethod, amount: given, reference: paymentRef }],
      });
      sepayCompletedRef.current = true;
      await finalizeOrderSuccess(order);
    } catch (e) {
      if (e.code === 'PRICE_MISMATCH') {
        setPayErr(`${e.message} (Tổng mới: ${formatMoney(e.result?.server_total || 0)})`);
      } else {
        setPayErr(e.message || 'Thanh toán thất bại.');
      }
    } finally {
      setPaying(false);
    }
  };

  const checkSepayStatusOnce = useCallback(async () => {
    const code = sepayIntent?.paymentCode;
    if (!code || sepayCompletedRef.current) return;
    setSepayChecking(true);
    try {
      const res = await getSepayIntentStatus(code);
      const status = String(res?.status || '').toUpperCase();
      if (status === 'PAID' || status === 'COMPLETED') {
        await handleSepayPaidRef.current?.(res);
      } else if (status === 'FAILED') {
        setSepayState('failed');
        setSepayMatch(res);
        setSepayErr(res?.errorMessage || 'BE đã nhận tiền nhưng chốt đơn thất bại.');
      } else if (status === 'EXPIRED' || status === 'CANCELLED') {
        setSepayState('expired');
      }
    } catch (err) {
      setSepayErr(err.message || 'Không thể kiểm tra trạng thái thanh toán.');
    } finally {
      setSepayChecking(false);
    }
  }, [sepayIntent?.paymentCode]);

  // Lắng nghe real-time qua SSE từ BE + polling dự phòng khi đang chờ SePay Webhook
  useEffect(() => {
    const code = sepayIntent?.paymentCode;
    if (
      !payOpen ||
      payMethod !== 'BANK_TRANSFER' ||
      !code ||
      sepayState !== 'listening' ||
      paying
    ) {
      return undefined;
    }

    const closeSse = subscribeSepayStream(code, {
      onConnected: () => setSepaySseOnline(true),
      onPaid: (payload) => handleSepayPaidRef.current?.(payload),
      onFailed: (payload) => {
        setSepayState('failed');
        setSepayMatch(payload);
        setSepayErr(payload?.errorMessage || 'BE đã nhận tiền nhưng chốt đơn thất bại.');
      },
      onExpired: () => setSepayState('expired'),
      onError: () => setSepaySseOnline(false),
    });

    const pollTimer = setInterval(() => {
      if (!sepayCompletedRef.current) {
        checkSepayStatusOnce();
      }
    }, SEPAY_CONFIG.pollIntervalMs);

    return () => {
      closeSse();
      clearInterval(pollTimer);
      setSepaySseOnline(false);
    };
  }, [payOpen, payMethod, sepayIntent?.paymentCode, sepayState, paying, checkSepayStatusOnce]);

  // Đếm ngược thời hạn mã QR
  useEffect(() => {
    if (!payOpen || payMethod !== 'BANK_TRANSFER' || sepayState !== 'listening' || !sepayIntent?.expiresAt) {
      return undefined;
    }
    const tick = setInterval(() => {
      const now = Date.now();
      setSepayNow(now);
      const exp = new Date(sepayIntent.expiresAt).getTime();
      if (!Number.isNaN(exp) && now >= exp) {
        setSepayState('expired');
      }
    }, 1000);
    return () => clearInterval(tick);
  }, [payOpen, payMethod, sepayState, sepayIntent?.expiresAt]);

  // Shift gate
  if (storeConfig?.requireShiftOpen !== false && !currentShift) {
    return (
      <div className="gate card">
        <div className="card-h">
          <h2>Mở ca để bắt đầu bán hàng</h2>
        </div>
        <p className="muted" style={{ marginBottom: 16 }}>
          Nhập số tiền mặt đang có trong két đầu ca. Hệ thống sẽ dùng số này để đối chiếu khi đóng ca.
        </p>
        <form className="stack" onSubmit={handleOpenShift}>
          <div className="field">
            <label htmlFor="osStart">
              Tiền mặt đầu ca (₫) <span className="req">*</span>
            </label>
            <input
              id="osStart"
              className="input num"
              inputMode="numeric"
              value={openingCash}
              onChange={(e) => {
                setOpeningCash(e.target.value);
                setShiftErr('');
              }}
            />
            {shiftErr && (
              <div className="err">
                <AlertTriangle size={14} /> {shiftErr}
              </div>
            )}
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={openingShift || !hasPerm('shift.create')}
          >
            {openingShift ? 'Đang mở ca…' : 'Mở ca làm việc'}
          </button>
        </form>
      </div>
    );
  }

  const totalPayable = preview?.totalPayable ?? 0;
  const payGivenNum = parseMoney(payGiven);
  const changeAmount = payMethod === 'CASH' && !Number.isNaN(payGivenNum) ? payGivenNum - totalPayable : 0;
  const quickCashSteps = [
    ...new Set([
      totalPayable,
      ...[10000, 50000, 100000, 200000, 500000].map((s) => Math.ceil(totalPayable / s) * s),
    ]),
  ]
    .filter((v) => v >= totalPayable && v > 0)
    .slice(0, 5);

  return (
    <div className="pos">
      {/* Left: Catalog */}
      <section className="pos-cat" aria-label="Danh mục hàng hóa">
        <div className="scan">
          <Search size={18} className="ic" />
          <input
            ref={scanRef}
            className="input"
            placeholder="Nhập tên sản phẩm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleScanEnter}
          />
          <kbd>/</kbd>
        </div>

        <div className="chips" role="group" aria-label="Nhóm hàng">
          <button
            type="button"
            className="chip"
            aria-pressed={groupId === ''}
            onClick={() => setGroupId('')}
          >
            Tất cả
          </button>
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              className="chip"
              aria-pressed={groupId === String(g.id)}
              onClick={() => setGroupId(String(g.id))}
            >
              {g.name}
            </button>
          ))}
        </div>

        {filteredProducts.length > 0 ? (
          <div className="pgrid">
            {filteredProducts.map((p) => {
              const outOfStock = !storeConfig?.allowNegativeStock && p.availableQuantity <= 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="pcard"
                  disabled={outOfStock}
                  onClick={() => addProductToCart(p)}
                >
                  <span className="pcard-name">{p.name}</span>
                  <span className="mono muted">
                    {p.sku} · {p.baseUnitName}
                  </span>
                  <span className="pcard-foot">
                    <span className="pcard-price">{formatMoney(p.salePrice)}</span>
                    {p.availableQuantity <= 0 ? (
                      <span className="badge b-bad">Hết</span>
                    ) : p.availableQuantity <= p.lowStockThreshold ? (
                      <span className="badge b-warn">Còn {p.availableQuantity}</span>
                    ) : (
                      <span className="muted" style={{ fontSize: 12 }}>
                        Tồn {p.availableQuantity}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Search size={24} />}
            title="Không có sản phẩm phù hợp"
            description="Thử tìm bằng tên không dấu, mã SKU hoặc quét mã vạch."
            action={
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setQuery('');
                  setGroupId('');
                }}
              >
                Xóa tìm kiếm
              </button>
            }
          />
        )}
      </section>

      {/* Right: Multi-tab Cart */}
      <aside className="pos-cart" aria-label="Đơn đang bán">
        <div className="ctabs" role="tablist">
          {tabs.map((t, idx) => {
            const qtySum = t.items.reduce((s, x) => s + x.quantity, 0);
            return (
              <div
                key={t.id}
                role="tab"
                tabIndex={0}
                aria-selected={idx === activeIdx}
                className="ctab"
                onClick={() => setActiveIdx(idx)}
              >
                Đơn {idx + 1}
                {qtySum > 0 && <span className="badge b-muted">{qtySum}</span>}
                {tabs.length > 1 && (
                  <span
                    className="x"
                    role="button"
                    aria-label={`Đóng đơn ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (t.items.length > 0) setCloseTabConfirm(idx);
                      else {
                        setTabs((prev) => prev.filter((_, i) => i !== idx));
                        setActiveIdx((cur) => Math.max(0, cur >= idx ? cur - 1 : cur));
                      }
                    }}
                  >
                    <X size={12} />
                  </span>
                )}
              </div>
            );
          })}
          {tabs.length < 5 && (
            <button
              type="button"
              className="ctab-add"
              onClick={() => {
                setTabs((prev) => [...prev, createCart()]);
                setActiveIdx(tabs.length);
              }}
            >
              <Plus size={14} /> Đơn mới
            </button>
          )}
        </div>

        {/* Line items */}
        <div className="lines">
          {cart.items.length > 0 ? (
            cart.items.map((it, idx) => {
              const unit = it.product.units.find((u) => u.id === it.productUnitId) || it.product.units[0];
              const lineTotal = (unit?.salePrice || 0) * it.quantity;
              return (
                <div key={`${it.product.id}-${it.productUnitId}`} className="line">
                  <div>
                    <div className="line-name">{it.product.name}</div>
                    <div className="line-sub">
                      {it.product.units.length > 1 ? (
                        <select
                          className="input input-sm"
                          style={{ height: 24, fontSize: 12, padding: '0 6px' }}
                          value={it.productUnitId}
                          onChange={(e) => {
                            const newUid = Number(e.target.value);
                            updateCart((c) => {
                              const next = [...c.items];
                              next[idx] = { ...next[idx], productUnitId: newUid };
                              return { ...c, items: next };
                            });
                          }}
                        >
                          {it.product.units.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.unitName} ({formatNumber(u.salePrice)})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="num">
                          {formatMoney(unit?.salePrice || 0)}/{unit?.unitName}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="stepper">
                    <button
                      type="button"
                      onClick={() =>
                        updateCart((c) => {
                          const next = [...c.items];
                          if (next[idx].quantity <= 1) next.splice(idx, 1);
                          else next[idx] = { ...next[idx], quantity: next[idx].quantity - 1 };
                          return { ...c, items: next };
                        })
                      }
                    >
                      −
                    </button>
                    <input
                      inputMode="numeric"
                      value={it.quantity}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (!Number.isNaN(v) && v >= 1) {
                          updateCart((c) => {
                            const next = [...c.items];
                            next[idx] = { ...next[idx], quantity: v };
                            return { ...c, items: next };
                          });
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateCart((c) => {
                          const next = [...c.items];
                          next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
                          return { ...c, items: next };
                        })
                      }
                    >
                      +
                    </button>
                  </div>

                  <div className="line-total">{formatMoney(lineTotal)}</div>

                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() =>
                      updateCart((c) => ({ ...c, items: c.items.filter((_, i) => i !== idx) }))
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })
          ) : (
            <EmptyState
              icon={<ShoppingCart size={24} />}
              title="Đơn đang trống"
              description="Quét mã vạch hoặc chạm vào sản phẩm bên trái để thêm vào đơn."
            />
          )}
        </div>

        {/* Totals */}
        <div className="totals">
          <div className="trow">
            <span className="muted">
              Tạm tính ({cart.items.reduce((s, x) => s + x.quantity, 0)} món)
            </span>
            <b>{formatMoney(preview?.subtotal || 0)}</b>
          </div>

          <div className="trow">
            <span className="muted">Giảm giá đơn</span>
            <div className="disc">
              <input
                className="input input-sm num"
                inputMode="numeric"
                placeholder="0"
                disabled={cart.items.length === 0}
                value={cart.discountValue}
                onChange={(e) => updateCart((c) => ({ ...c, discountValue: e.target.value }))}
              />
              <div className="seg">
                <button
                  type="button"
                  aria-pressed={cart.discountType === 'AMOUNT'}
                  onClick={() => updateCart((c) => ({ ...c, discountType: 'AMOUNT' }))}
                >
                  ₫
                </button>
                <button
                  type="button"
                  aria-pressed={cart.discountType === 'PERCENT'}
                  onClick={() => updateCart((c) => ({ ...c, discountType: 'PERCENT' }))}
                >
                  %
                </button>
              </div>
            </div>
          </div>

          {previewErr && (
            <div className="err">
              <AlertTriangle size={14} /> {previewErr}
            </div>
          )}

          {preview?.orderDiscountAmount > 0 && !previewErr && (
            <div className="trow">
              <span className="muted">Đã giảm</span>
              <span className="up num">− {formatMoney(preview.orderDiscountAmount)}</span>
            </div>
          )}

          {preview?.roundingLabel && (
            <div className="trow">
              <span className="muted">Làm tròn</span>
              <span className="muted num">{preview.roundingLabel}</span>
            </div>
          )}

          <div className="trow big">
            <span>Khách cần trả</span>
            <span>{formatMoney(totalPayable)}</span>
          </div>

          {hasPerm('order.create') && (
            <button
              type="button"
              className="btn btn-primary btn-lg btn-block"
              disabled={cart.items.length === 0 || !!previewErr}
              onClick={openPayment}
            >
              <Wallet size={18} /> Thanh toán <span className="mono" style={{ opacity: 0.75 }}>F9</span>
            </button>
          )}
        </div>
      </aside>

      {/* Close tab confirmation */}
      <ConfirmDialog
        open={closeTabConfirm !== null}
        title={`Hủy Đơn ${(closeTabConfirm ?? 0) + 1}?`}
        message="Đơn đang có sản phẩm chưa thanh toán. Đóng đơn sẽ xóa giỏ hàng hiện tại, tồn kho không thay đổi."
        okLabel="Hủy đơn này"
        danger
        onCancel={() => setCloseTabConfirm(null)}
        onConfirm={() => {
          const idx = closeTabConfirm;
          setTabs((prev) => prev.filter((_, i) => i !== idx));
          setActiveIdx((cur) => Math.max(0, cur >= idx ? cur - 1 : cur));
          setCloseTabConfirm(null);
        }}
      />

      {/* Payment modal */}
      <Modal
        open={payOpen}
        title="Thanh toán hóa đơn"
        size="md"
        onClose={closePaymentModal}
        footer={
          <>
            <button type="button" className="btn" disabled={paying} onClick={closePaymentModal}>
              Quay lại đơn
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                paying ||
                (payMethod === 'CASH' && changeAmount < 0) ||
                (payMethod === 'BANK_TRANSFER' && sepayState === 'creating')
              }
              onClick={handleCheckout}
            >
              <Check size={16} />{' '}
              {paying
                ? 'Đang chốt đơn…'
                : payMethod === 'BANK_TRANSFER'
                  ? 'Xác nhận thủ công'
                  : 'Hoàn tất đơn'}
            </button>
          </>
        }
      >
        <div className="due">
          <span className="muted">Khách cần trả</span>
          <b>{formatMoney(totalPayable)}</b>
        </div>

        <div className="seg" style={{ width: '100%' }}>
          {PAYMENT_METHODS.map((m) => (
            <button
              key={m.value}
              type="button"
              style={{ height: 36, flex: 1 }}
              aria-pressed={payMethod === m.value}
              onClick={() => handleSelectPayMethod(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>

        {payMethod === 'CASH' ? (
          <>
            <div className="field">
              <label htmlFor="payGiven">
                Tiền khách đưa (₫) <span className="req">*</span>
              </label>
              <input
                id="payGiven"
                className="input num"
                style={{ height: 46, fontSize: 18 }}
                inputMode="numeric"
                value={payGiven}
                onChange={(e) => {
                  setPayGiven(e.target.value);
                  setPayErr('');
                }}
              />
              <div className="quick">
                {quickCashSteps.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className="chip"
                    onClick={() => setPayGiven(String(v))}
                  >
                    {formatNumber(v)}
                  </button>
                ))}
              </div>
            </div>
            {changeAmount >= 0 ? (
              <div className="calc-line ok">
                <span>Tiền thừa trả khách</span>
                <span>{formatMoney(changeAmount)}</span>
              </div>
            ) : (
              <div className="calc-line short">
                <span>Còn thiếu</span>
                <span>{formatMoney(-changeAmount)}</span>
              </div>
            )}
          </>
        ) : payMethod === 'BANK_TRANSFER' ? (
          <div className="stack" style={{ gap: 12 }}>
            {sepayState === 'creating' ? (
              <div className="card" style={{ padding: 24, textAlign: 'center' }}>
                <span className="muted">Đang khởi tạo mã VietQR từ máy chủ…</span>
              </div>
            ) : sepayIntent ? (
              <>
                <div className="qr-wrap">
                  {sepayIntent.qrUrl ? (
                    <img
                      src={sepayIntent.qrUrl}
                      alt={`VietQR SePay ${sepayIntent.paymentCode}`}
                      className="qr"
                      style={{
                        width: 180,
                        height: 180,
                        objectFit: 'contain',
                        background: '#fff',
                        borderRadius: 10,
                      }}
                    />
                  ) : (
                    <QrSvg text={`POS-${totalPayable}-${sepayIntent.paymentCode}`} />
                  )}
                  <dl className="kv">
                    <dt>Cửa hàng</dt>
                    <dd>{storeConfig?.name || 'HX POS'}</dd>
                    {sepayIntent.bankCode && (
                      <>
                        <dt>Ngân hàng</dt>
                        <dd>{sepayIntent.bankCode}</dd>
                      </>
                    )}
                    {sepayIntent.accountNumber && (
                      <>
                        <dt>Số tài khoản</dt>
                        <dd className="mono">{sepayIntent.accountNumber}</dd>
                      </>
                    )}
                    {sepayIntent.accountName && (
                      <>
                        <dt>Chủ TK</dt>
                        <dd>{sepayIntent.accountName}</dd>
                      </>
                    )}
                    <dt>Số tiền</dt>
                    <dd>
                      <b>{formatMoney(sepayIntent.amount ?? totalPayable)}</b>
                    </dd>
                    <dt>Nội dung CK</dt>
                    <dd className="mono">
                      <b>{sepayIntent.paymentCode}</b>
                    </dd>
                    {sepayIntent.expiresAt && sepayState === 'listening' && (
                      <>
                        <dt>Hiệu lực còn</dt>
                        <dd className="mono">
                          {(() => {
                            const rem = Math.max(
                              0,
                              Math.floor((new Date(sepayIntent.expiresAt).getTime() - sepayNow) / 1000)
                            );
                            const mm = String(Math.floor(rem / 60)).padStart(2, '0');
                            const ss = String(rem % 60).padStart(2, '0');
                            return `${mm}:${ss}`;
                          })()}
                        </dd>
                      </>
                    )}
                  </dl>
                </div>

                {sepayState === 'paid' && sepayMatch ? (
                  <div className="calc-line ok" style={{ alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircle2 size={16} /> BE đã nhận thanh toán SePay &amp; chốt đơn
                    </span>
                    <span className="mono" style={{ fontSize: 12 }}>
                      {sepayMatch.referenceCode || sepayMatch.reference || ''}
                    </span>
                  </div>
                ) : sepayState === 'failed' ? (
                  <div className="banner bad" style={{ marginBottom: 0 }}>
                    <AlertTriangle size={16} />
                    <div>
                      <b>Đã nhận tiền qua SePay nhưng tự động chốt đơn thất bại</b>
                      {sepayMatch?.referenceCode ? ` (Mã GD: ${sepayMatch.referenceCode})` : ''}.{' '}
                      {sepayErr || 'Vui lòng kiểm tra tồn kho / giá bán và xử lý thủ công.'}
                    </div>
                  </div>
                ) : sepayState === 'expired' ? (
                  <div
                    className="banner warn"
                    style={{ marginBottom: 0, alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <span>Mã VietQR đã hết hiệu lực. Tạo mã mới để tiếp tục nhận chuyển khoản.</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => initSepayIntent(true)}
                    >
                      <RefreshCw size={14} /> Tạo mã QR mới
                    </button>
                  </div>
                ) : (
                  <div
                    className="banner"
                    style={{ marginBottom: 0, alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <RefreshCw size={15} />
                      <span>
                        {sepaySseOnline
                          ? 'Đang lắng nghe real-time từ SePay Webhook (tự động chốt đơn khi tiền về)…'
                          : 'Đang chờ xác nhận thanh toán từ máy chủ…'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={sepayChecking || paying}
                      onClick={checkSepayStatusOnce}
                    >
                      {sepayChecking ? 'Đang kiểm tra…' : 'Kiểm tra ngay'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div
                className="banner warn"
                style={{ marginBottom: 0, alignItems: 'center', justifyContent: 'space-between' }}
              >
                <div>
                  <b>Không tạo được mã QR SePay:</b> {sepayErr || 'Máy chủ chưa hỗ trợ API SePay.'}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => initSepayIntent(true)}
                >
                  <RefreshCw size={14} /> Thử lại
                </button>
              </div>
            )}
          </div>
        ) : null}

        {payErr && (
          <div className="err">
            <AlertTriangle size={14} /> {payErr}
          </div>
        )}
      </Modal>

      {/* Receipt modal */}
      <Modal
        open={!!receiptOrder}
        title={`Đã thanh toán · ${receiptOrder?.code || ''}`}
        size="sm"
        onClose={() => setReceiptOrder(null)}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setReceiptOrder(null)}>
            Đơn tiếp theo
          </button>
        }
      >
        {receiptOrder && (
          <div className="receipt">
            <div className="rc">
              <b>{(storeConfig?.name || 'HX POS').toUpperCase()}</b>
              <br />
              {storeConfig?.addressDetail}
              <br />
              ĐT: {storeConfig?.phone}
            </div>
            <hr />
            <div className="rc">
              <b>HÓA ĐƠN BÁN HÀNG</b>
              <br />
              {receiptOrder.code} · {formatDateTime(receiptOrder.soldAt || receiptOrder.createdAt)}
            </div>
            <div>
              Thu ngân: {receiptOrder.cashierName || receiptOrder.createdBy || '—'}
            </div>
            <hr />
            {(receiptOrder.items || []).map((i) => (
              <div key={i.id}>
                <div>{i.productName}</div>
                <div className="rl">
                  <span>{i.invoiceLineLabel}</span>
                  <span>{formatNumber(i.lineRefundableTotal)}</span>
                </div>
              </div>
            ))}
            <hr />
            <div className="rl">
              <span>Tạm tính</span>
              <span>{formatNumber(receiptOrder.subtotal)}</span>
            </div>
            {receiptOrder.orderDiscountAmount > 0 && (
              <div className="rl">
                <span>Giảm giá</span>
                <span>-{formatNumber(receiptOrder.orderDiscountAmount)}</span>
              </div>
            )}
            {receiptOrder.roundingLabel && (
              <div className="rl">
                <span>Làm tròn</span>
                <span>{receiptOrder.roundingLabel}</span>
              </div>
            )}
            <div className="rl">
              <b>TỔNG CỘNG</b>
              <b>{formatNumber(receiptOrder.totalPayable)}</b>
            </div>
            <div className="rl">
              <span>Khách đưa</span>
              <span>{formatNumber(receiptOrder.totalPaid)}</span>
            </div>
            {receiptOrder.changeAmount > 0 && (
              <div className="rl">
                <span>Tiền thừa</span>
                <span>{formatNumber(receiptOrder.changeAmount)}</span>
              </div>
            )}
            <hr />
            <div className="rc">Cảm ơn quý khách! Hẹn gặp lại.</div>
          </div>
        )}
      </Modal>
    </div>
  );
}
