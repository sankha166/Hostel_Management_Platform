import { PhotoSettings } from "@/components/PhotoSettings";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { StudentProfile } from "@/components/StudentProfile";
import { SignatureSettings } from "@/components/PaymentSignature";
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { PenLine, Bell, ChevronRight, Lock, Palette, User } from "lucide-react";
import { apiPatch, errMsg } from "@/lib/api";
import type { Payment, Profile } from "@/lib/types";
import { PageHeader } from "@/components/shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/useMe";

const input = "w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-brand";

type Field = [keyof Profile, string, string?];
export function ProfilePage() {
  const { data } = useMe();
  const p = data?.profile;
  const [f, setF] = useState<Partial<Profile>>({});
  const v = (k: keyof Profile) => String(f[k] ?? p?.[k] ?? "");
  const save = useMutation({ mutationFn: () => apiPatch<Profile>("/me", f), onSuccess: () => { toast.success("Profile saved"); setF({}); queryClient.invalidateQueries({ queryKey: ["me"] }); }, onError: (e) => toast.error(errMsg(e)) });
  if (!p) return null;
  if (p.role==="student")return <StudentProfile key={p.user_id} profile={p}/>;
  const groups: Record<string, Field[]> = p.role === "owner" ? { Payout: [["upi_id", "UPI ID for payouts"]] } : {
    Personal: [["full_name", "Full Name"], ["phone", "Phone Number"], ["city", "City"]],
    Business: [["business_name", "Business Name"], ["business_address", "Address"], ["upi_id", "UPI ID for payouts"]]
  };
  return (
    <div>
      <div className="grad-violet mb-5 flex flex-wrap items-center gap-4 rounded-2xl p-6 text-white" data-testid="profile-banner">
        <ProfilePhoto src={p.avatar_url} className="size-20 ring-4 ring-white/40"/>
        <div><p className="text-2xl font-extrabold" data-testid="profile-name">{p.full_name}</p><p className="text-sm capitalize text-white/75">{p.role === "owner" ? "Property Owner" : p.role}</p><p className="text-sm text-white/75">{p.email}</p></div>
      </div>
      {p.role==="owner"&&<div className="card-soft mb-5 flex flex-wrap items-center justify-between gap-3 p-5"><div><h2 className="font-semibold text-ink">Host profile & verification</h2><p className="mt-1 text-sm text-ink-2">Manage personal and host identity details in your verified owner profile.</p></div><Link to="/owner/profile" className="btn-pill">Open owner profile <ChevronRight className="h-4 w-4"/></Link></div>}
      <Tabs defaultValue={Object.keys(groups)[0]}>
        <TabsList variant="line" className="mb-4 w-full justify-start overflow-x-auto">{Object.keys(groups).map((g) => <TabsTrigger key={g} value={g} data-testid={`profile-tab-${g.toLowerCase()}`}>{g}</TabsTrigger>)}</TabsList>
        {Object.entries(groups).map(([g, fields]) => (
          <TabsContent key={g} value={g}><div className="card-soft grid gap-4 p-5 sm:grid-cols-2">{fields.map(([k, label, type]) => (
            <label key={k} className="text-xs font-semibold text-ink-2">{label}<input type={type ?? "text"} value={v(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${input} mt-1`} data-testid={`profile-${k}-input`} /></label>))}
            <button onClick={() => save.mutate()} disabled={save.isPending || Object.keys(f).length === 0} className="btn-pill sm:col-span-2" data-testid="profile-save-button">{save.isPending ? "Saving…" : "Save Changes"}</button></div></TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

export function SettingsPage() {
  const {data}=useMe();
  const navigate=useNavigate();
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [notif, setNotif] = useState(() => localStorage.getItem("rn_notif") !== "off");
  const [dark, setDark] = useState(() => localStorage.getItem("rn_appearance") === "dark");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("rn_appearance", dark ? "dark" : "light");
  }, [dark]);
  const rows = [
    { i: <User className="h-5 w-5" />, t: "Account", d: "Edit your profile and contact details", a: () => navigate(data?.profile.role==="owner"?"/owner/profile":"/profile"), id: "account" },
    ...(data?.profile.role==="owner" ? [{
      i: <PenLine className="h-5 w-5" />, t: "Payment signature", id: "payment-signature",
      d: "Save or manage your signature for payment approvals", a: () => setSignatureOpen(true),
    }] : []),
    { i: <Bell className="h-5 w-5" />, t: "Notifications", d: notif ? "Dashboard highlights and unread badges are on for this device" : "Highlights are off. Open the bell to see your inbox.", a: () => { const n = !notif; setNotif(n); localStorage.setItem("rn_notif", n ? "on" : "off"); window.dispatchEvent(new Event("rn-alerts")); toast.success(`Activity highlights ${n ? "enabled" : "disabled"}`); }, id: "notifications" },
    { i: <Palette className="h-5 w-5" />, t: "Appearance", d: dark ? "Dark theme" : "Light theme", a: () => setDark((current) => !current), id: "appearance" },
    { i: <Lock className="h-5 w-5" />, t: "Privacy & Security", d: "Password changes and resets are not available yet", a: () => toast.info("Password changes and resets are not available yet"), id: "privacy" },
  ];
  return (
    <div>
      <PageHeader title="Settings" />
      {data && <PhotoSettings profile={data.profile}/>}
      {signatureOpen&&<SignatureSettings close={()=>setSignatureOpen(false)}/>}
      <div className="card-soft overflow-hidden rounded-lg divide-y divide-line">{rows.map((r) => (
        <button key={r.id} onClick={r.a} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-lav-3" data-testid={`settings-${r.id}`}>
          <span className="text-violet-brand">{r.i}</span><div className="flex-1"><p className="font-bold text-ink">{r.t}</p><p className="text-xs text-ink-2">{r.d}</p></div><ChevronRight className="h-4 w-4 text-ink-2" />
        </button>))}</div>
    </div>
  );
}
