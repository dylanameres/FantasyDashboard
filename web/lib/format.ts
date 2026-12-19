export const pts = (n: number | string | null | undefined) =>
  Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (n: number | string | null | undefined) => (Number(n ?? 0) * 100).toFixed(1) + "%";
