export const BUSINESS_TYPES = [
  { value: 'GROCERY', label: 'Tạp hóa' },
  { value: 'MINI_MART', label: 'Siêu thị mini' },
  { value: 'FASHION', label: 'Thời trang' },
  { value: 'FNB', label: 'F&B / Quán ăn' },
  { value: 'PHARMACY', label: 'Nhà thuốc' },
  { value: 'OTHER', label: 'Khác' },
];

export const VAT_MODES = [
  { value: 'NOT_APPLICABLE', label: 'Không áp dụng VAT' },
  { value: 'INCLUDED', label: 'Giá đã bao gồm VAT' },
  { value: 'EXCLUDED', label: 'Giá chưa bao gồm VAT' },
];

export const PAPER_SIZES = ['K58', 'K80', 'A4', 'A5'];
export const ROUNDING_UNITS = [0, 100, 500, 1000];

export const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Tiền mặt' },
  { value: 'BANK_TRANSFER', label: 'Chuyển khoản / VietQR' },
  { value: 'CARD', label: 'Thẻ' },
  { value: 'EWALLET', label: 'Ví điện tử' },
];

export const PAYMENT_METHOD_LABEL = Object.fromEntries(
  PAYMENT_METHODS.map((m) => [m.value, m.label])
);

export const ORDER_STATUS_META = {
  COMPLETED: { label: 'Hoàn thành', badge: 'b-good' },
  PARTIALLY_RETURNED: { label: 'Trả một phần', badge: 'b-warn' },
  FULLY_RETURNED: { label: 'Đã trả hết', badge: 'b-warn' },
  CANCELLED: { label: 'Đã hủy', badge: 'b-muted' },
};

export const PURCHASE_STATUS_META = {
  DRAFT: { label: 'Nháp', badge: 'b-muted' },
  COMPLETED: { label: 'Hoàn tất', badge: 'b-good' },
  CANCELLED: { label: 'Đã hủy', badge: 'b-bad' },
};

export const STOCKTAKE_STATUS_META = {
  COUNTING: { label: 'Đang kiểm', badge: 'b-info' },
  BALANCED: { label: 'Đã cân bằng', badge: 'b-good' },
  CANCELLED: { label: 'Đã hủy', badge: 'b-muted' },
};

export const DISPOSAL_STATUS_META = {
  DRAFT: { label: 'Nháp', badge: 'b-muted' },
  PENDING_APPROVAL: { label: 'Chờ duyệt', badge: 'b-warn' },
  APPROVED: { label: 'Đã duyệt', badge: 'b-good' },
  REJECTED: { label: 'Từ chối', badge: 'b-bad' },
};

export const MOVEMENT_TYPE_META = {
  OPENING_STOCK: { label: 'Tồn đầu kỳ', badge: 'b-muted' },
  PURCHASE_IN: { label: 'Nhập hàng', badge: 'b-good' },
  SALE_OUT: { label: 'Bán hàng', badge: 'b-info' },
  SALE_RETURN_IN: { label: 'Khách trả', badge: 'b-warn' },
  PURCHASE_RETURN_OUT: { label: 'Trả NCC', badge: 'b-warn' },
  STOCKTAKE_IN: { label: 'Kiểm kê (+)', badge: 'b-good' },
  STOCKTAKE_OUT: { label: 'Kiểm kê (−)', badge: 'b-bad' },
  DAMAGE_OUT: { label: 'Xuất hủy', badge: 'b-bad' },
  MANUAL_IN: { label: 'Điều chỉnh (+)', badge: 'b-good' },
  MANUAL_OUT: { label: 'Điều chỉnh (−)', badge: 'b-bad' },
  SALE_CANCEL_IN: { label: 'Hủy đơn', badge: 'b-warn' },
};

export const EMPLOYEE_STATUS_META = {
  invited: { label: 'Đã mời', badge: 'b-info' },
  active: { label: 'Đang làm', badge: 'b-good' },
  locked: { label: 'Tạm khóa', badge: 'b-warn' },
  offboarded: { label: 'Đã nghỉ', badge: 'b-muted' },
};

