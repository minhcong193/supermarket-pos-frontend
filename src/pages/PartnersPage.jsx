import React, { useEffect, useState, useCallback } from 'react';
import { customersApi, suppliersApi } from '../api/services';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/ToastContext';
import { ConfirmDialog, EmptyState, Modal } from '../components/UI';
import { Search, Plus, Edit2, Trash2, Users, Truck } from 'lucide-react';

export default function PartnersPage() {
  const { hasPerm } = useApp();
  const { toast } = useToast();
  const canCustView = hasPerm('customer.view');
  const canSupView = hasPerm('supplier.view');
  const [tab, setTab] = useState(canCustView ? 'customers' : 'suppliers');

  useEffect(() => {
    if (tab === 'customers' && !canCustView && canSupView) setTab('suppliers');
    if (tab === 'suppliers' && !canSupView && canCustView) setTab('customers');
  }, [tab, canCustView, canSupView]);
  const [q, setQ] = useState('');
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', address: '', taxCode: '', note: '' });
  const [delTarget, setDelTarget] = useState(null);

  const load = useCallback(async () => {
    const [c, s] = await Promise.all([
      hasPerm('customer.view') ? customersApi.list(q || undefined).catch(() => []) : [],
      hasPerm('supplier.view') ? suppliersApi.list(q || undefined).catch(() => []) : [],
    ]);
    setCustomers(Array.isArray(c) ? c : []);
    setSuppliers(Array.isArray(s) ? s : []);
  }, [q, hasPerm]);

  useEffect(() => {
    load();
  }, [load]);

  const openModal = (item = null) => {
    setEditing(item);
    setForm(
      item
        ? {
            name: item.name || '',
            phone: item.phone || '',
            address: item.address || '',
            taxCode: item.taxCode || '',
            note: item.note || '',
          }
        : { name: '', phone: '', address: '', taxCode: '', note: '' }
    );
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast('Vui lòng nhập tên đối tác.', 'bad');
      return;
    }
    try {
      if (tab === 'customers') {
        if (editing) {
          await customersApi.update(editing.id, { ...form, version: editing.version });
          toast(`Đã cập nhật khách hàng ${form.name}.`);
        } else {
          await customersApi.create(form);
          toast(`Đã thêm khách hàng ${form.name}.`);
        }
      } else {
        if (editing) {
          await suppliersApi.update(editing.id, { ...form, version: editing.version });
          toast(`Đã cập nhật nhà cung cấp ${form.name}.`);
        } else {
          await suppliersApi.create(form);
          toast(`Đã thêm nhà cung cấp ${form.name}.`);
        }
      }
      setModalOpen(false);
      await load();
    } catch (e) {
      toast(e.message || 'Không thể lưu đối tác.', 'bad');
    }
  };

  const handleDelete = async () => {
    if (!delTarget) return;
    try {
      if (tab === 'customers') await customersApi.remove(delTarget.id);
      else await suppliersApi.remove(delTarget.id);
      toast(`Đã xóa ${delTarget.name}.`);
      setDelTarget(null);
      await load();
    } catch (e) {
      toast(e.message || 'Không thể xóa.', 'bad');
    }
  };

  const list = tab === 'customers' ? customers : suppliers;
  const canCreate = tab === 'customers' ? hasPerm('customer.create') : hasPerm('supplier.create');
  const canUpdate = tab === 'customers' ? hasPerm('customer.update') : hasPerm('supplier.update');
  const canDelete = tab === 'customers' ? hasPerm('customer.delete') : hasPerm('supplier.delete');

  return (
    <div>
      <div className="tabs" role="tablist">
        {canCustView && (
          <button
            type="button"
            className="tab"
            role="tab"
            aria-selected={tab === 'customers'}
            onClick={() => setTab('customers')}
          >
            Khách hàng ({customers.length})
          </button>
        )}
        {canSupView && (
          <button
            type="button"
            className="tab"
            role="tab"
            aria-selected={tab === 'suppliers'}
            onClick={() => setTab('suppliers')}
          >
            Nhà cung cấp ({suppliers.length})
          </button>
        )}
      </div>

      <div className="toolbar">
        <div className="search">
          <Search size={16} className="ic" />
          <input
            className="input"
            placeholder="Tìm theo tên (không dấu), SĐT hoặc mã"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <span className="spacer" />
        {canCreate && (
          <button type="button" className="btn btn-primary" onClick={() => openModal(null)}>
            <Plus size={16} /> Thêm {tab === 'customers' ? 'khách hàng' : 'nhà cung cấp'}
          </button>
        )}
      </div>

      {list.length > 0 ? (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Tên</th>
                <th>Điện thoại</th>
                {tab === 'suppliers' && <th>Mã số thuế</th>}
                <th>Địa chỉ</th>
                {(canUpdate || canDelete) && <th className="acts" />}
              </tr>
            </thead>
            <tbody>
              {list.map((item) => (
                <tr key={item.id}>
                  <td className="mono">{item.code}</td>
                  <td>
                    <div className="cell-title">{item.name}</div>
                    {item.note && <div className="cell-sub">{item.note}</div>}
                  </td>
                  <td className="mono">{item.phone || '—'}</td>
                  {tab === 'suppliers' && <td className="mono">{item.taxCode || '—'}</td>}
                  <td>{item.address || '—'}</td>
                  {(canUpdate || canDelete) && (
                    <td className="acts">
                      {canUpdate && (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => openModal(item)}
                        >
                          <Edit2 size={15} />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => setDelTarget(item)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={tab === 'customers' ? <Users size={26} /> : <Truck size={26} />}
          title={`Chưa có ${tab === 'customers' ? 'khách hàng' : 'nhà cung cấp'} phù hợp`}
        />
      )}

      <Modal
        open={modalOpen}
        title={`${editing ? 'Sửa' : 'Thêm'} ${tab === 'customers' ? 'khách hàng' : 'nhà cung cấp'}`}
        size="sm"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Hủy
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSave}>
              Lưu
            </button>
          </>
        }
      >
        <div className="field">
          <label>
            Tên <span className="req">*</span>
          </label>
          <input
            className="input"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </div>
        <div className="field">
          <label>Số điện thoại</label>
          <input
            className="input mono"
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
          />
        </div>
        {tab === 'suppliers' && (
          <div className="field">
            <label>Mã số thuế</label>
            <input
              className="input mono"
              placeholder="10 số, 10-3 số hoặc 12 số"
              value={form.taxCode}
              onChange={(e) => setForm((f) => ({ ...f, taxCode: e.target.value }))}
            />
          </div>
        )}
        <div className="field">
          <label>Địa chỉ</label>
          <input
            className="input"
            value={form.address}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
          />
        </div>
        {tab === 'customers' && (
          <div className="field">
            <label>Ghi chú</label>
            <input
              className="input"
              value={form.note}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!delTarget}
        title={`Xóa "${delTarget?.name || ''}"?`}
        message={
          tab === 'customers'
            ? 'Khách hàng sẽ được ẩn danh hóa (giữ nguyên liên kết hóa đơn cũ).'
            : 'Nhà cung cấp sẽ chuyển sang trạng thái ngừng hoạt động.'
        }
        okLabel="Xác nhận"
        danger
        onCancel={() => setDelTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
