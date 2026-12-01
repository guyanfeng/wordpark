import { BrandMark } from "@/components/icons";
import { LoadingLines } from "@/components/page-states";

export function RouteFallback({
  label,
  focused = false,
}: {
  label: string;
  focused?: boolean;
}) {
  return (
    <>
      <header className="app-header">
        <div className="app-header__inner">
          {focused ? (
            <>
              <span className="fallback-header-label">正在退出</span>
              <p className="focus-title">{label}</p>
            </>
          ) : (
            <span className="brand" aria-label="WordPark 单词公园">
              <BrandMark className="brand__mark" />
              <span className="brand__name">WordPark</span>
            </span>
          )}
          <span className="fallback-sound">声音</span>
        </div>
      </header>
      <main className="page-main" id="main-content">
        <div className="route-fallback">
          <LoadingLines count={4} />
          <p>{label}</p>
        </div>
      </main>
    </>
  );
}
