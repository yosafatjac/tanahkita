export default function MemuatDetailItem() {
  return (
    <div
      aria-busy="true"
      className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6 animate-pulse"
    >
      <p className="sr-only">Memuat detail wilayah ulayat…</p>
      <div className="h-4 w-48 rounded bg-stone-200" />
      <div className="h-56 rounded-3xl bg-stone-200" />
      <div className="h-40 rounded-2xl bg-stone-100" />
    </div>
  );
}
