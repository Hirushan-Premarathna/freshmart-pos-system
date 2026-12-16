export interface RolePermissions {
  canCheckout: boolean;
  canVoidItem: boolean;
  canCancelCart: boolean;
  maxDiscountPercent: number;
  canPriceOverride: boolean;
  canSellNegativeStock: boolean;
  canProcessReturn: boolean;
  canNoReceiptReturn: boolean;
  canOpenDrawerNoSale: boolean;
  canManageCatalog: boolean;
  canManagePurchasing: boolean;
  canApproveGrn: boolean;
  canManagePayables: boolean;
  canViewFinance: boolean;
  canViewReports: boolean;
  canManageUsers: boolean;
  canManageSettings: boolean;
}

export type PermissionKey = Exclude<keyof RolePermissions, 'maxDiscountPercent'>;

export interface ModuleToggles {
  loyalty: boolean;
  promotions: boolean;
  quotations: boolean;
  orders: boolean;
  multiBranchTransfers: boolean;
  negativeStock: boolean;
  selfCheckout: boolean;
  bottleDeposits: boolean;
  ageVerification: boolean;
  queueBuster: boolean;
  aiForecasting: boolean;
  headOfficePush: boolean;
}

export const DEFAULT_MODULE_TOGGLES: ModuleToggles = {
  loyalty: true,
  promotions: true,
  quotations: true,
  orders: true,
  multiBranchTransfers: true,
  negativeStock: true,
  selfCheckout: true,
  bottleDeposits: true,
  ageVerification: true,
  queueBuster: true,
  aiForecasting: true,
  headOfficePush: true,
};

export interface PresetRoleDefinition {
  code: string;
  name: string;
  permissions: RolePermissions;
}

export const PRESET_GROCERY_ROLES: PresetRoleDefinition[] = [
  {
    code: 'owner',
    name: 'Store Owner',
    permissions: {
      canCheckout: true,
      canVoidItem: true,
      canCancelCart: true,
      maxDiscountPercent: 100,
      canPriceOverride: true,
      canSellNegativeStock: true,
      canProcessReturn: true,
      canNoReceiptReturn: true,
      canOpenDrawerNoSale: true,
      canManageCatalog: true,
      canManagePurchasing: true,
      canApproveGrn: true,
      canManagePayables: true,
      canViewFinance: true,
      canViewReports: true,
      canManageUsers: true,
      canManageSettings: true,
    },
  },
  {
    code: 'manager',
    name: 'Store Manager',
    permissions: {
      canCheckout: true,
      canVoidItem: true,
      canCancelCart: true,
      maxDiscountPercent: 25,
      canPriceOverride: true,
      canSellNegativeStock: true,
      canProcessReturn: true,
      canNoReceiptReturn: true,
      canOpenDrawerNoSale: true,
      canManageCatalog: true,
      canManagePurchasing: true,
      canApproveGrn: true,
      canManagePayables: true,
      canViewFinance: true,
      canViewReports: true,
      canManageUsers: true,
      canManageSettings: false,
    },
  },
  {
    code: 'senior_cashier',
    name: 'Senior Cashier',
    permissions: {
      canCheckout: true,
      canVoidItem: true,
      canCancelCart: true,
      maxDiscountPercent: 10,
      canPriceOverride: false,
      canSellNegativeStock: true,
      canProcessReturn: true,
      canNoReceiptReturn: false,
      canOpenDrawerNoSale: true,
      canManageCatalog: false,
      canManagePurchasing: false,
      canApproveGrn: false,
      canManagePayables: false,
      canViewFinance: false,
      canViewReports: false,
      canManageUsers: false,
      canManageSettings: false,
    },
  },
  {
    code: 'cashier',
    name: 'Cashier',
    permissions: {
      canCheckout: true,
      canVoidItem: false,
      canCancelCart: false,
      maxDiscountPercent: 5,
      canPriceOverride: false,
      canSellNegativeStock: false,
      canProcessReturn: true,
      canNoReceiptReturn: false,
      canOpenDrawerNoSale: false,
      canManageCatalog: false,
      canManagePurchasing: false,
      canApproveGrn: false,
      canManagePayables: false,
      canViewFinance: false,
      canViewReports: false,
      canManageUsers: false,
      canManageSettings: false,
    },
  },
  {
    code: 'inventory_clerk',
    name: 'Inventory / GRN Clerk',
    permissions: {
      canCheckout: false,
      canVoidItem: false,
      canCancelCart: false,
      maxDiscountPercent: 0,
      canPriceOverride: false,
      canSellNegativeStock: false,
      canProcessReturn: false,
      canNoReceiptReturn: false,
      canOpenDrawerNoSale: false,
      canManageCatalog: true,
      canManagePurchasing: true,
      canApproveGrn: false,
      canManagePayables: false,
      canViewFinance: false,
      canViewReports: false,
      canManageUsers: false,
      canManageSettings: false,
    },
  },
  {
    code: 'accountant',
    name: 'Accountant',
    permissions: {
      canCheckout: false,
      canVoidItem: false,
      canCancelCart: false,
      maxDiscountPercent: 0,
      canPriceOverride: false,
      canSellNegativeStock: false,
      canProcessReturn: false,
      canNoReceiptReturn: false,
      canOpenDrawerNoSale: false,
      canManageCatalog: false,
      canManagePurchasing: false,
      canApproveGrn: false,
      canManagePayables: true,
      canViewFinance: true,
      canViewReports: true,
      canManageUsers: false,
      canManageSettings: false,
    },
  },
];
