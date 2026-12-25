import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Payment, Stay } from "@/lib/types";
import { Ledger, Directory, Receipt } from "./ResidentActions";
import { ChargeMark, FilePicker, MethodMark } from "./FinanceTools";
import { ActivityHighlights } from "./NotificationBell";
import { OwnerPaymentsDashboard } from "./OwnerPaymentsDashboard";

const payment:Payment = {
  id:"p1", property_id:"h1", property_name:"Test residence", student_id:"t1", owner_id:"o1",
  student_name:"Test tenant", stay_id:"s1", type:"electricity", description:"Meter",
  amount:550, due_date:"2026-12-25", paid_date:null, status:"pending", method:null,
  transaction_id:null, rent_month:"", created_at:null,
};

function render(child:ReactNode) {
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  client.setQueryData(["notifications"],{unread:1,items:[{
    id:"x",title:"Verify payment",body:"Review now",tone:"info",read:false,
    link:"/owner/properties/h1?tab=payments&payment=p1",
  }]});
  client.setQueryData(["accounts","h1"],[{id:"1",kind:"bank",label:"Savings",number:"•••• 1234",primary:true}]);
  const html=renderToStaticMarkup(<MemoryRouter><QueryClientProvider client={client}>{child}</QueryClientProvider></MemoryRouter>);
  client.clear();
  return html;
}

describe("Owner and tenant payment states",()=>{
  it("separates signed review from outstanding charges",()=>{
    const html=render(<Ledger pays={[{...payment,review_pending:true,review_method:"upi"}]}/>);
    expect(html).toContain("Review &amp; sign");
    expect(html).toContain("Electricity");
    expect(html).toContain("UPI");
    expect(html).not.toContain("Send reminder");
    expect(html).not.toContain("Collect cash");
  });
  it("distinguishes a missing receipt from payment due",()=>{
    const p:Payment={...payment,status:"paid",manual:true};
    expect(render(<Receipt p={p}/>)).toContain("Receipt pending");
    expect(render(<Receipt p={p} owner/>)).toContain("Upload receipt");
    expect(render(<Receipt p={{...p,receipt_file:"f"}}/>)).not.toContain("pending");
  });
  it("shows the correct category, method and upload options",()=>{
    const html=render(<><ChargeMark type="mess"/><MethodMark method="bank"/>
      <FilePicker label="Proof" file={null} onChange={()=>{}}/></>);
    for(const text of ["Meals","Bank transfer","Choose file","Camera","environment"])expect(html).toContain(text);
  });
  it("scopes new activity to the requested property",()=>{
    expect(render(<ActivityHighlights propertyId="h1"/>)).toContain("Verify payment");
    expect(render(<ActivityHighlights propertyId="h2"/>)).toBe("");
  });
  it("renders the collection overview and resident cards",()=>{
    const html=render(<OwnerPaymentsDashboard propertyId="h1" pays={[payment]}/>);
    expect(html).toContain("•••• 1234");
    expect(html).toContain("₹550");
    expect(html).toContain("Send reminder");
    const tenant={...payment,room_number:"201",bed:1,rent_amount:5000,pending_dues:1,status:"active"} as unknown as Stay;
    const cards=render(<Directory tenants={[tenant]} pays={[payment]} bookings={[]} reports={[]}/>);
    expect(cards).toContain("View profile");
    expect(cards).toContain("1 due");
  });
});
