import { useState } from "react";
import { UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

/** Decorative beside the person's name, with a stable footprint even if the photo is unavailable. */
export function ProfilePhoto({
  src,
  className,
  alt = "",
}: {
  src?: string | null;
  className?: string;
  alt?: string;
}) {
  const [failed, setFailed] = useState<string>();
  return (
    <span
      className={cn(
        "inline-grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-lav-2 text-violet-brand",
        className,
      )}
    >
      {src && failed !== src ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full min-h-0 min-w-0 object-cover"
          onError={() => setFailed(src)}
        />
      ) : (
        <UserRound aria-hidden="true" className="size-[54%]" strokeWidth={1.8} />
      )}
    </span>
  );
}
