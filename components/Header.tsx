export default function Header({ storeName }: { storeName: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <a href="#top" className="flex items-center gap-3" aria-label={storeName}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo.jpg" alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover ring-2 ring-royal-700/20" />
          <span className="text-lg font-extrabold tracking-tight text-royal-800">{storeName}</span>
        </a>
        <a href="#order" className="btn-sun !px-4 !py-2 text-sm">اطلب الآن</a>
      </div>
    </header>
  );
}
