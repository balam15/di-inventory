import { API_PATH, type Kind, type Rec, type UserRec, type DiagramRec, type ToolRec, type Config } from "@/lib/model";

/** Parse a JSON response, throwing the server's error message when present. */
async function j<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error) : `${res.status} ${res.statusText}`;
    throw new Error(msg);
  }
  return body as T;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export interface SessionUser {
  id: string; username: string; name: string; email: string; role: string; status: string; source: string;
}
export interface TestResult { ok: boolean; message: string }

export const api = {
  // ---- auth ----
  me: () => fetch(`/api/auth/me`).then((r) => j<{ user: SessionUser }>(r)).then((d) => d.user),
  login: (username: string, password: string) =>
    fetch(`/api/auth/login`, jsonInit("POST", { username, password })).then((r) => j<{ user: SessionUser }>(r)).then((d) => d.user),
  logout: () => fetch(`/api/auth/logout`, { method: "POST" }).then((r) => j<{ ok: boolean }>(r)),

  // ---- inventory ----
  list: (k: Kind) => fetch(`/api/${API_PATH[k]}`).then((r) => j<Rec[]>(r)),
  create: (k: Kind, body: Rec) => fetch(`/api/${API_PATH[k]}`, jsonInit("POST", body)).then((r) => j<Rec>(r)),
  update: (k: Kind, id: string, body: Rec) => fetch(`/api/${API_PATH[k]}/${encodeURIComponent(id)}`, jsonInit("PUT", body)).then((r) => j<Rec>(r)),
  remove: (k: Kind, id: string) => fetch(`/api/${API_PATH[k]}/${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => j<{ ok: boolean }>(r)),

  // ---- users ----
  users: () => fetch(`/api/users`).then((r) => j<UserRec[]>(r)),
  createUser: (body: Partial<UserRec>) => fetch(`/api/users`, jsonInit("POST", body)).then((r) => j<UserRec>(r)),
  updateUser: (id: string, body: Partial<UserRec>) => fetch(`/api/users/${encodeURIComponent(id)}`, jsonInit("PUT", body)).then((r) => j<UserRec>(r)),
  removeUser: (id: string) => fetch(`/api/users/${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => j<{ ok: boolean }>(r)),

  // ---- diagrams ----
  diagrams: () => fetch(`/api/diagrams`).then((r) => j<DiagramRec[]>(r)),
  createDiagram: (body: Partial<DiagramRec>) => fetch(`/api/diagrams`, jsonInit("POST", body)).then((r) => j<DiagramRec>(r)),
  updateDiagram: (id: string, body: Partial<DiagramRec>) => fetch(`/api/diagrams/${encodeURIComponent(id)}`, jsonInit("PUT", body)).then((r) => j<DiagramRec>(r)),
  removeDiagram: (id: string) => fetch(`/api/diagrams/${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => j<{ ok: boolean }>(r)),

  // ---- tools portal ----
  tools: () => fetch(`/api/tools`).then((r) => j<ToolRec[]>(r)),
  createTool: (body: Partial<ToolRec>) => fetch(`/api/tools`, jsonInit("POST", body)).then((r) => j<ToolRec>(r)),
  updateTool: (id: string, body: Partial<ToolRec>) => fetch(`/api/tools/${encodeURIComponent(id)}`, jsonInit("PUT", body)).then((r) => j<ToolRec>(r)),
  removeTool: (id: string) => fetch(`/api/tools/${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => j<{ ok: boolean }>(r)),

  // ---- config + integrations ----
  config: () => fetch(`/api/config`).then((r) => j<Config>(r)),
  saveConfig: (body: Partial<Config> | Record<string, unknown>) => fetch(`/api/config`, jsonInit("PUT", body)).then((r) => j<Config>(r)),
  testIntegration: (target: "ldap" | "smtp" | "s3", body: unknown) =>
    fetch(`/api/settings/${target}/test`, jsonInit("POST", body)).then((r) => j<TestResult>(r)),
  uploadS3: (form: FormData) => fetch(`/api/s3/upload`, { method: "POST", body: form }).then((r) => j<{ ok: boolean; objectKey: string; name: string; size: number; status: string }>(r)),
};
