import { useEffect } from "react";
import { useUi } from "../state/ui";

/** Register an open modal so native browser tabs hide while it is visible. */
export function useModal() {
  useEffect(() => {
    useUi.getState().pushModal();
    return () => useUi.getState().popModal();
  }, []);
}
