import React from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { connect } from 'react-redux';

import PrivateRoute from './routes/PrivateRoute';
import Login from './containers/Login/Login';
import AllowToAccessApp from './containers/AllowToAccessApp/AllowToAccessApp';
import AuthChecker from './utils/AuthChecker';
import QaBanner from './components/QaBanner/QaBanner';
import { Session } from './models';

import './App.scss';
import EditTask from './containers/EditTask/EditTask';
import Settings from './containers/Settings/Settings';
import TripNumbering from './containers/Settings/TripNumbering';
import Announcements from './components/Announcements/Announcements';
import AdminPosts from './containers/AdminPosts/AdminPosts';
import PopupAds from './containers/Settings/PopupAds';
import CompanyNotes from './containers/Settings/CompanyNotes';
import StaffPermissions from './containers/Settings/StaffPermissions';
import CustomerPrices from './containers/Settings/CustomerPrices';
import { CircularProgress } from '@mui/material';
import { useStaffAccess } from './utils/useStaffAccess';
import { canOpen } from './constants/staffPermissions';

import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import RatingsPage from './containers/RatingsPage/RatingsPage';
import Balances from './containers/Balances/Balances';
import Inventory from './containers/Inventory/Inventory';
import AddInventory from './containers/Inventory/AddInventory';
import EditInventory from './containers/Inventory/EditInventory';
import WarehouseInventory from './containers/WarehouseInventory/WarehouseInventory';
import ReturnedPayments from './containers/ReturnedPayments/ReturnedPayments';
import { ClientsView } from './containers/ClientsView/ClientsView';
import LoyaltyCustomers from './containers/Loyalty/LoyaltyCustomers';
import LoyaltyLevels from './containers/Loyalty/LoyaltyLevels';
import LoyaltyPromotions from './containers/Loyalty/LoyaltyPromotions';
import LoyaltyReferrals from './containers/Loyalty/LoyaltyReferrals';
import LoyaltyReferralReport from './containers/Loyalty/LoyaltyReferralReport';
import LoyaltyGifts from './containers/Loyalty/LoyaltyGifts';
import SpecialPriceCustomers from './containers/SpecialPriceCustomers/SpecialPriceCustomers';
import UserDetails from './containers/UserDetails/UserDetails';
import MonthReport from './containers/MonthReport/MonthReport';
import OdoExport from './containers/OdoExport/OdoExport';
import DeletedStatements from './containers/DeletedStatements/DeletedStatements';
import Marketing from './containers/Marketing/Marketing';
import Analytics from './containers/Analytics/Analytics';
import AccountingLayout from './containers/Accounting/AccountingLayout';
import AccountingDashboard from './containers/Accounting/Dashboard';
import JournalEntries from './containers/Accounting/JournalEntries';
import EntryForm from './containers/Accounting/EntryForm';
import EntryDetail from './containers/Accounting/EntryDetail';
import ChartOfAccounts from './containers/Accounting/ChartOfAccounts';
import AccountLedger from './containers/Accounting/AccountLedger';
import TrialBalance from './containers/Accounting/TrialBalance';
import DailyRates from './containers/Accounting/DailyRates';
import AccountingSettings from './containers/Accounting/AccountingSettings';
import AccountingAuditLog from './containers/Accounting/AuditLog';
import { BillsList, BillDetail } from './containers/Accounting/Bills';
import BillForm from './containers/Accounting/BillForm';
import { VendorsList, VendorStatement } from './containers/Accounting/Vendors';
import { CustomerInvoicePage, CustomerInvoicesList, CustomerPage, CustomersList } from './containers/Accounting/Customers';
import { PaymentsList, PaymentForm, ReceiptForm } from './containers/Accounting/Payments';
import { VendorServiceForm } from './containers/Accounting/VendorServices';
import BatchPaymentTrial from './containers/Accounting/BatchPaymentTrial';
import QuickExpenses from './containers/Accounting/QuickExpenses';
import OfficeExpensesReview from './containers/Accounting/OfficeExpensesReview';
import TripCosts from './containers/Accounting/TripCosts';
import Treasury from './containers/Accounting/Treasury';
import AccountingAssets from './containers/Accounting/Assets';
import AccountingEmployees from './containers/Accounting/Employees';
import FinancialAnalysis from './containers/Accounting/FinancialAnalysis';
import FinancialOperations from './containers/Accounting/FinancialOperations';
import { Equity as AccountingEquity, Netting as AccountingNetting } from './containers/Accounting/EquityAndNetting';
import BankReconciliation from './containers/Accounting/BankReconciliation';
import PurchaseReconciliation from './containers/Accounting/PurchaseReconciliation';
import UnidentifiedLines from './containers/Accounting/UnidentifiedLines';
import AccountingMigration from './containers/Accounting/Migration';
import AccountingGuide from './containers/Accounting/Guide';
import AccountingSuspense from './containers/Accounting/Suspense';
import AccountingReports from './containers/Accounting/Reports';
import ReviewQueue from './containers/Accounting/ReviewQueue';
import HistoricalCash from './containers/Accounting/HistoricalCash';
import DailyWork from './containers/Accounting/DailyWork';
import AccountingExceptions from './containers/Accounting/Exceptions';
import AccountingClosing from './containers/Accounting/Closing';
import AccountingVoucher from './containers/Accounting/Voucher';
import AccountingOdooExport from './containers/Accounting/OdooExport';
import AccountingAlipay from './containers/Accounting/Alipay';
import AccountingStartWizard from './containers/Accounting/StartWizard';
import AccountingAccessControl from './containers/Accounting/AccessControl';
import AccountingBackups from './containers/Accounting/Backups';

