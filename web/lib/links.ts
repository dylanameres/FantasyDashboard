// Manager ids are ESPN GUIDs like "{ABC-...}". Braces are stripped for nicer URLs.
export const managerHref = (id: string) => `/managers/${encodeURIComponent(id.replace(/[{}]/g, ""))}`;
export const idFromParam = (p: string) => (/^[0-9a-f-]{36}$/i.test(p) ? `{${p}}` : p);
