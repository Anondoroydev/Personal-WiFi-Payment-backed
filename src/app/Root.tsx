import { Outlet, ScrollRestoration } from "react-router-dom";
import { RemoteNavigation } from "./components/RemoteNavigation";

export default function Root() {
  return (
    <>
      <RemoteNavigation />
      <ScrollRestoration />
      <Outlet />
    </>
  );
}
