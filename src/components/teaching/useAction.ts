import { useState } from 'react';
import { toast } from 'sonner';
import { errorText, useText, type Text } from './labels';

/** Runs a mutation once at a time and reports the outcome in the UI language. */
export function useSubmit() {
  const tr = useText();
  const [busy, setBusy] = useState(false);

  const submit = async (action: () => Promise<unknown>, done?: Text) => {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      if (done) toast.success(tr(done));
      return true;
    } catch (error) {
      toast.error(tr(errorText(error)));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { busy, submit };
}
