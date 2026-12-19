// The page each staff permission opens (the keys and their names live in the API:
// Exios-Api/constants/staffPermissions.js). Used for staff whose permissions were saved in
// Settings > Permissions; admins and owners see everything, and staff nobody has configured yet keep
// the pages their role gave them (App.tsx, components/Sidebar/routes.tsx).
export type StaffPermission =
  | 'invoices_create' | 'shipment_import' | 'invoices_edit' | 'invoices_payments' | 'invoices_cancel' | 'invoices_list'
  | 'tracking' | 'delivery' | 'delivery_on_credit' | 'package_fees' | 'package_compensation'
  | 'clients' | 'passports' | 'special_prices' | 'wallets' | 'wallet_transactions' | 'wallet_exchange' | 'debts' | 'returned_payments' | 'expenses'
  | 'inventory' | 'warehouse'
  | 'marketing' | 'goals' | 'analytics' | 'customer_analytics' | 'followups' | 'followups_manage' | 'ratings' | 'loyalty' | 'loyalty_customer' | 'loyalty_adjust' | 'loyalty_level'
  | 'tasks' | 'reports' | 'activities' | 'settings_prices' | 'settings_content' | 'hr_view' | 'hr_manage';

// path -> the permissions that open it (any one is enough)
export const PAGE_PERMISSIONS: Record<string, StaffPermission[]> = {
  // package_fees: the «رسوم الطرود» tab only, for staff the owner gives it to without the rest
  '/xtracking': ['tracking', 'package_fees'],
  '/invoices': ['invoices_list'],
  '/dailyReport': ['invoices_list'],
  '/invoice/add': ['invoices_create'],
  // package_compensation: the order's «المحاسبة» tab, where lost/damaged and abandoned packages are handled
  '/invoice/:id/edit': ['invoices_edit', 'invoices_payments', 'invoices_cancel', 'delivery', 'package_compensation'],
  '/unsureOrder/add': ['invoices_create'],
  '/shipment-import': ['shipment_import'],
  '/shipment-import/log': ['shipment_import'],
  '/shipment-import/:id': ['shipment_import'],
  '/expenses': ['expenses'],
  '/mytasks': ['tasks'],
  // HR (owner 2026-12-19); «حضوري» (/attendance) is every staff member's, no key
  '/hr': ['hr_view', 'hr_manage'],
  '/task/add': ['tasks'],
  '/task/:id/edit': ['tasks'],
  '/balances': ['debts'],
  '/clients': ['clients', 'wallets', 'wallet_transactions', 'wallet_exchange', 'delivery', 'passports'],
  '/user/:id': ['clients', 'wallets', 'wallet_transactions', 'wallet_exchange', 'delivery', 'passports', 'special_prices', 'debts', 'loyalty_customer', 'loyalty_adjust', 'loyalty_level'],
  '/special-prices': ['special_prices'],
  '/inventory': ['inventory'],
  '/inventory/add': ['inventory'],
  '/inventory/:id/edit': ['inventory', 'warehouse'],
  '/mangage': ['warehouse'],
  '/returnedPayments': ['returned_payments'],
  '/reports': ['reports'],
  '/odo-export': ['reports'],
  '/activities': ['activities'],
  '/ratings': ['ratings'],
  '/marketing': ['marketing'],
  '/analytics': ['analytics'],
  '/goals': ['goals'],
  '/customer-analytics': ['customer_analytics'],
  // Customer follow-up calls (owner 2026-12-15): the caller's page and the manager's
  '/followups': ['followups', 'followups_manage'],
  '/followups/manage': ['followups_manage'],
  '/loyalty': ['loyalty'],
  '/loyalty/levels': ['loyalty'],
  '/loyalty/gifts': ['loyalty'],
  '/settings': ['settings_prices', 'settings_content'],
  '/settings/pricing': ['settings_prices'],
  '/settings/customer-prices': ['settings_prices'],
  '/settings/announcements': ['settings_content'],
  '/settings/posts': ['settings_content'],
  '/settings/popup-ads': ['settings_content'],
};

// The pages a person finds in their menu, in menu order, for the "what they will see" preview in
// Settings > Permissions (sub-pages such as editing an invoice are left out)
export const MENU_PAGES: { path: string, label: string }[] = [
  { path: '/invoice/add', label: 'فاتورة جديدة' },
  { path: '/invoices', label: 'كل الفواتير' },
  { path: '/dailyReport', label: 'التقرير اليومي' },
  { path: '/shipment-import', label: 'إدخال الشحنات' },
  { path: '/xtracking', label: 'X-Tracking' },
  { path: '/clients', label: 'العملاء' },
  { path: '/special-prices', label: 'الأسعار الخاصة' },
  { path: '/balances', label: 'الديون' },
  { path: '/returnedPayments', label: 'المبالغ المرجعة' },
  { path: '/expenses', label: 'المصروفات' },
  { path: '/inventory', label: 'الرحلات' },
  { path: '/mangage', label: 'المخزن' },
  { path: '/marketing', label: 'التسويق' },
  { path: '/goals', label: 'الأهداف' },
  { path: '/analytics', label: 'الإحصاءات' },
  { path: '/customer-analytics', label: 'تحليل العملاء' },
  { path: '/followups', label: 'متابعة عملائي' },
  { path: '/followups/manage', label: 'متابعة العملاء (المدير)' },
  { path: '/ratings', label: 'التقييمات' },
  { path: '/loyalty', label: 'نقاط الولاء' },
  { path: '/mytasks', label: 'المهام' },
  { path: '/reports', label: 'التقارير' },
  { path: '/activities', label: 'سجل النشاطات' },
  { path: '/hr', label: 'الموارد البشرية' },
  { path: '/settings/customer-prices', label: 'الأسعار' },
  { path: '/settings/announcements', label: 'الإعلانات والمنشورات' },
];

// Pages every staff member has, whatever their permissions
export const OPEN_PAGES = ['/attendance'];

export const canOpen = (path: string, permissions: string[]) =>
  OPEN_PAGES.includes(path) || (PAGE_PERMISSIONS[path] || []).some((key) => permissions.includes(key));