const Home = React.lazy(() => import('./containers/Home/Home'));
const EmployeeHomePage = React.lazy(() => import('./containers/Goals/EmployeeGoals'));
const Goals = React.lazy(() => import('./containers/Goals/Goals'));
const CustomerAnalytics = React.lazy(() => import('./containers/CustomerAnalytics/CustomerAnalytics'));
const MyFollowups = React.lazy(() => import('./containers/Followups/MyFollowups'));
const FollowupsManager = React.lazy(() => import('./containers/Followups/FollowupsManager'));
// HR (owner 2026-12-19)
const MyAttendance = React.lazy(() => import('./containers/HR/MyAttendance'));
const HrAdmin = React.lazy(() => import('./containers/HR/HrAdmin'));
const ShipmentImport = React.lazy(() => import('./containers/ShipmentImport/ShipmentImport'));
const AddInvoice = React.lazy(() => import('./containers/AddInvoice/AddInvoice'));
const UnsureOrder = React.lazy(() => import('./containers/UnsureOrder/UnsureOrder'));
const Invoices = React.lazy(() => import('./containers/Invoices/Invoices'));
const OfficeExpenses = React.lazy(() => import('./containers/OfficeExpenses/OfficeExpenses'));
const Shippings = React.lazy(() => import('./containers/Shippings/Shippings'));
const Activities = React.lazy(() => import('./containers/Activities/Activities'));
const EditInvoice = React.lazy(() => import('./containers/EditInvoice/EditInvoice'));
// X-Tracking page plus the order control tab (XTrackingPage itself is unchanged)
const XTrackingPage = React.lazy(() => import('./containers/XTrackingPage/XTrackingHub'));
const MyTasks = React.lazy(() => import('./containers/MyTasks/MyTasks'));
const CreateTask = React.lazy(() => import('./containers/CreateTask/CreateTask'));
const IssuedInvoices = React.lazy(() => import('./containers/IssuedInvoices/IssuedInvoices'));

type MyProps = {
  session: Session
}

const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_ANALYTICS_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: "exios-admin-frontend",
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGE_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
  measurementId: process.env.REACT_APP_FIREBASE_MEASUREMENT_ID
};

