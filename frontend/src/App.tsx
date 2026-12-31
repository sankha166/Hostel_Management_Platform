import { pageModules } from "@/lib/pageModules";
import { lazy, Suspense } from "react";
import { LoadingPage } from "@/components/Loading";
import { Routes, Route, Navigate, useLocation, useNavigate, type Location } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { DashboardLayout } from "@/components/shell";
import { About, Explore, Landing, PropertyPage } from "@/pages/Public";
import { AppGate, PaymentCancel, PaymentSuccess } from "@/pages/Auth";

const AdminHome = lazy(() => pageModules.admin().then((m) => ({ default: m.AdminHome })));
const Messages = lazy(() => pageModules.inbox().then((m) => ({ default: m.Messages })));
const ProfilePage = lazy(() => pageModules.shared().then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => pageModules.shared().then((m) => ({ default: m.SettingsPage })));
const OwnerOverview = lazy(() => pageModules.owner().then((m) => ({ default: m.OwnerOverview })));
const PropertyWizard = lazy(() => pageModules.owner().then((m) => ({ default: m.PropertyWizard })));
const OwnerPayments = lazy(() => pageModules.management().then((m) => ({ default: m.OwnerPayments })));
const OwnerProperties = lazy(() => pageModules.properties().then((m) => ({ default: m.OwnerProperties })));
const OwnerPropertyDetail = lazy(() => pageModules.management().then((m) => ({ default: m.OwnerPropertyDetail })));
const OwnerProfilePage = lazy(() =>
  pageModules.verification().then((m) => ({ default: m.OwnerProfilePage })),
);
const RoommatesPage = lazy(() => pageModules.matches().then((m) => ({ default: m.RoommatesPage })));
const FoodPage = lazy(() => pageModules.student().then((m) => ({ default: m.FoodPage })));
const MyStay = lazy(() => pageModules.student().then((m) => ({ default: m.MyStay })));
const SmartMatch = lazy(() => pageModules.student().then((m) => ({ default: m.SmartMatch })));
const StudentHome = lazy(() => pageModules.student().then((m) => ({ default: m.StudentHome })));
const WalletPage = lazy(() => pageModules.student().then((m) => ({ default: m.WalletPage })));
const WishlistPage = lazy(() => pageModules.student().then((m) => ({ default: m.WishlistPage })));
const Subscription = lazy(() => pageModules.plan().then((m) => ({ default: m.Subscription })));
const ReceiptCheck = lazy(() => import("@/pages/ReceiptCheck").then((m) => ({ default: m.ReceiptCheck })));
const AuthDialog = lazy(() => import("@/pages/LoginPage").then((m) => ({ default: m.AuthDialog })));
const PasswordRecovery = lazy(() => import("@/pages/PasswordRecovery"));
const LoginPage = lazy(() => import("@/pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import("@/pages/LoginPage").then((m) => ({ default: m.RegisterPage })));

// One <Route> per page; BrowserRouter already wraps this in main.tsx.
export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const backgroundLocation = (location.state as { backgroundLocation?: Location } | null)?.backgroundLocation;
  const closeAuthModal = () => {
    if (backgroundLocation) navigate(backgroundLocation, { replace: true });
  };

  return (
    <>
      <Suspense fallback={<LoadingPage label="Opening Residential Nexus" />}>
        <Routes location={backgroundLocation ?? location}>
          <Route path="/" element={<Landing />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/property/:id" element={<PropertyPage />} />
          <Route path="/about" element={<About />} />
          <Route path="/food" element={<FoodPage browseOnly />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<PasswordRecovery />} />
          <Route
            path="/demo"
            element={
              <Navigate
                to="/register"
                state={{ backgroundLocation: { pathname: "/", search: "", hash: "" } }}
                replace
              />
            }
          />
          <Route path="/app" element={<AppGate />} />
          <Route path="/payment/success" element={<PaymentSuccess />} />
          <Route path="/payment/cancel" element={<PaymentCancel />} />

          <Route element={<DashboardLayout allow={["student"]} />}>
            <Route path="/student" element={<StudentHome />} />
            <Route path="/student/stay" element={<MyStay />} />
            <Route path="/student/smart-match" element={<SmartMatch />} />
            <Route path="/student/roommates" element={<RoommatesPage />} />
            <Route path="/student/food" element={<FoodPage />} />
            <Route path="/student/wallet" element={<WalletPage />} />
            <Route path="/student/nexus-plus" element={<Subscription />} />
            <Route path="/student/wishlist" element={<WishlistPage />} />
          </Route>
          <Route element={<DashboardLayout allow={["owner", "admin"]} />}>
            <Route path="/owner" element={<OwnerOverview />} />
            <Route path="/owner/profile" element={<OwnerProfilePage />} />
            <Route path="/owner/properties" element={<OwnerProperties />} />
            <Route path="/owner/properties/new" element={<PropertyWizard />} />
            <Route path="/owner/properties/:id" element={<OwnerPropertyDetail />} />
            <Route path="/owner/properties/:id/edit" element={<PropertyWizard />} />
            <Route path="/owner/payments" element={<OwnerPayments />} />
            <Route path="/owner/billing" element={<Subscription owner />} />
          </Route>
          <Route element={<DashboardLayout allow={["admin"]} />}>
            <Route path="/admin" element={<AdminHome />} />
          </Route>
          <Route element={<DashboardLayout />}>
            <Route path="/receipts/:id" element={<ReceiptCheck />} />
            <Route path="/messages" element={<Messages />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      {backgroundLocation && (
        <Suspense fallback={null}>
          <Routes>
            <Route path="/login" element={<AuthDialog mode="login" onClose={closeAuthModal} />} />
            <Route path="/register" element={<AuthDialog mode="register" onClose={closeAuthModal} />} />
          </Routes>
        </Suspense>
      )}
      <Toaster richColors />
    </>
  );
}
