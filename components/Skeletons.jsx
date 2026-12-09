export function BookSkeletonGrid({ count = 6 }) {
  return (
    <div className="book-grid" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div className="sk-card" key={i}>
          <div className="sk sk-cover" />
          <div className="sk-body">
            <div className="sk" style={{ height: 14, width: "90%" }} />
            <div className="sk" style={{ height: 11, width: "55%" }} />
            <div className="sk" style={{ height: 16, width: "65%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PanelSkeleton({ lines = 4 }) {
  return (
    <div className="panel" aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="sk" style={{ height: 16, marginBottom: 12, width: `${88 - i * 12}%` }} />
      ))}
    </div>
  );
}
