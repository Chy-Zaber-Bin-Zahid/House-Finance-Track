import { connection } from "next/server";
import { redirect } from "next/navigation";

/**
 * "This month" in the nav lands on the current one.
 *
 * Waiting for the request is what keeps it current. Without it the page is
 * built once, at deploy time, and goes on sending people to the month of the
 * last deploy.
 */
export default async function MonthIndex() {
  await connection();
  const now = new Date();
  redirect(`/month/${now.getFullYear()}/${now.getMonth() + 1}`);
}
