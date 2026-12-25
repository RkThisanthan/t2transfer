import { notFound } from "next/navigation";
import { PageIntro } from "@/components/ui/page-intro";

// Menu items whose screens are not built yet.
const PENDING: Record<string, { title: string; note: string }> = {
  testimonials: { title: "Testimonials", note: "Testimonials are not available here yet. Keep using the old admin panel for now." },
  vouchers: { title: "Voucher Codes", note: "Vouchers are not available here yet. Keep using the old admin panel for now." },
  "driver-assign": { title: "Driver Assign", note: "Driver assignment is not available here yet. Keep using the old admin panel for now." },
};

export default async function PendingModulePage({ params }: { params: Promise<{ module: string }> }) {
  const info = PENDING[(await params).module];
  if (!info) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageIntro title={info.title} description={info.note} />
    </div>
  );
}