// The accounting section: every page checks the person's own accounting permissions (the owner
// grants them), so staff reach it too and see only what they were given
const accountingRoutes = (
  <Route path='/accounting' element={<AccountingLayout />}>
    <Route index element={<AccountingDashboard />} />
    <Route path='entries' element={<JournalEntries />} />
    <Route path='entries/new' element={<EntryForm />} />
    <Route path='entries/:id' element={<EntryDetail />} />
    <Route path='accounts' element={<ChartOfAccounts />} />
    <Route path='accounts/:id' element={<AccountLedger />} />
    <Route path='trial-balance' element={<TrialBalance />} />
    <Route path='rates' element={<DailyRates />} />
    <Route path='settings' element={<AccountingSettings />} />
    <Route path='audit' element={<AccountingAuditLog />} />
    <Route path='bills' element={<BillsList />} />
    <Route path='bills/new' element={<BillForm />} />
    <Route path='bills/:id' element={<BillDetail />} />
    <Route path='bills/:id/edit' element={<BillForm />} />
    <Route path='customers' element={<CustomersList />} />
    <Route path='customers/:id' element={<CustomerPage />} />
    <Route path='customer-invoices' element={<CustomerInvoicesList />} />
    <Route path='customer-invoices/:id' element={<CustomerInvoicePage />} />
    <Route path='receivables' element={<Navigate to='/accounting/reports?tab=receivables' replace />} />
    <Route path='vendors' element={<VendorsList />} />
    <Route path='vendors/:id' element={<VendorStatement />} />
    <Route path='payments' element={<PaymentsList />} />
    <Route path='payments/new' element={<PaymentForm />} />
    <Route path='payments/batch-trial' element={<BatchPaymentTrial />} />
    <Route path='receipts/new' element={<ReceiptForm />} />
    <Route path='vendor-services/new' element={<VendorServiceForm />} />
    <Route path='expenses' element={<QuickExpenses />} />
    <Route path='office-expenses' element={<OfficeExpensesReview />} />
    <Route path='trips' element={<TripCosts />} />
    <Route path='treasury' element={<Treasury />} />
    <Route path='bank' element={<BankReconciliation />} />
    <Route path='purchase-reconciliation' element={<PurchaseReconciliation />} />
    <Route path='unidentified' element={<UnidentifiedLines />} />
    <Route path='employees' element={<AccountingEmployees />} />
    <Route path='assets' element={<AccountingAssets />} />
    <Route path='equity' element={<AccountingEquity />} />
    <Route path='netting' element={<AccountingNetting />} />
    <Route path='migration' element={<AccountingMigration />} />
    <Route path='guide' element={<AccountingGuide />} />
    <Route path='suspense' element={<AccountingSuspense />} />
    <Route path='reports' element={<AccountingReports />} />
    <Route path='financial-analysis' element={<FinancialAnalysis />} />
    <Route path='financial-operations' element={<FinancialOperations />} />
    <Route path='review' element={<ReviewQueue />} />
    <Route path='historical-cash' element={<HistoricalCash />} />
    <Route path='daily-work' element={<DailyWork />} />
    <Route path='exceptions' element={<AccountingExceptions />} />
    <Route path='closing' element={<AccountingClosing />} />
    <Route path='vouchers/:entryId' element={<AccountingVoucher />} />
    <Route path='odoo' element={<AccountingOdooExport />} />
    <Route path='alipay' element={<AccountingAlipay />} />
    <Route path='start' element={<AccountingStartWizard />} />
    <Route path='access' element={<AccountingAccessControl />} />
    <Route path='backups' element={<AccountingBackups />} />
  </Route>
);