// Error code messages mapped from API_SPECIFICATION.md Section 10
export const API_ERROR_MESSAGES = {
  OPTIMISTIC_LOCK_CONFLICT: 'Dữ liệu vừa được cập nhật bởi người khác, vui lòng tải lại.',
  BRANCH_OUT_OF_SCOPE: 'Chi nhánh nằm ngoài phạm vi truy cập của bạn.',
  NOT_FOUND: 'Không tìm thấy dữ liệu hoặc thuộc chi nhánh ngoài phạm vi.',
  SELF_APPROVAL_DENIED: 'Người lập phiếu không thể tự duyệt. Cần quản lý khác duyệt.',
  ORDER_PRICE_OVERRIDE_FORBIDDEN: 'Bạn không có quyền sửa đơn giá bán (order.update).',
  SHIFT_CLOSE_FORBIDDEN: 'Bạn chỉ có thể đóng ca làm việc của chính mình.',
  PRICE_MISMATCH: 'Giá vừa thay đổi. Đã cập nhật lại giá mới nhất, vui lòng kiểm tra trước khi thanh toán.',
  INSUFFICIENT_STOCK: 'Số lượng vượt quá tồn khả dụng trong kho.',
  SHIFT_REQUIRED: 'Vui lòng mở ca làm việc trước khi bán hàng.',
  SHIFT_ALREADY_OPEN: 'Bạn đang có một ca làm việc chưa đóng.',
  ORDER_NOT_RETURNABLE: 'Đơn hàng này không thể trả hàng (đã hủy hoặc đã trả hết).',
  ORDER_NOT_CANCELLABLE: 'Đơn hàng đã phát sinh phiếu trả, không thể hủy. Vui lòng dùng chức năng Trả hàng.',
  PURCHASE_CANCEL_BLOCKED: 'Hàng trong phiếu nhập đã bán bớt, không đủ tồn để hủy phiếu.',
  INVALID_STATE: 'Thao tác không hợp lệ với trạng thái hiện tại của chứng từ.',
  DISCOUNT_EXCEEDS: 'Giảm giá vượt quá giá trị cho phép.',
  PAYMENT_INSUFFICIENT: 'Tổng tiền thanh toán nhỏ hơn số tiền khách cần trả.',
  CASH_OVERPAY_ONLY_FOR_CASH: 'Chỉ tiền mặt mới được thanh toán vượt số tiền cần trả.',
  RETURN_QTY_EXCEEDS: 'Số lượng trả vượt quá số lượng còn lại có thể trả.',
  SHIFT_CLOSE_NOTE_REQUIRED: 'Có chênh lệch tiền mặt — bắt buộc nhập ghi chú lý do.',
  REASON_REQUIRED: 'Vui lòng nhập lý do.',
  COST_UPDATE_REASON_BLANK: 'Bắt buộc nhập lý do điều chỉnh giá vốn.',
  DISPOSAL_REASON_REQUIRED: 'Bắt buộc nhập lý do xuất hủy.',
  OFFLINE_TIME_EXCEEDED: 'Thời gian bán offline vượt quá 24 giờ cho phép.',
  BRANCH_LIMIT_EXCEEDED: 'Đã đạt giới hạn số chi nhánh hoạt động của gói hiện tại.',
  BRANCH_DEACTIVATE_NOT_ALLOWED: 'Không thể ngừng chi nhánh do vẫn còn điều kiện chưa thỏa mãn.',
  PRODUCT_UNIT_HAS_TRANSACTIONS_RATE_LOCKED: 'Đơn vị đã có giao dịch, không thể đổi tỷ lệ quy đổi. Hãy ngừng dùng và tạo mới.',
};

export const ALL_PERMISSIONS_OWNER = [
  'dashboard.view',
  'shift.view', 'shift.create', 'shift.update',
  'order.view', 'order.create', 'order.update', 'order.delete',
  'return.view', 'return.create',
  'product.view', 'product.create', 'product.update', 'product.delete',
  'product_cost.view', 'product_cost.update',
  'purchase.view', 'purchase.create', 'purchase.update', 'purchase.delete',
  'stocktake.view', 'stocktake.create', 'stocktake.update', 'stocktake_approval.update',
  'disposal.view', 'disposal.create', 'disposal.update', 'disposal_approval.update',
  'stock.view',
  'customer.view', 'customer.create', 'customer.update', 'customer.delete',
  'supplier.view', 'supplier.create', 'supplier.update', 'supplier.delete',
  'report_sales.view', 'report_stock.view',
  'store.view', 'store.update',
  'branch.view', 'branch.create', 'branch.update', 'branch.delete',
  'staff.view', 'staff.create', 'staff.update', 'staff.delete',
  'role.view', 'role.create', 'role.update', 'role.delete',
];

export const PERMISSIONS_CASHIER = [
  'dashboard.view',
  'shift.view', 'shift.create', 'shift.update',
  'order.view', 'order.create',
  'return.view', 'return.create',
  'product.view',
  'stock.view',
  'customer.view', 'customer.create', 'customer.update',
];
