import { useState, type ComponentPropsWithoutRef } from "react";
import { photoSources } from "@/lib/propertyMedia";

type Props = Omit<ComponentPropsWithoutRef<"img">, "src" | "srcSet"> & {
  src: string;
  full?: boolean;
};

export function PropertyImage({ src, full = false, onError, ...props }: Props) {
  const { preferred, local } = photoSources(src, full);
  const [failed, setFailed] = useState("");
  const useEdge = preferred !== local && failed !== preferred;
  return <img {...props} decoding="async" src={useEdge ? preferred : local}
    referrerPolicy="no-referrer"
    onError={event => {
      if (useEdge) setFailed(preferred);
      else onError?.(event);
    }} />;
}
