import { api } from './client';

// 3. Hệ thống & Phân quyền (M1 — HT-02)
export const authApi = {
  myPermissions: () => api.get('/api/v1/role-permissions/me'),
};

export const employeesApi = {
  list: () => api.get('/api/v1/employees'),
  get: (id) => api.get(`/api/v1/employees/${id}`),
  byUsername: (username) => api.get(`/api/v1/employees/username/${username}`),
  byRole: (roleId) => api.get(`/api/v1/employees/role/${roleId}`),
  byStatus: (status) => api.get(`/api/v1/employees/status/${status}`),
  permissions: (username) => api.get(`/api/v1/employees/permissions/${username}`),
  create: (data) => api.post('/api/v1/employees', data),
  update: (id, data) => api.put(`/api/v1/employees/${id}`, data),
  remove: (id) => api.del(`/api/v1/employees/${id}`),
};

export const rolesApi = {
  list: () => api.get('/api/v1/roles'),
  create: (data) => api.post('/api/v1/roles', data),
  update: (id, data) => api.put(`/api/v1/roles/${id}`, data),
  remove: (id) => api.del(`/api/v1/roles/${id}`),
  functions: () => api.get('/api/v1/functions'),
  actions: () => api.get('/api/v1/actions'),
  rolePermissions: (roleId) => api.get(`/api/v1/role-permissions/role/${roleId}`),
  assignBulk: (data) => api.post('/api/v1/role-permissions/role', data),
};

// 4. Cấu hình cửa hàng & Chi nhánh (M1 — HT-04)
export const storeApi = {
  get: () => api.get('/api/v1/store'),
  update: (data) => api.put('/api/v1/store', data),
  uploadLogo: (file) => {
    const fd = new FormData();
    fd.append('logo', file);
    return api.upload('/api/v1/store/logo', fd);
  },
  posConfig: () => api.get('/api/v1/store/pos-config'),
  calculateRounding: (orderTotal) => api.post('/api/v1/store/calculate-rounding', { orderTotal }),
  testPrint: () => api.post('/api/v1/store/test-print'),
  onboardingChecklist: () => api.get('/api/v1/store/onboarding/checklist'),
  onboardingStep1: (data) => api.post('/api/v1/store/onboarding/step1', data),
  onboardingStep2: (data) => api.post('/api/v1/store/onboarding/step2', data),
  onboardingStep3: (data) => api.post('/api/v1/store/onboarding/step3', data),
  onboardingComplete: () => api.post('/api/v1/store/onboarding/complete'),
  onboardingSkip: () => api.post('/api/v1/store/onboarding/skip'),
};

export const branchesApi = {
  list: () => api.get('/api/v1/branches'),
  get: (id) => api.get(`/api/v1/branches/${id}`),
  create: (data) => api.post('/api/v1/branches', data),
  update: (id, data) => api.put(`/api/v1/branches/${id}`, data),
  deactivateCheck: (id) => api.get(`/api/v1/branches/${id}/deactivate-check`),
  deactivate: (id, confirmBranchName) =>
    api.post(`/api/v1/branches/${id}/deactivate`, { confirmBranchName }),
  reactivate: (id) => api.post(`/api/v1/branches/${id}/reactivate`),
  assignEmployee: (id, data) => api.post(`/api/v1/branches/${id}/employees`, data),
  removeEmployee: (id, employeeId) => api.del(`/api/v1/branches/${id}/employees/${employeeId}`),
};

// 5. Hàng hóa, Đơn vị & Tồn kho (M2)
export const productsApi = {
  list: (params) => api.get('/api/v1/products', params),
  search: (params) => api.get('/api/v1/products/search', params),
  get: (id, params) => api.get(`/api/v1/products/${id}`, params),
  byBarcode: (barcode, params) => api.get(`/api/v1/products/barcode/${encodeURIComponent(barcode)}`, params),
  create: (data) => api.post('/api/v1/products', data),
  createQuick: (data) => api.post('/api/v1/products/quick', data),
  update: (id, data) => api.put(`/api/v1/products/${id}`, data),
  remove: (id) => api.del(`/api/v1/products/${id}`),
  discontinue: (id) => api.post(`/api/v1/products/${id}/discontinue`),
  reactivate: (id) => api.post(`/api/v1/products/${id}/reactivate`),
  uploadImage: (id, file) => {
    const fd = new FormData();
    fd.append('image', file);
    return api.upload(`/api/v1/products/${id}/image`, fd);
  },
};

export const productGroupsApi = {
  list: () => api.get('/api/v1/product-groups'),
  create: (data) => api.post('/api/v1/product-groups', data),
  update: (id, data) => api.put(`/api/v1/product-groups/${id}`, data),
  remove: (id, transferToGroupId) =>
    api.del(`/api/v1/product-groups/${id}`, transferToGroupId ? { transferToGroupId } : undefined),
};

export const unitsApi = {
  list: () => api.get('/api/v1/units'),
  create: (data) => api.post('/api/v1/units', data),
  update: (id, data) => api.put(`/api/v1/units/${id}`, data),
  remove: (id) => api.del(`/api/v1/units/${id}`),
};

