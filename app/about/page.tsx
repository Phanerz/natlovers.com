import {AboutContent} from "@/components/about-content";
import {SiteCredit} from "@/components/site-credit";

export default function AboutPage() {
  return (
    <main className="page-enter fit-main relative">
      <AboutContent />
      <SiteCredit className="absolute inset-x-4 bottom-5 text-center" />
    </main>
  );
}
