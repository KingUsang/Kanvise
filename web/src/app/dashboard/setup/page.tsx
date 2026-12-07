import { redirect } from "next/navigation";

/** The setup checklist is gone; old links land on the dashboard, where the tour is (23). */
export default function SetupPage() {
  redirect("/dashboard");
}