const getRoutesByRole = (roles: any) => {
  if (roles?.isEmployee) {
    return <>
      <Route path='/' element={<EmployeeHomePage />} />
      <Route path='/xtracking' element={<XTrackingPage />} />
      <Route path='/unsureOrder/add' element={<UnsureOrder />} />
      <Route path='/invoice/add' element={<AddInvoice />} />
      <Route path='/invoice/:id/edit' element={<EditInvoice />} />
      <Route path='/expenses' element={<OfficeExpenses />} />
      <Route path='/attendance' element={<MyAttendance />} />
      <Route path='/mytasks' element={<MyTasks />} />
      <Route path='/task/add' element={<CreateTask />} />
      <Route path='/task/:id/edit' element={<EditTask />} />
      {(roles?.isAccountant || roles?.isAdmin) && <>
        <Route path='/settings' element={<Settings />} />
        <Route path='/settings/pricing' element={<Navigate to='/settings/customer-prices' replace />} />
        <Route path='/settings/customer-prices' element={<CustomerPrices />} />
        <Route path='/settings/announcements' element={<Announcements />} />
        <Route path='/settings/posts' element={<AdminPosts />} />
        <Route path='/settings/popup-ads' element={<PopupAds />} />
        {roles?.isAdmin && <Route path='/settings/trip-numbering' element={<TripNumbering />} />}
        {roles?.isAdmin && <Route path='/settings/permissions' element={<StaffPermissions />} />}
      </>}
      {accountingRoutes}
      <Route path='/balances' element={<Balances />} />
      <Route path='/clients' element={<ClientsView />} />
      <Route path='/special-prices' element={<SpecialPriceCustomers />} />
      <Route path='/user/:id' element={<UserDetails />} />
      <Route path='/inventory' element={<Inventory />} />
      <Route path='/inventory/add' element={<AddInventory />} />
      <Route path='/inventory/:id/edit' element={<EditInventory />} />
      <Route path='/mangage' element={<WarehouseInventory />} />
      <Route path='/returnedPayments' element={<ReturnedPayments />} />
      <Route path='/reports' element={<MonthReport />} />
    </>
  } else if (roles?.isAdmin) {
    return <>
      <Route path='/' element={<Home />} />
      <Route path='/activities' element={<Activities />} />
      <Route path='/expenses' element={<OfficeExpenses />} />
      <Route path='/invoices' element={<Invoices />} />
      <Route path='/dailyReport' element={<IssuedInvoices />} />
      <Route path='/invoice/add' element={<AddInvoice />} />
      <Route path='/invoice/:id/edit' element={<EditInvoice />} />
      <Route path='/shippings' element={<Shippings />} />
      <Route path='/unsureOrder/add' element={<UnsureOrder />} />
      <Route path='/xtracking' element={<XTrackingPage />} />
      <Route path='/mytasks' element={<MyTasks />} />
      <Route path='/task/add' element={<CreateTask />} />
      <Route path='/task/:id/edit' element={<EditTask />} />
      <Route path='/settings' element={<Settings />} />
      <Route path='/settings/pricing' element={<Navigate to='/settings/customer-prices' replace />} />
        <Route path='/settings/customer-prices' element={<CustomerPrices />} />
      <Route path='/settings/announcements' element={<Announcements />} />
      <Route path='/settings/posts' element={<AdminPosts />} />
      <Route path='/settings/popup-ads' element={<PopupAds />} />
      <Route path='/settings/company-notes' element={<CompanyNotes />} />
      <Route path='/settings/trip-numbering' element={<TripNumbering />} />
      <Route path='/settings/permissions' element={<StaffPermissions />} />
      <Route path='/ratings' element={<RatingsPage />} />
      <Route path='/balances' element={<Balances />} />
      <Route path='/clients' element={<ClientsView />} />
      <Route path='/special-prices' element={<SpecialPriceCustomers />} />
      <Route path='/user/:id' element={<UserDetails />} />
      <Route path='/inventory' element={<Inventory />} />
      <Route path='/inventory/add' element={<AddInventory />} />
      <Route path='/inventory/:id/edit' element={<EditInventory />} />
      <Route path='/mangage' element={<WarehouseInventory />} />
      <Route path='/returnedPayments' element={<ReturnedPayments />} />
      <Route path='/reports' element={<MonthReport />} />
      <Route path='/odo-export' element={<OdoExport />} />
      <Route path='/deleted-payments' element={<DeletedStatements />} />
      <Route path='/marketing' element={<Marketing />} />
      <Route path='/analytics' element={<Analytics />} />
      <Route path='/customer-analytics' element={<CustomerAnalytics />} />
      <Route path='/followups' element={<MyFollowups />} />
      <Route path='/followups/manage' element={<FollowupsManager />} />
      <Route path='/attendance' element={<MyAttendance />} />
      <Route path='/hr' element={<HrAdmin />} />
      <Route path='/shipment-import' element={<ShipmentImport />} />
      <Route path='/shipment-import/log' element={<ShipmentImport log />} />
      <Route path='/shipment-import/:id' element={<ShipmentImport />} />
      <Route path='/goals' element={<Goals />} />
      <Route path='/loyalty' element={<LoyaltyCustomers />} />
      <Route path='/loyalty/levels' element={<LoyaltyLevels />} />
      <Route path='/loyalty/promotions' element={<LoyaltyPromotions />} />
      <Route path='/loyalty/referrals' element={<LoyaltyReferrals />} />
      <Route path='/loyalty/referrals/report' element={<LoyaltyReferralReport />} />
      <Route path='/loyalty/gifts' element={<LoyaltyGifts />} />
      {accountingRoutes}
    </>
  } else if (roles?.isAccountant) {
    return <>
      <Route path='/' element={<Navigate to='/accounting' replace />} />
      <Route path='/attendance' element={<MyAttendance />} />
      {accountingRoutes}
    </>
  }
}

