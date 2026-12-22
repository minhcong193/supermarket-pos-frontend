import React, { useState } from 'react';
import { Modal } from './UI';
import { shiftsApi } from '../api/services';
import { useApp } from '../context/AppContext';
import { useToast } from './ToastContext';
import { formatDateTime, formatMoney, parseMoney } from '../utils/format';
import { AlertTriangle } from 'lucide-react';

export default function CloseShiftModal({ open, onClose }) {
  const { currentShift, setCurrentShift } = useApp();
  const { toast } = useToast();
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open || !currentShift) return null;

  const expected = currentShift.expectedCash ?? (currentShift.openingCash || 0);
  const actualVal = parseMoney(counted);
  const diff = Number.isNaN(actualVal) ? null : actualVal - expected;

  const handleClose = async () => {
    if (Number.isNaN(actualVal)) {
      setErr('Nhập số tiền mặt đếm được trong két.');
      return;
    }
    if (diff !== 0 && note.trim().length < 3) {
      setErr('Có chênh lệch tiền mặt — bắt buộc nhập ghi chú lý do.');
      return;
    }
    setSubmitting(true);
    setErr('');
    try {
      await shiftsApi.close(currentShift.id, {
        actualCash: actualVal,
        closeNote: note.trim() || null,
        version: currentShift.version,
      });
      setCurrentShift(null);
      toast(
        `Đã đóng ca của ${currentShift.employeeName}. ${
          diff === 0 ? 'Tiền khớp.' : `Chênh lệch ${formatMoney(diff)} đã được ghi nhận.`
        }`
      );
      setCounted('');
      setNote('');
      onClose();
    } catch (e) {
      setErr(e.message || 'Không thể đóng ca.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Đóng ca và đối chiếu tiền"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Hủy
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={handleClose}
          >
            {submitting ? 'Đang xử lý…' : 'Đóng ca'}
          </button>
        </>
      }
    >
      <dl className="kv">
        <dt>Mở ca</dt>
        <dd>
          {formatDateTime(currentShift.openedAt)} · {currentShift.employeeName}
        </dd>
        <dt>Tiền đầu ca</dt>
        <dd>{formatMoney(currentShift.openingCash)}</dd>
        <dt>Tiền mặt bán hàng</dt>
        <dd>+ {formatMoney(currentShift.cashSales || 0)}</dd>
        <dt>Hoàn tiền trả hàng</dt>
        <dd>− {formatMoney(currentShift.cashRefunds || 0)}</dd>
        <dt>
          <b>Tiền mặt dự kiến</b>
        </dt>
        <dd>
          <b>{formatMoney(expected)}</b>
        </dd>
      </dl>

      <div className="field">
        <label htmlFor="csCount">
          Tiền mặt đếm thực tế (₫) <span className="req">*</span>
        </label>
        <input
          id="csCount"
          className="input num"
          inputMode="numeric"
          placeholder="Đếm tiền trong két rồi nhập"
          value={counted}
          onChange={(e) => {
            setCounted(e.target.value);
            setErr('');
          }}
        />
      </div>

      {diff !== null && diff === 0 && (
        <div className="calc-line ok">
          <span>Khớp với dự kiến</span>
          <span>0 ₫</span>
        </div>
      )}

      {diff !== null && diff !== 0 && (
        <>
          <div className="calc-line short">
            <span>{diff > 0 ? 'Thừa' : 'Thiếu'} so với dự kiến</span>
            <span>{formatMoney(Math.abs(diff))}</span>
          </div>
          <div className="field">
            <label htmlFor="csNote">
              Lý do chênh lệch <span className="req">*</span>
            </label>
            <textarea
              id="csNote"
              className="input"
              rows={2}
              placeholder="Ví dụ: thối nhầm tiền lẻ, chưa ghi phiếu chi..."
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setErr('');
              }}
            />
          </div>
        </>
      )}

      {err && (
        <div className="err">
          <AlertTriangle size={14} /> {err}
        </div>
      )}
    </Modal>
  );
}
