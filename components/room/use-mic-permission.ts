"use client";

import { useEffect, useRef, useState } from "react";

export type MicPermission = PermissionState | "unknown";

// Follows the browser's microphone permission for this site ("unknown" where
// the Permissions API cannot report it). `onGranted` runs whenever it changes
// to granted, for example after the person allows it in the address bar.
export function useMicPermission(onGranted: () => void): MicPermission {
  const [permission, setPermission] = useState<MicPermission>("unknown");
  const onGrantedRef = useRef(onGranted);

  useEffect(() => {
    onGrantedRef.current = onGranted;
  });

  useEffect(() => {
    let status: PermissionStatus | undefined;
    let cancelled = false;
    const onChange = () => {
      if (!status) {
        return;
      }
      setPermission(status.state);
      if (status.state === "granted") {
        onGrantedRef.current();
      }
    };
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((result) => {
        if (cancelled) {
          return;
        }
        setPermission(result.state);
        result.addEventListener("change", onChange);
        status = result;
      })
      .catch(() => {
        // Not every browser can report the microphone permission.
      });
    return () => {
      cancelled = true;
      status?.removeEventListener("change", onChange);
    };
  }, []);

  return permission;
}
