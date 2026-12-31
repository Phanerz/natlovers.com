// The outline of a page, so a press on the menu answers at once.
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse space-y-6 motion-reduce:animate-none">
      <div className="h-9 w-48 rounded-lg bg-[#eee4cd]" />
      <div className="h-11 w-full max-w-xl rounded-full bg-[#eee4cd]" />
      <div className="card space-y-4 p-6">
        {[0, 1, 2, 3, 4, 5].map((row) => <div key={row} className="h-6 rounded bg-[#eee7d8]" />)}
      </div>
    </div>
  );
}
