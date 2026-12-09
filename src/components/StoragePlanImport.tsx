import { useRef, type ReactNode } from "react";
import { importStoragePlan, type StoragePlan } from "../lib/storagePlan";

/** A button that reads an exported storage plan from a file the user picks. */
export function StoragePlanImport({
  className,
  title,
  onImport,
  onError,
  children,
}: {
  className: string;
  title?: string;
  onImport: (plan: StoragePlan) => void;
  onError: (text: string) => void;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={className} title={title} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async e => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            onImport(importStoragePlan(await file.text()));
          } catch (err) {
            onError(err instanceof Error ? err.message : String(err));
          }
        }}
      />
    </>
  );
}
