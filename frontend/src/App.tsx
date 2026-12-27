import { ReceiptCheck } from "@/pages/ReceiptCheck";
import { Subscription } from "@/pages/Subscription";
import { Routes, Route, Navigate, useLocation, useNavigate, type Location } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { DashboardLayout } from "@/components/shell";
import { About, Explore, Landing, PropertyPage } from "@/pages/Public";
import { AppGate, PaymentCancel, PaymentSuccess } from "@/pages/Auth";
import { AuthDialog, LoginPage, RegisterPage } from "@/pages/LoginPage";
import { FoodPage, MyStay, SmartMatch, StudentHome, WalletPage, WishlistPage } from "@/pages/Student";
import { OwnerPayments, OwnerProperties, OwnerPropertyDetail } from "@/pages/Owner";
import { OwnerOverview, PropertyWizard } from "@/pages/OwnerPro";
import { OwnerProfilePage } from "@/pages/OwnerProfilePage";
import { RoommatesPage } from "@/pages/Roommates";
import { AdminHome, Messages, ProfilePage, SettingsPage } from "@/pages/Shared";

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
      <Routes location={backgroundLocation ?? location}>
        <Route path="/" element={<Landing />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/property/:id" element={<PropertyPage />} />
        <Route path="/about" element={<About />} />
        <Route path="/food" element={<FoodPage browseOnly />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/demo" element={<Navigate to="/register" state={{ backgroundLocation: { pathname: "/", search: "", hash: "" } }} replace />} />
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
      {backgroundLocation && (
        <Routes>
          <Route path="/login" element={<AuthDialog mode="login" onClose={closeAuthModal} />} />
          <Route path="/register" element={<AuthDialog mode="register" onClose={closeAuthModal} />} />
        </Routes>
      )}
      <Toaster richColors />
    </>
  );
}
