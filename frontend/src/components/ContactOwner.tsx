import { useMutation } from "@tanstack/react-query";
import { MessageSquare } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { apiPost, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";

export function ContactOwner({ pid }: { pid: string }) {
  const navigate = useNavigate();
  const open = useMutation({
    mutationFn: () => apiPost<{ id: string }>("/student/properties/" + pid + "/conversation"),
    onSuccess: ({ id }) => {
      queryClient.invalidateQueries({ queryKey: ["convs"] });
      navigate("/messages?c=" + id);
    },
    onError: (e) => toast.error(errMsg(e, "Couldn’t reach the hostel owner")),
  });
  return (
    <button
      className="btn-outline !px-3 !py-2 text-sm"
      disabled={open.isPending}
      onClick={() => open.mutate()}
    >
      <MessageSquare size={16} />
      {open.isPending ? "Opening…" : "Message owner"}
    </button>
  );
}
