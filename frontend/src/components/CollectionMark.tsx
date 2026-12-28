import { useState } from "react";
import { Landmark, QrCode, Smartphone } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

// Local brand assets avoid sharing account identifiers with a remote image service.
// Bank symbols from github.com/praveenpuglia/indian-banks (3f23351ce2262900e645d5ba6e9eee052847ce01).
// UPI wordmark from commons.wikimedia.org/wiki/File:UPI_logo.svg. Marks identify their respective owners.
const icons = import.meta.glob<string>("../assets/collection/*.svg", {
  eager: true, query: "?url&no-inline", import: "default",
});

type Method = { kind: "bank" | "upi" | "qr"; ifsc?: string; qr?: string; label?: string };
const banks: Record<string, string> =
{
  "AIRP": "Airtel Payments Bank",
  "AUBL": "AU Small Finance Bank Limited",
  "BARB": "Bank of Baroda",
  "BDBL": "Bandhan Bank",
  "BKID": "Bank of India",
  "CBIN": "Central Bank of India",
  "CITI": "Citibank",
  "CIUB": "City Union Bank",
  "CLBL": "Capital Small Finance Bank",
  "CNRB": "Canara Bank",
  "CSBK": "CSB Bank Limited",
  "DBSS": "DBS Bank India",
  "DCBL": "DCB Bank Limited",
  "DLXB": "Dhanalakshmi Bank",
  "ESFB": "Equitas Small Finance Bank",
  "ESMF": "ESAF Small Finance Bank",
  "FDRL": "Federal Bank",
  "FINO": "FINO Payments Bank",
  "HDFC": "HDFC Bank",
  "HSBC": "HSBC",
  "IBKL": "IDBI Bank",
  "ICIC": "ICICI Bank Limited",
  "IDFB": "IDFC First Bank Limited",
  "IDIB": "Indian Bank",
  "INDB": "IndusInd Bank",
  "IOBA": "Indian Overseas Bank",
  "IPOS": "India Post Payments Bank",
  "JAKA": "Jammu and Kashmir Bank",
  "JIOP": "Jio Payments Bank",
  "JSFB": "Jana Small Finance Bank",
  "KARB": "Karnataka Bank Limited",
  "KKBK": "Kotak Mahindra Bank Limited",
  "KVBL": "Karur Vysya Bank",
  "MAHB": "Bank of Maharashtra",
  "NESF": "slice Small Finance Bank",
  "PSIB": "Punjab and Sind Bank",
  "PUNB": "Punjab National Bank",
  "PYTM": "Paytm Payments Bank",
  "RATN": "RBL Bank Limited",
  "SBIN": "State Bank of India",
  "SCBL": "Standard Chartered Bank",
  "SIBL": "South Indian Bank",
  "SURY": "Suryoday Small Finance Bank",
  "TMBL": "Tamilnad Mercantile Bank Limited",
  "UBIN": "Union Bank of India",
  "UCBA": "UCO Bank",
  "UJVN": "Ujjivan Small Finance Bank Ltd",
  "UTIB": "Axis Bank",
  "UTKS": "Utkarsh Small Finance Bank",
  "YESB": "Yes Bank"
};

function prefix(ifsc?:string) {
  const code=ifsc?.trim().toUpperCase()??"";
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)?code.slice(0,4):"";
}

export function bankName(ifsc?:string) {
  return banks[prefix(ifsc)] ?? "";
}

export function qrSource(qr:string) {
  const type=qr.startsWith("/9j/")?"jpeg":"png";
  return "data:image/"+type+";base64,"+qr;
}

export function CollectionMark({account,compact=false,expand=false}: {
  account:Method; compact?:boolean; expand?:boolean;
}) {
  const [failed,setFailed]=useState("");
  const [open,setOpen]=useState(false);
  const {kind,ifsc,qr,label}=account;
  const key=kind==="bank"?prefix(ifsc).toLowerCase():kind;
  const source=kind==="qr"?(qr?qrSource(qr):""):icons["../assets/collection/"+key+".svg"];
  const title=kind==="bank"?bankName(ifsc)||"Bank account":kind==="upi"?"UPI":"Payment QR code";
  const Fallback=kind==="bank"?Landmark:kind==="qr"?QrCode:Smartphone;
  const tile="inline-flex shrink-0 items-center justify-center rounded-lg bg-white text-[#1765c0] "+
    (compact?"size-10":"size-12 border border-line");
  if (!source||source===failed) {
    return <span role="img" aria-label={title} className={tile}><Fallback size={21}/></span>;
  }
  const mark=<img src={source} alt={title} onError={()=>setFailed(source)}
    className={"size-full rounded-lg bg-white dark:bg-white object-contain "+(kind==="bank"?"p-2":"p-1")}/>;
  if (kind!=="qr"||!expand) return <span className={tile}>{mark}</span>;
  return <>
    <button type="button" aria-label={"Enlarge QR code for "+label} title="Enlarge QR code"
      className={tile+" cursor-zoom-in"} onClick={()=>setOpen(true)}>{mark}</button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] overflow-auto rounded-lg p-6">
        <DialogTitle className="break-words pr-6 text-base font-semibold">{label}</DialogTitle>
        {open&&<img className="mx-auto max-h-[65dvh] w-full rounded-lg bg-white dark:bg-white object-contain p-3"
          src={source} alt="Full payment QR code"/>}
      </DialogContent>
    </Dialog>
  </>;
}
