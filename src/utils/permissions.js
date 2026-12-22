import {
  Home, ShoppingCart, Receipt, Package, Warehouse, Users, BarChart3, Settings
} from 'lucide-react';

/**
 * Ánh xạ left menu -> danh sách quyền từ GET /api/v1/role-permissions/me.
 * Menu chỉ hiển thị khi user có ít nhất 1 quyền trong `anyPerms`.
 */
export const NAV_ITEMS = [
  {
    to: '/',
    label: 'Tổng quan',
    desc: 'Tình hình kinh doanh hôm nay',
    icon: Home,
    end: true,
    anyPerms: ['dashboard.view'],
  },
  {
    to: '/pos',
    label: 'Bán hàng',
    desc: 'Bán tại quầy · quét mã vạch hoặc chọn hàng',
    icon: ShoppingCart,
    anyPerms: ['order.create', 'shift.create'],
  },
  {
    to: '/orders',
    label: 'Đơn hàng',
    desc: 'Tra cứu hóa đơn, hủy đơn & trả/đổi hàng',
    icon: Receipt,
    anyPerms: ['order.view', 'return.view'],
  },
  {
    to: '/products',
    label: 'Hàng hóa',
    desc: 'Danh mục sản phẩm, đơn vị quy đổi & giá vốn',
    icon: Package,
    anyPerms: ['product.view'],
  },
  {
    to: '/inventory',
    label: 'Kho',
    desc: 'Nhập hàng, kiểm kê, xuất hủy & thẻ kho',
    icon: Warehouse,
    anyPerms: ['purchase.view', 'stocktake.view', 'disposal.view', 'stock.view'],
  },
  {
    to: '/partners',
    label: 'Đối tác',
    desc: 'Khách hàng & nhà cung cấp',
    icon: Users,
    anyPerms: ['customer.view', 'supplier.view'],
  },
  {
    to: '/reports',
    label: 'Báo cáo',
    desc: 'Doanh thu, lợi nhuận, Xuất – Nhập – Tồn',
    icon: BarChart3,
    anyPerms: ['report_sales.view', 'report_stock.view'],
  },
  {
    to: '/settings',
    label: 'Cửa hàng & HT',
    desc: 'Cấu hình cửa hàng, chi nhánh, nhân viên & vai trò',
    icon: Settings,
    anyPerms: ['store.view', 'branch.view', 'staff.view', 'role.view'],
  },
];

export function filterVisibleNav(permissions) {
  const set = new Set(permissions || []);
  return NAV_ITEMS.filter((item) => item.anyPerms.some((p) => set.has(p)));
}
