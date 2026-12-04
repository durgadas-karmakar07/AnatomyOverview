export default function App() {
  return (
    <div className="grid h-dvh grid-rows-[62px_minmax(0,1fr)]">
      <header className="flex items-center gap-5 border-b border-line bg-panel px-4 sm:px-5">
        <a href="/" className="flex items-center gap-3 rounded-control">
          <img src="/favicon.svg" alt="" width="34" height="34" />
          <span>
            <span className="block font-serif text-brand font-medium text-text">
              AnatomyOverview
            </span>
            <span className="hidden text-small text-text-muted sm:block">3D anatomy atlas</span>
          </span>
        </a>
      </header>

      <main className="grid min-h-0 grid-cols-1 xl:grid-cols-[256px_minmax(0,1fr)_368px]">
        <aside aria-label="Layers" className="hidden border-r border-line bg-panel p-5 xl:block">
          <h2 className="text-section text-text-muted uppercase">Layers</h2>
          <p className="mt-3 text-small text-text-muted">
            Body systems appear here once the 3D models load.
          </p>
        </aside>

        <section aria-label="3D view" className="stage grid place-items-center px-6">
          <div className="text-center">
            <p className="text-section text-text-muted uppercase">3D view</p>
            <p className="mt-3 font-serif text-page font-medium text-text">
              The 3D body will appear here
            </p>
          </div>
        </section>

        <aside aria-label="Details" className="hidden border-l border-line bg-panel p-5 xl:block">
          <h2 className="text-section text-text-muted uppercase">Details</h2>
          <p className="mt-3 text-small text-text-muted">Select a part to see its details.</p>
        </aside>
      </main>
    </div>
  )
}
