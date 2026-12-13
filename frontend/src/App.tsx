import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthenticateWithRedirectCallback } from "@clerk/react";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import { DashboardLayout } from "@/components/shell";
import { About, Explore, Landing, PropertyPage } from "@/pages/Public";
import { AppGate, PaymentCancel, PaymentSuccess, SignInPage, SignUpPage } from "@/pages/Auth";
import { FoodPage, MyStay, SmartMatch, StudentHome, WalletPage, WishlistPage } from "@/pages/Student";
import { OwnerPayments, OwnerProperties, OwnerPropertyDetail } from "@/pages/Owner";
import { OwnerOverview, OwnerProfilePage, PropertyWizard } from "@/pages/OwnerPro";
import { RoommatesPage } from "@/pages/Roommates";
import { AdminHome, Messages, ProfilePage, SettingsPage } from "@/pages/Shared";

// One <Route> per page; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/property/:id" element={<PropertyPage />} />
        <Route path="/about" element={<About />} />
        <Route path="/food" element={<Navigate to="/student/food" replace />} />
        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />
        <Route path="/app" element={<AppGate />} />
        {/* OAuth / SSO redirect handler — Clerk bounces back here after Google login */}
        <Route path="/sso-callback" element={<AuthenticateWithRedirectCallback />} />
        <Route path="/payment/success" element={<PaymentSuccess />} />
        <Route path="/payment/cancel" element={<PaymentCancel />} />

        <Route element={<DashboardLayout allow={["student"]} />}>
          <Route path="/student" element={<StudentHome />} />
          <Route path="/student/stay" element={<MyStay />} />
          <Route path="/student/smart-match" element={<SmartMatch />} />
          <Route path="/student/roommates" element={<RoommatesPage />} />
          <Route path="/student/food" element={<FoodPage />} />
          <Route path="/student/wallet" element={<WalletPage />} />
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
        </Route>
        <Route element={<DashboardLayout allow={["admin"]} />}>
          <Route path="/admin" element={<AdminHome />} />
        </Route>
        <Route element={<DashboardLayout />}>
          <Route path="/messages" element={<Messages />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster richColors />
    </ClerkAuthProvider>
  );
}
