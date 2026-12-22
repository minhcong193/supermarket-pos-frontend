import React, { useEffect } from 'react';
import { X, Lock } from 'lucide-react';

export function Modal({ open, title, size = '', onClose, footer, children, zConfirm = false }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className={`layer ${zConfirm ? 'confirm' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className={`modal ${size}`} role={zConfirm ? 'alertdialog' : 'dialog'} aria-modal="true">
        <div className="m-h">
          <h2>{title}</h2>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="m-b">{children}</div>
        {footer && <div className="m-f">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ open, title, onClose, footer, children }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="drawer-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <aside className="drawer" role="dialog" aria-modal="true">
        <div className="m-h">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>
        <div className="m-b" style={{ flex: 1 }}>
          {children}
        </div>
        {footer && <div className="m-f">{footer}</div>}
      </aside>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, okLabel = 'Xác nhận', danger = false, onCancel, onConfirm }) {
  return (
    <Modal
      open={open}
      title={title}
      size="sm"
      zConfirm
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            Quay lại
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
          >
            {okLabel}
          </button>
        </>
      }
    >
      <div>{message}</div>
    </Modal>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="empty">
      <div className="empty-ic">{icon}</div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function NoPermission({ message, onSwitchRole }) {
  return (
    <EmptyState
      icon={<Lock size={26} />}
      title="Bạn không có quyền xem mục này"
      description={message}
      action={
        onSwitchRole && (
          <button type="button" className="btn" onClick={onSwitchRole}>
            Chuyển sang quyền Chủ cửa hàng (Demo)
          </button>
        )
      }
    />
  );
}

export function Pager({ page, pages, total, from, to, onPage }) {
  return (
    <div className="pager">
      <span className="muted">
        Hiển thị {from}–{to} trong {total}
      </span>
      <div className="pager-btns">
        <button
          type="button"
          className="btn btn-sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          Trước
        </button>
        <span className="num">
          {page} / {pages}
        </span>
        <button
          type="button"
          className="btn btn-sm"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Sau
        </button>
      </div>
    </div>
  );
}

export function QrSvg({ text }) {
  let h = 7;
  for (const c of String(text || 'QR')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  let a = h;
  const r = () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
  const N = 25;
  const rects = [];
  const inFinder = (x, y) => (x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (!inFinder(x, y) && r() < 0.48) {
        rects.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
      }
    }
  }
  const Finder = ({ x, y }) => (
    <>
      <path
        fillRule="evenodd"
        d={`M${x} ${y}h7v7h-7z M${x + 1} ${y + 1}v5h5v-5z`}
      />
      <rect x={x + 2} y={y + 2} width="3" height="3" />
    </>
  );
  return (
    <svg className="qr" viewBox={`-2 -2 ${N + 4} ${N + 4}`} role="img" aria-label="Mã VietQR">
      <rect x="-2" y="-2" width={N + 4} height={N + 4} fill="#FFFFFF" />
      <g fill="#111111">
        {rects}
        <Finder x={0} y={0} />
        <Finder x={N - 7} y={0} />
        <Finder x={0} y={N - 7} />
      </g>
    </svg>
  );
}
