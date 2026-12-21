export const pts = (n: number | string | null | undefined) =>
  Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (n: number | string | null | undefined) => (Number(n ?? 0) * 100).toFixed(1) + "%";
export const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + pts(Math.abs(n));
