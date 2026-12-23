import { notFound } from "next/navigation";
import { FillScreen } from "@/components/fill-screen";

export const metadata = {
  title: "Fill in a year",
};

type PageProps = { params: Promise<{ year: string; kind: string; id: string }> };

export default async function FillPage({ params }: PageProps) {
  const { year: rawYear, kind, id: rawId } = await params;
  const year = Number(rawYear);
  const id = Number(rawId);
  if (!Number.isInteger(year) || !Number.isInteger(id) || (kind !== "bill" && kind !== "unit")) notFound();
  /* Keyed, so what was typed for one bill or year never shows under another. */
  return <FillScreen key={`${year}-${kind}-${id}`} year={year} kind={kind} id={id} />;
}
