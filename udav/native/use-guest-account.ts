import { useEffect, useRef, useState } from "react";
import { onlineError, type Identity } from "./realtime-api";

type GuestAccount = {
  hasSavedSession: () => Promise<boolean>;
  profile: () => Promise<Identity>;
  wasDismissed: () => Promise<boolean>;
  rememberDismissal: () => Promise<void>;
};

export function useGuestAccount(enabled: boolean, source: GuestAccount) {
  const [visible, setVisible] = useState(false);
  const [known, setKnown] = useState(false);
  const [account, setAccount] = useState<Identity>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const touched = useRef(false);
  const pending = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void Promise.all([source.hasSavedSession(), source.wasDismissed()]).then(([saved, dismissed]) => {
      if (!active || touched.current) return;
      setKnown(saved);
      setVisible(!saved && !dismissed);
    }).catch(() => { /* Profile still lets the user open the account explicitly. */ });
    return () => { active = false; };
  }, [enabled, source]);

  function open() {
    touched.current = true;
    setError("");
    setVisible(true);
  }

  function dismiss() {
    if (pending.current) return;
    touched.current = true;
    setVisible(false);
    void source.rememberDismissal().catch(() => {});
  }

  async function submit(operation = source.profile) {
    if (pending.current) return false;
    touched.current = true;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      setAccount(await operation());
      setKnown(true);
      setVisible(false);
      return true;
    } catch (error) {
      setError(onlineError(error));
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return { visible, account, known, busy, error, clearError: () => setError(""), open, dismiss, submit };
}