// Every page a staff member can be given (constants/staffPermissions.ts says which permission opens
// which page). The home page and accounting are always there: accounting checks its own permissions.
const STAFF_PAGES: [string, JSX.Element][] = [
  ['/xtracking', <XTrackingPage />],
  ['/invoices', <Invoices />],
  ['/dailyReport', <IssuedInvoices />],
  ['/invoice/add', <AddInvoice />],
  ['/invoice/:id/edit', <EditInvoice />],
  ['/unsureOrder/add', <UnsureOrder />],
  ['/expenses', <OfficeExpenses />],
  ['/mytasks', <MyTasks />],
  ['/task/add', <CreateTask />],
  ['/task/:id/edit', <EditTask />],
  ['/balances', <Balances />],
  ['/clients', <ClientsView />],
  ['/user/:id', <UserDetails />],
  ['/special-prices', <SpecialPriceCustomers />],
  ['/inventory', <Inventory />],
  ['/inventory/add', <AddInventory />],
  ['/inventory/:id/edit', <EditInventory />],
  ['/mangage', <WarehouseInventory />],
  ['/returnedPayments', <ReturnedPayments />],
  ['/reports', <MonthReport />],
  ['/odo-export', <OdoExport />],
  ['/activities', <Activities />],
  ['/ratings', <RatingsPage />],
  ['/marketing', <Marketing />],
  ['/analytics', <Analytics />],
  ['/customer-analytics', <CustomerAnalytics />],
  ['/followups', <MyFollowups />],
  ['/followups/manage', <FollowupsManager />],
  ['/attendance', <MyAttendance />],
  ['/hr', <HrAdmin />],
  ['/shipment-import', <ShipmentImport />],
  ['/shipment-import/log', <ShipmentImport log />],
  ['/shipment-import/:id', <ShipmentImport />],
  ['/goals', <Goals />],
  ['/loyalty', <LoyaltyCustomers />],
  ['/loyalty/levels', <LoyaltyLevels />],
  ['/loyalty/promotions', <LoyaltyPromotions />],
  ['/loyalty/referrals', <LoyaltyReferrals />],
  ['/loyalty/referrals/report', <LoyaltyReferralReport />],
  ['/loyalty/gifts', <LoyaltyGifts />],
  ['/settings', <Settings />],
  ['/settings/pricing', <Navigate to='/settings/customer-prices' replace />],
  ['/settings/customer-prices', <CustomerPrices />],
  ['/settings/announcements', <Announcements />],
  ['/settings/posts', <AdminPosts />],
  ['/settings/popup-ads', <PopupAds />],
];

const getRoutesByPermissions = (permissions: string[]) => <>
  <Route path='/' element={<EmployeeHomePage />} />
  {STAFF_PAGES.filter(([path]) => canOpen(path, permissions)).map(([path, element]) => <Route key={path} path={path} element={element} />)}
  {accountingRoutes}
</>;

const AppRouter = ({ session }: MyProps) => {
  const access = useStaffAccess();
  // A staff member whose permissions were saved sees only those pages; admins, owners and staff
  // nobody has configured yet keep the pages their role gives them
  const routes = access.configured && !access.full
    ? getRoutesByPermissions(access.permissions)
    : getRoutesByRole(session?.account?.roles);

  return (
      <Router>
        <QaBanner />
        <AuthChecker />
        <Routes>
          <Route path='/shouldAllowToAccessApp' element={<AllowToAccessApp session={session} />} />
          <Route path='/login' element={<Login />} />;
          <Route element={<PrivateRoute session={session} />}>
            {access.loading
              // Keep the address while permissions load, so a reload stays on the same page
              ? <Route path='*' element={<div className="flex justify-center p-10"><CircularProgress size={28} /></div>} />
              : <>
                  {routes}
                  <Route path='*' element={<Navigate to='/' />} />
                </>}
          </Route>
        </Routes>
      </Router>
  );
};

class App extends React.Component<MyProps> {

  render() {
    const { session } = this.props;

    // Initialize Firebase
    if (process.env.REACT_APP_ENVIRONMENT !== 'qa') {
      const app = initializeApp(firebaseConfig);
      getAnalytics(app);
    }

    return <AppRouter session={session} />;
  }
}

const mapStateToProps = (state: any) => {  
  return {
    session: state.session,
  };
}

export default connect(mapStateToProps)(App);
