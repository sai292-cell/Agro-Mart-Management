import React, { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import RootLayout from '../layouts/RootLayout';
import ProtectedRoute from '../components/auth/ProtectedRoute';

// Lazy-loaded page components for fast initial load and optimized code splitting
const HomePage = lazy(() => import('../pages/HomePage'));
const OwnerLoginPage = lazy(() => import('../pages/OwnerLoginPage'));
const CustomerLoginPage = lazy(() => import('../pages/CustomerLoginPage'));
const CustomerRegisterPage = lazy(() => import('../pages/CustomerRegisterPage'));
const AdminDashboardPage = lazy(() => import('../pages/admin/AdminDashboardPage'));
const InventoryDashboardPage = lazy(() => import('../pages/admin/InventoryDashboardPage'));
const PosBillingPage = lazy(() => import('../pages/admin/PosBillingPage'));
const CreditLedgerPage = lazy(() => import('../pages/admin/CreditLedgerPage'));
const SupplierManagementPage = lazy(() => import('../pages/admin/SupplierManagementPage'));
const PurchaseInwardPage = lazy(() => import('../pages/admin/PurchaseInwardPage'));
const ExpenseManagementPage = lazy(() => import('../pages/admin/ExpenseManagementPage'));
const CashbookPage = lazy(() => import('../pages/admin/CashbookPage'));
const DailyClosingPage = lazy(() => import('../pages/admin/DailyClosingPage'));
const ReportsPage = lazy(() => import('../pages/admin/ReportsPage'));
const CustomerDashboardPage = lazy(() => import('../pages/customer/CustomerDashboardPage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));

function PageLoader() {
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-8">
      <div className="w-8 h-8 border-2 border-emerald-700 border-t-transparent rounded-full animate-spin mb-3"></div>
      <p className="text-xs font-semibold text-slate-500 tracking-wider">लोड होत आहे... / Loading...</p>
    </div>
  );
}

const lazyWrap = (Component) => (
  <Suspense fallback={<PageLoader />}>
    <Component />
  </Suspense>
);

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      {
        index: true,
        element: lazyWrap(HomePage),
      },
      {
        path: 'owner/login',
        element: lazyWrap(OwnerLoginPage),
      },
      {
        path: 'customer/login',
        element: lazyWrap(CustomerLoginPage),
      },
      {
        path: 'customer/register',
        element: lazyWrap(CustomerRegisterPage),
      },
      {
        path: 'admin/dashboard',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER', 'CASHIER']} redirectTo="/owner/login">
            {lazyWrap(AdminDashboardPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/inventory',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER', 'CASHIER']} redirectTo="/owner/login">
            {lazyWrap(InventoryDashboardPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/pos',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER', 'CASHIER']} redirectTo="/owner/login">
            {lazyWrap(PosBillingPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/credit',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER', 'CASHIER']} redirectTo="/owner/login">
            {lazyWrap(CreditLedgerPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/suppliers',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']} redirectTo="/owner/login">
            {lazyWrap(SupplierManagementPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/purchases',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']} redirectTo="/owner/login">
            {lazyWrap(PurchaseInwardPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/expenses',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER', 'CASHIER']} redirectTo="/owner/login">
            {lazyWrap(ExpenseManagementPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/cashbook',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER', 'CASHIER']} redirectTo="/owner/login">
            {lazyWrap(CashbookPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/daily-closing',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']} redirectTo="/owner/login">
            {lazyWrap(DailyClosingPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'admin/reports',
        element: (
          <ProtectedRoute allowedRoles={['OWNER', 'MANAGER']} redirectTo="/owner/login">
            {lazyWrap(ReportsPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: 'customer/dashboard',
        element: (
          <ProtectedRoute allowedRoles={['CUSTOMER']} redirectTo="/customer/login">
            {lazyWrap(CustomerDashboardPage)}
          </ProtectedRoute>
        ),
      },
      {
        path: '*',
        element: lazyWrap(NotFoundPage),
      },
    ],
  },
]);
