import {DaisyLoader} from "@/components/daisy-loader";

export default function Loading() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <DaisyLoader layout="section" text="Gathering your records..." />
    </div>
  );
}
