import { useQuery } from "@tanstack/react-query";
import { ArrowRight, IdCard } from "lucide-react";
import { Link } from "react-router-dom";
import { ApiError, apiGet } from "@/lib/api";

type Info = {
  missing: string[];
  documents: string[];
  ready: boolean;
  completed: number;
  total: number;
  types: Record<string, string>;
  options: Record<string, string[]>;
  choices: Record<string, string[]>;
  required: string[];
};

export function useAdmission(enabled = true) {
  return useQuery({
    queryKey: ["admission"],
    queryFn: async () => {
      const data = await apiGet<Info>("/student/admission");
      if (!data.options || !data.choices) throw new ApiError(404, null);
      return data;
    },
    enabled,
    retry: false,
  });
}
export function ProfileGate({ ready, to = "/student/stay" }: { ready?: boolean; to?: string }) {
  return ready ? (
    <p className="my-2 text-xs leading-5 text-ink-2">
      Continuing shares your admission details, including blood group, guardian contacts and uploaded
      documents, with the hostel owner. Only submit a guardian ID with their permission.
    </p>
  ) : (
    <Link
      to={"/profile?return=" + encodeURIComponent(to)}
      className="my-3 flex items-center gap-3 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-900"
    >
      <IdCard className="shrink-0" size={18} />
      Complete your profile and documents before paying the deposit <ArrowRight size={16} />
    </Link>
  );
}
