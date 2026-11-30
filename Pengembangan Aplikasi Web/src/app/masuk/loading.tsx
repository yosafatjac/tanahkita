export default function MemuatHalamanMasuk() {
  return (
    <main
      aria-busy="true"
      className="min-h-screen bg-stone-50 py-12 px-4 flex items-center justify-center"
    >
      <p className="sr-only">Memeriksa sesi pengguna…</p>
      <div className="w-full max-w-lg h-64 rounded-2xl bg-stone-200 animate-pulse" />
    </main>
  );
}
