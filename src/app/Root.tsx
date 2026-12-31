import { Outlet, ScrollRestoration } from "react-router-dom";
import { useEffect } from "react";
import { RemoteNavigation } from "./components/RemoteNavigation";

export default function Root() {
  useEffect(() => {
    const dispatchRealtimePoll = () => {
      window.dispatchEvent(new Event("realtime_poll"));
    };

    const interval = window.setInterval(dispatchRealtimePoll, 5000);
    window.addEventListener("focus", dispatchRealtimePoll);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", dispatchRealtimePoll);
    };
  }, []);

  return (
    <>
      <RemoteNavigation />
      <ScrollRestoration />
      <Outlet />
    </>
  );
}
