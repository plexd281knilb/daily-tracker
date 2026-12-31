export default function Loading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-8 w-52 rounded-md bg-muted" />
        <div className="h-4 w-80 max-w-full rounded-md bg-muted/70" />
      </div>
      <div className="h-48 rounded-xl bg-card border border-border" />
      <div className="h-64 rounded-xl bg-card border border-border" />
    </div>
  );
}