export const productUnitsApi = {
  byProduct: (productId, includeInactive = false) =>
    api.get(`/api/v1/product-units/product/${productId}`, { includeInactive }),
  suggestPrice: (productId, conversionRate) =>
    api.get('/api/v1/product-units/suggest-price', { productId, conversionRate }),
  create: (data) => api.post('/api/v1/product-units', data),
  update: (id, data) => api.put(`/api/v1/product-units/${id}`, data),
  deactivate: (id) => api.post(`/api/v1/product-units/${id}/deactivate`),
  remove: (id) => api.del(`/api/v1/product-units/${id}`),
};

export const inventoriesApi = {
  byBranch: (branchId, hasStock = false) =>
    api.get(`/api/v1/product-inventories/branch/${branchId}`, { hasStock }),
  byProductBranches: (productId) =>
    api.get(`/api/v1/product-inventories/product/${productId}/branches`),
  updateCost: (data) => api.put('/api/v1/product-inventories/cost', data),
  checkOrderStock: (data) => api.post('/api/v1/product-inventories/check-order-stock', data),
};

// 6. Đối tác (M6)
export const customersApi = {
  list: (keyword) => api.get('/api/v1/customers', keyword ? { keyword } : undefined),
  get: (id) => api.get(`/api/v1/customers/${id}`),
  create: (data) => api.post('/api/v1/customers', data),
  update: (id, data) => api.put(`/api/v1/customers/${id}`, data),
  remove: (id) => api.del(`/api/v1/customers/${id}`),
};

export const suppliersApi = {
  list: (keyword) => api.get('/api/v1/suppliers', keyword ? { keyword } : undefined),
  get: (id) => api.get(`/api/v1/suppliers/${id}`),
  create: (data) => api.post('/api/v1/suppliers', data),
  update: (id, data) => api.put(`/api/v1/suppliers/${id}`, data),
  remove: (id) => api.del(`/api/v1/suppliers/${id}`),
};

// 7. Bán hàng tại quầy: Ca, Đơn hàng, Trả & Đổi hàng (M3)
export const shiftsApi = {
  current: () => api.get('/api/v1/shifts/current'),
  list: (params) => api.get('/api/v1/shifts', params),
  get: (id) => api.get(`/api/v1/shifts/${id}`),
  open: (data) => api.post('/api/v1/shifts/open', data),
  close: (id, data) => api.post(`/api/v1/shifts/${id}/close`, data),
};

export const ordersApi = {
  preview: (data) => api.post('/api/v1/orders/preview', data),
  create: (data) => api.post('/api/v1/orders', data),
  cancel: (id, reason) => api.post(`/api/v1/orders/${id}/cancel`, { reason }),
  list: (params) => api.get('/api/v1/orders', params),
  get: (id) => api.get(`/api/v1/orders/${id}`),
  byCode: (code) => api.get(`/api/v1/orders/code/${encodeURIComponent(code)}`),
};

export const returnsApi = {
  list: (params) => api.get('/api/v1/returns', params),
  get: (id) => api.get(`/api/v1/returns/${id}`),
  byOrder: (originalOrderId) => api.get(`/api/v1/returns/order/${originalOrderId}`),
  create: (data) => api.post('/api/v1/returns', data),
  exchange: (data) => api.post('/api/v1/returns/exchange', data),
};

// 8. Kho: Nhập hàng, Kiểm kê, Xuất hủy & Thẻ kho (M5)
export const purchasesApi = {
  list: (params) => api.get('/api/v1/purchases', params),
  get: (id) => api.get(`/api/v1/purchases/${id}`),
  create: (data) => api.post('/api/v1/purchases', data),
  update: (id, data) => api.put(`/api/v1/purchases/${id}`, data),
  remove: (id) => api.del(`/api/v1/purchases/${id}`),
  complete: (id) => api.post(`/api/v1/purchases/${id}/complete`),
  cancel: (id, reason) => api.post(`/api/v1/purchases/${id}/cancel`, { reason }),
};

export const stocktakesApi = {
  list: (params) => api.get('/api/v1/stocktakes', params),
  get: (id) => api.get(`/api/v1/stocktakes/${id}`),
  create: (data) => api.post('/api/v1/stocktakes', data),
  update: (id, data) => api.put(`/api/v1/stocktakes/${id}`, data),
  approve: (id) => api.post(`/api/v1/stocktakes/${id}/approve`),
  cancel: (id) => api.post(`/api/v1/stocktakes/${id}/cancel`),
};

export const disposalsApi = {
  list: (params) => api.get('/api/v1/disposals', params),
  get: (id) => api.get(`/api/v1/disposals/${id}`),
  create: (data) => api.post('/api/v1/disposals', data),
  update: (id, data) => api.put(`/api/v1/disposals/${id}`, data),
  remove: (id) => api.del(`/api/v1/disposals/${id}`),
  submit: (id) => api.post(`/api/v1/disposals/${id}/submit`),
  approve: (id) => api.post(`/api/v1/disposals/${id}/approve`),
  reject: (id, reason) => api.post(`/api/v1/disposals/${id}/reject`, { reason }),
};

export const stockApi = {
  availability: (branchId) => api.get('/api/v1/stock/availability', { branchId }),
  ledger: (productId, branchId) => api.get('/api/v1/stock/ledger', { productId, branchId }),
};

// 9. Tổng quan & Báo cáo (M8)
export const reportsApi = {
  dashboard: (branchId) => api.get('/api/v1/reports/dashboard', branchId ? { branchId } : undefined),
  sales: (params) => api.get('/api/v1/reports/sales', params),
  topProducts: (params) => api.get('/api/v1/reports/top-products', params),
  stock: (params) => api.get('/api/v1/reports/stock', params),
};
