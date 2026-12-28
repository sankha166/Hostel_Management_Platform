import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiDelete, apiFileBlob, apiUpload, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import type { MeResponse, Profile } from "@/lib/types";
import { ProfilePhoto } from "./ProfilePhoto";

export function PhotoSettings({ profile }: { profile: Profile }) {
  const input = useRef<HTMLInputElement>(null);
  const shared = profile.avatar_url?.startsWith("/api/avatars/") || profile.avatar_url?.startsWith("https://");
  const ownPortrait =
    profile.avatar_url?.startsWith("/api/student/admission/photo") ||
    profile.avatar_url?.startsWith("/api/files/");
  const save = useMutation({
    mutationFn: async (photo: File | "portrait" | null) => {
      if (!photo) return apiDelete<MeResponse>("/me/avatar");
      const file =
        photo === "portrait"
          ? new File([await apiFileBlob(profile.avatar_url.slice(4))], "portrait.jpg", { type: "image/jpeg" })
          : photo;
      return apiUpload<MeResponse>("/me/avatar", file);
    },
    onSuccess: (account, file) => {
      queryClient.setQueryData(["me"], account);
      toast.success(file ? "Profile photo updated" : "Shared photo removed");
    },
    onError: (error) => toast.error(errMsg(error, "Couldn’t update your profile photo")),
  });
  return (
    <section className="card-soft mb-4 flex flex-wrap items-center gap-4 p-5">
      <ProfilePhoto src={profile.avatar_url} className="size-14" />
      <div className="min-w-0 flex-1 basis-52">
        <h2 className="font-semibold">Profile photo</h2>
        <p className="mt-1 text-xs leading-5 text-ink-2">
          {shared
            ? "Shown to your contacts in chats, bookings and roommate matches."
            : ownPortrait
              ? "Your verification photo is separate. Share a copy or choose another photo for chats, bookings and roommate matches."
              : "Choose a photo for chats, bookings and roommate matches."}{" "}
          JPG, PNG or WebP up to 5 MB.
        </p>
      </div>
      <input
        ref={input}
        hidden
        type="file"
        aria-label="Profile photo"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (file.size > 5 * 1024 * 1024) return toast.error("Choose a photo up to 5 MB");
          save.mutate(file);
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        {ownPortrait && (
          <button
            className="text-sm font-medium text-violet-brand"
            disabled={save.isPending}
            onClick={() => save.mutate("portrait")}
          >
            Share this photo
          </button>
        )}
        {shared && (
          <button className="text-sm text-ink-2" disabled={save.isPending} onClick={() => save.mutate(null)}>
            Remove
          </button>
        )}
        <button className="btn-outline text-sm" disabled={save.isPending} onClick={() => input.current?.click()}>
          {save.isPending ? "Saving…" : shared ? "Change photo" : "Choose photo"}
        </button>
      </div>
    </section>
  );
}
