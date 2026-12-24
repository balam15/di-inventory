"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/lib/icons";
import { api, type SessionUser } from "@/lib/api";
import { Pill, Stat, Charts, Bars, CellValue, Head } from "@/components/common";
import DiagramView from "@/components/Diagram";
import {
  type Rec, type Kind, type Config, type DataSet, type UserRec, type DiagramRec, type ToolRec,
  titles, descr, NAV_ORDER, DEFAULT_CONFIG, fieldsets, cols, approvalFields,
  norm, fmt, val, daysLeft, stateOf, reminder, matchesEnv, group, type FieldDef,
} from "@/lib/model";

const SIZE = 15;
const STATUS_ORDER = ["Active", "Expiring soon", "Expired", "Unknown", "No SSL", "Unverified"];
const ALERT_RANK: Record<string, number> = { Expired: 0, "Expiring soon": 1, "Missing expiry": 2, Upcoming: 3 };

const emptyData: DataSet = { server: [], license: [], ssl: [], proxy: [] };

export default function AppShell({ user }: { user: SessionUser }) {
  const router = useRouter();
  const [data, setData] = useState<DataSet>(emptyData);
  const [users, setUsers] = useState<UserRec[]>([]);
  const [diagrams, setDiagrams] = useState<DiagramRec[]>([]);
  const [tools, setTools] = useState<ToolRec[]>([]);
  const [config, setConfig] = useState<Config>(DEFAULT_CONFIG);
  const [loaded, setLoaded] = useState(false);

  const [page, setPage] = useState("dashboard");
  const [query, setQuery] = useState("");
  const [env, setEnv] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [recSearch, setRecSearch] = useState("");
  const [sortKey, setSortKey] = useState("");
  const [ascending, setAscending] = useState(true);
  const [pg, setPg] = useState(1);
  const [reportType, setReportType] = useState<Kind>("server");
  const [expanded, setExpanded] = useState("");
  const [alertFilter, setAlertFilter] = useState("All");
  const [alertLimit, setAlertLimit] = useState(4);
  const [selectedDiagram, setSelectedDiagram] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [appFilter, setAppFilter] = useState("");
  const [platformFilter, setPlatformFilter] = useState("");
  const [userEdit, setUserEdit] = useState("");
  const [testBusy, setTestBusy] = useState("");
  const [settingsTab, setSettingsTab] = useState<"reminder" | "ldap" | "smtp" | "s3" | "data">("reminder");
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [modal, setModal] = useState<{ kind: Kind; id?: string } | null>(null);
  const [toolModal, setToolModal] = useState<{ id?: string } | null>(null);
  const [toolLogo, setToolLogo] = useState("");
  const [manageTools, setManageTools] = useState(false);
  const [confirmState, setConfirmState] = useState<{ title: string; message?: string; confirmLabel?: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Promise-based confirm dialog used by Add / Save / Test / Delete actions.
  const ask = useCallback((opts: { title: string; message?: string; confirmLabel?: string; danger?: boolean }) =>
    new Promise<boolean>((resolve) => setConfirmState({ ...opts, resolve })), []);

  const canEdit = user.role !== "Viewer";
  const isAdmin = user.role === "Admin";
  const navItems = NAV_ORDER.filter((k) => isAdmin || (k !== "settings" && k !== "users"));

  async function logout() {
    try { await api.logout(); } catch { /* ignore */ }
    router.replace("/login");
    router.refresh();
  }

  // ---- data loading --------------------------------------------------------
  const reload = useCallback(async () => {
    const [server, license, ssl, proxy, u, d, t, cfg] = await Promise.all([
      api.list("server"), api.list("license"), api.list("ssl"), api.list("proxy"),
      api.users(), api.diagrams(), api.tools(), api.config(),
    ]);
    setData({ server, license, ssl, proxy });
    setUsers(u);
    setDiagrams(d);
    setTools(t);
    setConfig({ ...DEFAULT_CONFIG, ...cfg });
    setLoaded(true);
  }, []);

  useEffect(() => { reload().catch((e) => { console.error(e); setToastMsg("Failed to load data from server."); }); }, [reload]);

  // Non-admins cannot see Settings / User Management.
  useEffect(() => { if (!isAdmin && (page === "settings" || page === "users")) setPage("dashboard"); }, [isAdmin, page]);

  // Close the profile menu on an outside click.
  useEffect(() => {
    if (!userMenuOpen) return;
    const onDoc = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".profile")) setUserMenuOpen(false); };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [userMenuOpen]);

  // ---- helpers -------------------------------------------------------------
  const toast = useCallback((t: string) => {
    setToastMsg(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(""), 3300);
  }, []);

  const matchScope = useCallback((r: Rec) =>
    (!projectFilter || (r.project || "Unassigned") === projectFilter) &&
    (!appFilter || r.app === appFilter) &&
    (!platformFilter || r.platform === platformFilter),
    [projectFilter, appFilter, platformFilter]);

  const filtered = useCallback((k: Kind, search = true): Rec[] => {
    return data[k].filter((r) =>
      matchesEnv(r, env) &&
      matchScope(r) &&
      (!search || !query ||
        Object.values(r).some((v) => String(v).toLowerCase().includes(query.toLowerCase())) ||
        stateOf(k, r, config).toLowerCase().includes(query.toLowerCase())) &&
      (!search || !statusFilter || stateOf(k, r, config) === statusFilter)
    );
  }, [data, env, matchScope, query, statusFilter, config]);

  const counts = useCallback((k: Kind): Record<string, number> =>
    filtered(k, false).reduce((a, r) => { const s = stateOf(k, r, config); a[s] = (a[s] || 0) + 1; return a; }, {} as Record<string, number>),
    [filtered, config]);

  const risk = useCallback((k: Kind) =>
    filtered(k, false).filter((r) => ["Expired", "Expiring soon"].includes(stateOf(k, r, config)))
      .sort((a, b) => (daysLeft(a.expiry) ?? 99999) - (daysLeft(b.expiry) ?? 99999)),
    [filtered, config]);

  type Alert = { k: Kind; r: Rec; level: string };
  const allAlerts = useCallback((): Alert[] => {
    return (["license", "ssl"] as Kind[]).flatMap((k) =>
      filtered(k, false)
        .filter((r) => {
          const st = stateOf(k, r, config);
          return ["Expired", "Expiring soon", "Unknown"].includes(st) || (st === "Active" && (daysLeft(r.expiry) ?? 99999) <= config.early);
        })
        .map((r) => {
          const st = stateOf(k, r, config);
          return { k, r, level: st === "Unknown" ? "Missing expiry" : st === "Active" ? "Upcoming" : st };
        })
    ).sort((a, b) => (ALERT_RANK[a.level] - ALERT_RANK[b.level]) || ((daysLeft(a.r.expiry) ?? 99999) - (daysLeft(b.r.expiry) ?? 99999)));
  }, [filtered, config]);

  // ---- navigation ----------------------------------------------------------
  const nav = useCallback((k: string, keep = false) => {
    setPage(k); setExpanded(""); setStatusFilter(""); setRecSearch(""); setManageTools(false); setSortKey(""); setPg(1); setSidebarOpen(false);
    if (!keep) setQuery("");
  }, []);

  // ---- persistence ---------------------------------------------------------
  async function persist(kind: Kind, rec: Rec, isNew: boolean) {
    try {
      const saved = isNew ? await api.create(kind, rec) : await api.update(kind, String(rec.id), rec);
      setData((prev) => {
        const arr = prev[kind].slice();
        const idx = arr.findIndex((x) => x.id === saved.id);
        if (idx >= 0) arr[idx] = saved; else arr.push(saved);
        return { ...prev, [kind]: arr };
      });
      toast("Record saved");
      return saved;
    } catch (e) { toast(e instanceof Error ? e.message : "Save failed — check the server/database."); }
  }

  function buildRecord(k: Kind, base: Rec, form: HTMLFormElement): Rec {
    const v: Rec = { ...base, ...Object.fromEntries(new FormData(form)) };
    if (k === "license") for (const [key] of approvalFields) v[key] = (form.elements.namedItem(key) as HTMLInputElement | null)?.checked ? "Yes" : "No";
    if (k === "server" && typeof v.env === "string") v.env = v.env.toUpperCase();
    return v;
  }

  // ---- CSV / backup --------------------------------------------------------
  function download(name: string, content: string, mime: string) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportCSV(k: Kind) {
    const rows = filtered(k);
    let keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    if (!keys.length) keys = (fieldsets[k] as FieldDef[]).map((x) => x[0]);
    const q = (x: unknown) => '"' + String(x ?? "").replace(/^[\s]*[=+@-]/, (m) => "'" + m).replace(/"/g, '""') + '"';
    const csv = [keys.concat("computedStatus").map(q).join(","), ...rows.map((r) => keys.map((key) => q(r[key])).concat(q(stateOf(k, r, config))).join(","))].join("\r\n");
    download(`DI-Inventory-${k}.csv`, "\uFEFF" + csv, "text/csv;charset=utf-8");
    toast("CSV export prepared");
  }

  // ---- review (jump to a record) ------------------------------------------
  const review = useCallback((k: Kind, id: string) => {
    setModal(null); setProjectFilter(""); setAppFilter(""); setPlatformFilter("");
    setPage(k); setEnv(""); setQuery(""); setStatusFilter(""); setSortKey("");
    // env/scope filters were just cleared, so the displayed list is the full set.
    const index = data[k].findIndex((r) => r.id === id);
    setPg(index < 0 ? 1 : Math.floor(index / SIZE) + 1);
    setExpanded(id);
    requestAnimationFrame(() => document.querySelector(".selectedrow")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [data]);

  // ---- diagram actions -----------------------------------------------------
  const addDiagram = useCallback(async (d: Partial<DiagramRec>) => {
    try { const created = await api.createDiagram(d); setDiagrams((p) => [...p, created]); return created; }
    catch (e) { toast(e instanceof Error ? e.message : "Diagram upload failed."); }
  }, [toast]);
  const updateDiagram = useCallback(async (id: string, meta: Partial<DiagramRec>) => {
    try { const up = await api.updateDiagram(id, meta); setDiagrams((p) => p.map((x) => (x.id === id ? up : x))); }
    catch (e) { toast(e instanceof Error ? e.message : "Diagram update failed."); }
  }, [toast]);
  const removeDiagram = useCallback(async (id: string) => {
    try { await api.removeDiagram(id); setDiagrams((p) => p.filter((x) => x.id !== id)); }
    catch (e) { toast(e instanceof Error ? e.message : "Diagram remove failed."); }
  }, [toast]);

  // ---- tools portal --------------------------------------------------------
  const openToolModal = (id?: string) => {
    setToolLogo(id ? (tools.find((t) => t.id === id)?.logo || "") : "");
    setToolModal({ id });
  };
  async function saveTool(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const editing = toolModal?.id;
    if (!v.name?.trim()) { toast("Tool name is required."); return; }
    if (!v.url?.trim()) { toast("Tool link is required."); return; }
    if (!(await ask({ title: editing ? "Save tool" : "Add tool", message: `${editing ? "Save changes to" : "Add"} "${v.name.trim()}" to the portal?`, confirmLabel: editing ? "Save" : "Add" }))) return;
    const payload: Partial<ToolRec> = { name: v.name.trim(), url: v.url.trim(), category: (v.category || "").trim(), logo: toolLogo };
    try {
      if (editing) { const up = await api.updateTool(editing, payload); setTools((p) => p.map((x) => (x.id === editing ? up : x))); }
      else { const created = await api.createTool(payload); setTools((p) => [...p, created]); }
      setToolModal(null); setToolLogo(""); toast("Tool saved");
    } catch (err) { toast(err instanceof Error ? err.message : "Save failed"); }
  }
  async function removeTool(t: ToolRec) {
    if (!(await ask({ title: "Remove tool", message: `Remove "${t.name}" from the portal?`, confirmLabel: "Remove", danger: true }))) return;
    try { await api.removeTool(t.id); setTools((p) => p.filter((x) => x.id !== t.id)); toast("Tool removed"); }
    catch (err) { toast(err instanceof Error ? err.message : "Remove failed"); }
  }
  function onLogoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!/^image\//.test(f.type)) { toast("Please choose an image file (PNG, SVG, JPG…)."); return; }
    if (f.size > 512 * 1024) { toast("Logo is too large (max 512 KB)."); return; }
    const reader = new FileReader();
    reader.onload = () => setToolLogo(String(reader.result || ""));
    reader.onerror = () => toast("Could not read that image.");
    reader.readAsDataURL(f);
  }

  // ==========================================================================
  //  Shared render helpers
  // ==========================================================================
  const sortCol = (key: string) => { if (sortKey === key) setAscending((a) => !a); else { setSortKey(key); setAscending(true); } setPg(1); };

  function fieldInputs(k: Kind, r: Rec) {
    return (fieldsets[k] as FieldDef[]).map(([key, label, type]) => {
      const cur = r[key] != null ? String(r[key]) : "";
      return (
        <label className={`field ${type === "long" ? "wide" : ""}`} key={key}>
          {label}
          {Array.isArray(type) ? (
            <select name={key} defaultValue={cur}>
              {[...new Set([...type, ...(cur ? [cur] : [])])].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          ) : type === "long" ? (
            <textarea name={key} defaultValue={cur} />
          ) : (
            <input name={key} type={type === "date" ? "date" : "text"} defaultValue={cur}
              required={key === (k === "proxy" ? "name" : "app")} readOnly={key === "updated"} />
          )}
        </label>
      );
    });
  }

  function ApprovalBox({ r }: { r: Rec }) {
    return (
      <div className="sectionbox">
        <b>Renewal approval checklist</b>
        <div className="sub">Editable workflow example · check only verified approvals. FPPB number is recorded separately above.</div>
        <div className="checkgrid">
          {approvalFields.map(([k, label]) => (
            <label key={k}><input name={k} type="checkbox" defaultChecked={r[k] === "Yes"} />{label}</label>
          ))}
        </div>
      </div>
    );
  }

  function makeObjectKey(kind: string, id: string, name: string) {
    return [config.s3.prefix || "di-inventory", kind, id, Date.now() + "-" + name.replace(/[^a-zA-Z0-9._-]/g, "_")].join("/");
  }

  const s3Ready = config.s3.enabled && Boolean(config.s3.bucket);

  async function stageFile(r: Rec, kind: "cert" | "key" | "csr", f: File) {
    const allowed: Record<string, RegExp> = { cert: /\.(crt|cer|cert|pem)$/i, key: /\.(key|pem)$/i, csr: /\.(csr|pem)$/i };
    if (!allowed[kind].test(f.name) || f.size > 10 * 1024 * 1024) { toast("Invalid file extension or size exceeds 10 MB"); return; }

    if (s3Ready) {
      try {
        const form = new FormData();
        form.append("file", f);
        form.append("scope", "ssl/" + kind);
        form.append("recordId", String(r.id));
        const res = await api.uploadS3(form);
        const next = { ...r, ["file_" + kind]: { name: res.name, size: res.size, objectKey: res.objectKey, status: res.status } };
        await persist("ssl", next, false);
        toast("Uploaded to S3 · " + res.objectKey);
      } catch (e) { toast(e instanceof Error ? e.message : "S3 upload failed."); }
      return;
    }

    // S3 not configured — record metadata only.
    const next = { ...r, ["file_" + kind]: { name: f.name, size: f.size, objectKey: makeObjectKey("ssl/" + kind, String(r.id), f.name), status: "Staged (S3 not configured)" } };
    await persist("ssl", next, false);
    toast("S3 not configured — staged metadata only. Enable S3 in Settings to upload files.");
  }

  function UploadBox({ r }: { r: Rec }) {
    const items: [string, string, string][] = [
      ["cert", "Certificate / CRT / PEM", ".crt,.cer,.cert,.pem"],
      ["key", "Private key", ".key,.pem"],
      ["csr", "CSR", ".csr,.pem"],
    ];
    return (
      <div className="sectionbox">
        <div className="detail-heading" style={{ margin: 0 }}>
          <div>
            <h3 style={{ fontSize: 14 }}>Certificate files / S3 storage</h3>
            <div className="sub">{s3Ready ? "Files are uploaded to your configured private S3 bucket." : "S3 not configured — files are recorded as metadata only."}</div>
          </div>
          <Pill value={s3Ready ? "S3 connected" : "S3 not configured"} />
        </div>
        <div className="uploadgrid">
          {items.map(([k, label, accept]) => {
            const m = r["file_" + k] as { name: string; size: number; objectKey: string } | undefined;
            const inputId = `file-${r.id}-${k}`;
            return (
              <div className="uploaditem" key={k}>
                <b>{label}</b>
                <div className="sub">{m ? `${m.name} · ${fmt(m.size)} bytes` : "No file selected"}</div>
                <input hidden id={inputId} type="file" accept={accept}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f && canEdit) stageFile(r, k as "cert" | "key" | "csr", f); e.target.value = ""; }} />
                <button type="button" disabled={!canEdit} onClick={() => document.getElementById(inputId)?.click()}>↑ Upload {k === "cert" ? "certificate" : k.toUpperCase()}</button>
                {m && (<><div><Pill value={(m as { status?: string }).status || "Staged"} /></div><div className="sub">{m.objectKey}</div></>)}
              </div>
            );
          })}
        </div>
        <div className="sub">Private key access must be restricted and audited. S3 destination: {config.s3.bucket ? `${config.s3.bucket} (${config.s3.region})` : "(bucket not configured)"}</div>
      </div>
    );
  }

  function inlineDetail(k: Kind, r: Rec) {
    return (
      <div className="inline-detail">
        <div className="detail-heading">
          <div>
            <h3>Record details · {val(r.host || r.app || r.name)}</h3>
            <div className="sub">{String(r.id)}{r.source ? " · " + String(r.source) : ""}</div>
          </div>
          {k === "server" && (
            <button type="button" onClick={() => { const match = [...diagrams].find((x) => norm(x.app) === norm(r.app) && norm(x.project || "Unassigned") === norm((r.project as string) || "Unassigned")); setProjectFilter((r.project as string) || ""); setAppFilter((r.app as string) || ""); setPlatformFilter(""); setSelectedDiagram(match?.id || ""); nav("diagram"); if (!match) { setQuery(String(r.app || "")); toast("No linked diagram. Import a Draw.io file and set its application."); } }}>View architecture diagram →</button>
          )}
        </div>
        <form onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          if (!(await ask({ title: "Save changes", message: `Save changes to this ${titles[k]} record?`, confirmLabel: "Save" }))) return;
          const v = buildRecord(k, r, form);
          if (k === "license" && ["pic", "update", "note"].some((key) => String(v[key] ?? "") !== String(r[key] ?? ""))) v.updated = new Date().toISOString().slice(0, 10);
          persist(k, v, false);
        }}>
          <div className="fields">{fieldInputs(k, r)}</div>
          {k === "license" && <ApprovalBox r={r} />}
          <div className="detail-actions">
            <button type="button" onClick={() => setExpanded("")}>Collapse</button>
            <button className="primary" type="submit" disabled={!canEdit}>Save changes</button>
          </div>
        </form>
        {k === "ssl" && <UploadBox r={r} />}
      </div>
    );
  }

  function DataTable({ k, rows, preview }: { k: Kind; rows: Rec[]; preview: boolean }) {
    const c = cols(k, preview);
    return (
      <div className="tablewrap">
        <table className={preview ? "preview" : ""}>
          <thead>
            <tr>
              {c.map(([key, label]) => (
                <th key={key} onClick={preview ? undefined : () => sortCol(key)} style={{ cursor: preview ? "default" : "pointer" }}>
                  {label}{sortKey === key && !preview ? (ascending ? " ↑" : " ↓") : ""}
                </th>
              ))}
              {!preview && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <React.Fragment key={String(r.id)}>
                <tr className={expanded === r.id ? "selectedrow" : ""}>
                  {c.map(([key]) => <td key={key}><CellValue k={k} r={r} colKey={key} config={config} /></td>)}
                  {!preview && (
                    <td>
                      <button className="mini" aria-expanded={expanded === r.id} onClick={() => setExpanded(expanded === r.id ? "" : String(r.id))}>
                        {expanded === r.id ? "▴ Close" : k === "ssl" ? "▾ Files / Details" : "▾ Details"}
                      </button>
                    </td>
                  )}
                </tr>
                {!preview && expanded === r.id && (
                  <tr className="detailrow"><td colSpan={c.length + 1}>{inlineDetail(k, r)}</td></tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        {rows.length ? null : <div className="empty">No records match your filters.</div>}
      </div>
    );
  }

  function PanelPreview({ k, rows }: { k: Kind; rows: Rec[] }) {
    return (
      <section className="panel">
        <div className="panelhead">
          <h2><Icon k={k} />{titles[k]}</h2>
          <button className="link" onClick={() => nav(k)}>View all →</button>
        </div>
        <DataTable k={k} rows={rows.slice(0, 5)} preview />
      </section>
    );
  }

  // ---- Action Center -------------------------------------------------------
  function AlertPanel() {
    const a = allAlerts();
    const f = alertFilter === "All" ? a : a.filter((x) => x.level === alertFilter);
    const levels = ["All", "Expired", "Expiring soon", "Missing expiry", "Upcoming"];
    return (
      <section className="panel alertpanel">
        <div className="panelhead">
          <h2><Icon k="bell" /> Action Center <span className="alertcount">{a.length}</span></h2>
          <button className="link" onClick={() => setAlertLimit(alertLimit === 4 ? 999999 : 4)}>{alertLimit === 4 ? "View all" : "Show fewer"}</button>
        </div>
        <div className="alerttabs">
          {levels.map((l) => (
            <button key={l} className={alertFilter === l ? "chosen" : ""} onClick={() => { setAlertFilter(l); setAlertLimit(4); }}>
              {l} {l === "All" ? a.length : a.filter((x) => x.level === l).length}
            </button>
          ))}
        </div>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Alert / Application</th><th>Due</th><th>PIC</th><th></th></tr></thead>
            <tbody>
              {f.slice(0, alertLimit).map(({ k, r, level }, i) => (
                <tr key={i}>
                  <td><Pill value={level} /><div><b>{String(r.app)}</b></div><div className="sub">{(r.project as string) || "Unassigned"} · {titles[k]} · {val(r.env)}</div></td>
                  <td>{reminder(r, config)}<div className="sub">{val(r.expiry)}</div></td>
                  <td>{val(r.pic)}</td>
                  <td><button className="mini" onClick={() => review(k, String(r.id))}>Review</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {f.length ? null : <div className="empty">No alerts.</div>}
        </div>
        <div className="pagination">{Math.min(alertLimit, f.length)} / {f.length} alerts</div>
      </section>
    );
  }

  // ---- Scope bar -----------------------------------------------------------
  function ScopeBar() {
    const pool: Rec[] = page === "diagram" ? ([...diagrams] as unknown as Rec[]) : (data[page as Kind] || Object.values(data).flat());
    const projects = [...new Set(pool.map((r) => (r.project as string) || "Unassigned"))].sort();
    const apps = [...new Set(pool.filter((r) => !projectFilter || (r.project || "Unassigned") === projectFilter).map((r) => r.app as string).filter(Boolean))].sort();
    const platforms = [...new Set(pool.filter((r) => (!projectFilter || (r.project || "Unassigned") === projectFilter) && (!appFilter || r.app === appFilter)).map((r) => r.platform as string).filter(Boolean))].sort();
    const sel = (value: string, label: string, items: string[], onChange: (v: string) => void) => {
      const opts = value && !items.includes(value) ? [...items, value] : items;
      return (
        <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">All {label}</option>
          {opts.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      );
    };
    return (
      <div className="scope">
        <strong>FILTER BY</strong>
        {sel(projectFilter, "projects", projects, (v) => { setProjectFilter(v); setAppFilter(""); setPlatformFilter(""); setPg(1); setExpanded(""); })}
        {sel(appFilter, "applications", apps, (v) => { setAppFilter(v); setPlatformFilter(""); setPg(1); setExpanded(""); })}
        {sel(platformFilter, "platforms", platforms, (v) => { setPlatformFilter(v); setPg(1); setExpanded(""); })}
        <button onClick={() => { setProjectFilter(""); setAppFilter(""); setPlatformFilter(""); setEnv(""); setStatusFilter(""); setQuery(""); setPg(1); }}>Clear all</button>
        <span className="scope-note">Project → Application → Platform · filters persist across menus</span>
      </div>
    );
  }

  // ==========================================================================
  //  Views
  // ==========================================================================
  function Dashboard() {
    const l = counts("license"), s = counts("ssl");
    const a = filtered("server");
    const p = filtered("proxy");
    const priority = (k: Kind) => filtered(k).slice().sort((x, y) => {
      const rank: Record<string, number> = { Expired: 0, "Expiring soon": 1, Unknown: 2, Active: 3, "No SSL": 4 };
      return (rank[stateOf(k, x, config)] ?? 9) - (rank[stateOf(k, y, config)] ?? 9);
    });
    return (
      <>
        <Head title="Dashboard overview" description={descr.dashboard} actions={<button onClick={() => nav("report")}>View reports</button>} />
        <ScopeBar />
        <div className="summary">
          <Stat k="server" label="Total resources" n={a.length} sub="On-prem / GCP + AWS" onClick={() => nav("server")} />
          <Stat k="license" label="License records" n={filtered("license").length} sub={`${l.Active || 0} active · ${l.Expired || 0} expired · ${l["Expiring soon"] || 0} expiring`} onClick={() => nav("license")} />
          <Stat k="ssl" label="SSL records" n={filtered("ssl").length} sub={`${s.Expired || 0} expired · ${s.Unknown || 0} unknown`} onClick={() => nav("ssl")} />
          <Stat k="proxy" label="Proxy mappings" n={p.length} sub="Connectivity not live-verified" onClick={() => nav("proxy")} />
        </div>
        <div className="notice"><b>Inventory snapshot:</b> Alerts are computed from recorded expiry dates, not live validation.</div>
        <div className="dashwork">
          <div>
            <PanelPreview k="license" rows={priority("license")} />
            <PanelPreview k="server" rows={a} />
          </div>
          <AlertPanel />
        </div>
        <div className="panels">
          <PanelPreview k="ssl" rows={priority("ssl")} />
          <PanelPreview k="proxy" rows={p} />
        </div>
        <section className="panel">
          <div className="panelhead"><h2><Icon k="report" /> Reports &amp; analytics</h2><button className="link" onClick={() => nav("report")}>Explore reports →</button></div>
          <Charts serverRows={filtered("server", false)} licenseCounts={counts("license")} sslCounts={counts("ssl")} />
        </section>
      </>
    );
  }

  function ListPage({ k }: { k: Kind }) {
    let all = filtered(k).slice();
    const rq = recSearch.trim().toLowerCase();
    if (rq) {
      all = all.filter((r) =>
        ["ip", "host", "app", "project"].some((f) => String(r[f] ?? "").toLowerCase().includes(rq))
      );
    }
    if (sortKey) {
      const f = (r: Rec) => sortKey === "state" ? stateOf(k, r, config) : sortKey === "reminder" ? (daysLeft(r.expiry) ?? 999999) : (r[sortKey] ?? "");
      all.sort((a, b) => String(f(a)).localeCompare(String(f(b)), undefined, { numeric: true }) * (ascending ? 1 : -1));
    }
    const n = Math.max(1, Math.ceil(all.length / SIZE));
    const cur = Math.min(pg, n);
    const c = counts(k);
    const statusOpts = [...new Set(data[k].map((r) => stateOf(k, r, config)))];
    return (
      <>
        <Head title={titles[k]} description={descr[k]} actions={<><button onClick={() => exportCSV(k)}>↓ Export CSV</button><button className="primary" disabled={!canEdit} onClick={() => setModal({ kind: k })}>+ Add record</button></>} />
        <ScopeBar />
        <div className="summary">
          <Stat k={k} label="Total records" n={filtered(k, false).length} sub="Current environment" />
          {Object.entries(c).sort((a, b) => STATUS_ORDER.indexOf(a[0]) - STATUS_ORDER.indexOf(b[0])).slice(0, 3).map(([st, num]) => (
            <div className="stat" key={st} role="button" tabIndex={0} onClick={() => { setStatusFilter(statusFilter === st ? "" : st); setPg(1); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setStatusFilter(statusFilter === st ? "" : st); setPg(1); } }}>
              <div className="label"><Pill value={st} /></div>
              <div className="number">{fmt(num)}</div>
              <small>Click to filter</small>
            </div>
          ))}
        </div>
        {k === "license" && <div className="notice"><b>Owner</b> = accountable application/license owner. <b>PIC renewal</b> = person handling the renewal process. DEMO records are illustrative.</div>}
        {k === "ssl" && <div className="notice"><b>File upload workflow:</b> Expand a record to select CERT/CRT, private key or CSR. {s3Ready ? "Files upload to your private S3 bucket." : "Enable S3 in Settings to upload files; otherwise only metadata is recorded."}</div>}
        <section className="panel">
          <div className="toolbar">
            <b>{titles[k]} records</b>
            {k === "server" && (
              <div className="search recsearch">
                <span><Icon k="search" /></span>
                <input value={recSearch} onChange={(e) => { setRecSearch(e.target.value); setPg(1); }}
                  placeholder="Search IP, hostname, app or project…" aria-label="Search server records" />
                {recSearch && <button className="clearx" aria-label="Clear search" onClick={() => { setRecSearch(""); setPg(1); }}>✕</button>}
              </div>
            )}
            <select aria-label="Status filter" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPg(1); }}>
              <option value="">All statuses</option>
              {statusOpts.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <button className="mini" onClick={() => { setProjectFilter(""); setAppFilter(""); setPlatformFilter(""); setStatusFilter(""); setRecSearch(""); setQuery(""); setEnv(""); setPg(1); }}>Clear filters</button>
            <span className="count">{fmt(all.length)} matching records</span>
          </div>
          <DataTable k={k} rows={all.slice((cur - 1) * SIZE, cur * SIZE)} preview={false} />
          <div className="pagination">
            <span>{all.length ? (cur - 1) * SIZE + 1 : 0}–{Math.min(cur * SIZE, all.length)} of {all.length}</span>
            <button disabled={cur === 1} onClick={() => setPg(cur - 1)}>‹ Prev</button>
            <span>Page {cur} / {n}</span>
            <button disabled={cur === n} onClick={() => setPg(cur + 1)}>Next ›</button>
          </div>
        </section>
      </>
    );
  }

  function Report() {
    const a = filtered("server", false);
    const sum = (key: string) => a.reduce((s, r) => s + (Number(r[key]) || 0), 0);
    return (
      <>
        <Head title="Report" description={descr.report} actions={<><button onClick={() => exportCSV(reportType)}>↓ Export selected CSV</button><button onClick={() => window.print()}>Print report</button></>} />
        <ScopeBar />
        <div className="summary">
          <Stat k="server" label="Resource records" n={a.length} sub="Inventory count" />
          <Stat k="server" label="Recorded vCPU" n={sum("cpu")} sub="Numeric entries only" />
          <Stat k="server" label="Recorded memory" n={sum("memory")} sub="GB / GiB · numeric entries" />
          <Stat k="license" label="Expiry alerts" n={risk("license").length + risk("ssl").length} sub="Expired or due soon" />
        </div>
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="panelhead"><h2>Inventory overview</h2></div>
          <Charts serverRows={filtered("server", false)} licenseCounts={counts("license")} sslCounts={counts("ssl")} />
        </section>
        <div className="panels">
          <section className="panel"><div className="panelhead"><h2>Runtime platforms</h2></div><div style={{ padding: 16 }}><Bars items={group(a, "platform").slice(0, 10)} /></div></section>
          <section className="panel"><div className="panelhead"><h2>Applications by resource count</h2></div><div style={{ padding: 16 }}><Bars items={group(a, "app").slice(0, 10)} /></div></section>
        </div>
        <section className="panel">
          <div className="toolbar">
            <b>Report dataset</b>
            <select value={reportType} onChange={(e) => setReportType(e.target.value as Kind)}>
              {(Object.keys(data) as Kind[]).map((k) => <option key={k} value={k}>{titles[k]}</option>)}
            </select>
            <span className="count">Preview · first 15 records</span>
          </div>
          <DataTable k={reportType} rows={filtered(reportType).slice(0, 15)} preview />
        </section>
      </>
    );
  }

  function ToolsView() {
    const q = query.trim().toLowerCase();
    const shown = tools.filter((t) => !q || `${t.name} ${t.category} ${t.url}`.toLowerCase().includes(q));
    // group by category (blank category -> "Tools")
    const groups = new Map<string, ToolRec[]>();
    shown.forEach((t) => {
      const key = t.category.trim() || "Tools";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(t);
    });
    const open = (url: string) => window.open(url, "_blank", "noopener,noreferrer");
    return (
      <>
        <Head title={titles.tools} description={descr.tools}
          actions={canEdit ? (
            <>
              <button className={manageTools ? "primary" : ""} disabled={tools.length === 0} onClick={() => setManageTools((v) => !v)}>
                {manageTools ? "✓ Done" : "⚙ Manage"}
              </button>
              <button className="primary" onClick={() => openToolModal()}>+ Add tool</button>
            </>
          ) : undefined} />
        {canEdit && manageTools && <div className="notice">Manage mode: click <b>Edit</b> or <b>Remove</b> on a card. Click <b>Done</b> when finished.</div>}
        {tools.length === 0 ? (
          <div className="empty">No tools yet.{canEdit ? " Click " : " Ask an editor to use "}<b>+ Add tool</b> to add one (logo, name &amp; link).</div>
        ) : shown.length === 0 ? (
          <div className="empty">No tools match “{query}”.</div>
        ) : (
          [...groups.entries()].map(([cat, list]) => (
            <section className="panel toolsection" key={cat}>
              <div className="panelhead"><h2>{cat}</h2><span className="count">{list.length} tool{list.length > 1 ? "s" : ""}</span></div>
              <div className="toolgrid">
                {list.map((t) => (
                  <div className={`toolcard ${canEdit && manageTools ? "managing" : ""}`} key={t.id}>
                    <button className="toollaunch" title={canEdit && manageTools ? "Open Manage actions below" : t.url}
                      onClick={() => (canEdit && manageTools ? openToolModal(t.id) : open(t.url))}>
                      <span className="toollogo">
                        {t.logo
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={t.logo} alt={t.name} />
                          : <span className="toolinitial">{t.name.slice(0, 2).toUpperCase()}</span>}
                      </span>
                      <span className="toolname">{t.name}</span>
                    </button>
                    {canEdit && manageTools && (
                      <div className="toolmanage">
                        <button className="mini" onClick={() => openToolModal(t.id)}>Edit</button>
                        <button className="mini danger" onClick={() => removeTool(t)}>Remove</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </>
    );
  }

  // Apply the server's (masked) config response to local state.
  const applyConfig = (saved: Config) => setConfig({ ...DEFAULT_CONFIG, ...saved });

  async function saveSection(section: "ldap" | "smtp" | "s3", values: Record<string, unknown>) {
    if (!(await ask({ title: `Save ${section.toUpperCase()} settings`, message: "Apply and store these integration settings?", confirmLabel: "Save" }))) return;
    try {
      const saved = await api.saveConfig({ [section]: values });
      applyConfig(saved);
      toast(section.toUpperCase() + " settings saved");
    } catch (e) { toast(e instanceof Error ? e.message : "Save failed"); }
  }

  async function runTest(target: "ldap" | "smtp" | "s3", values: Record<string, unknown>, extra: Record<string, unknown> = {}) {
    const isSend = extra.action === "send";
    if (!(await ask({ title: isSend ? "Send test email" : `Test ${target.toUpperCase()} connection`, message: isSend ? "Send a test email to the configured recipients?" : "Attempt a live connection with these settings?", confirmLabel: isSend ? "Send" : "Run test" }))) return;
    setTestBusy(target + (extra.action ? ":" + extra.action : ""));
    try {
      const res = await api.testIntegration(target, { [target]: values, ...extra });
      toast((res.ok ? "✓ " : "✗ ") + res.message);
    } catch (e) { toast(e instanceof Error ? e.message : "Test failed"); }
    finally { setTestBusy(""); }
  }

  const formValues = (id: string) => Object.fromEntries(new FormData(document.getElementById(id) as HTMLFormElement)) as Record<string, string>;
  const checked = (id: string, name: string) => ((document.getElementById(id) as HTMLFormElement).elements.namedItem(name) as HTMLInputElement).checked;

  function SettingsView() {
    const ldap = config.ldap, smtp = config.smtp, s3 = config.s3;
    return (
      <>
        <Head title="Settings" description={descr.settings} />
        <div className="subtabs">
          {([["reminder", "Reminders"], ["ldap", "LDAP"], ["smtp", "SMTP"], ["s3", "S3 Storage"], ["data", "Data"]] as const).map(([k, label]) => (
            <button key={k} className={settingsTab === k ? "active" : ""} onClick={() => setSettingsTab(k)}>{label}</button>
          ))}
        </div>
        {settingsTab === "reminder" && (
        <section className="panel">
          <div className="panelhead"><h2>Expiry reminder configuration</h2></div>
          <form className="setting" onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const a = Number((form.elements.namedItem("warnDays") as HTMLInputElement).value);
            const b = Number((form.elements.namedItem("earlyDays") as HTMLInputElement).value);
            if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a || b > 365) { toast("Use thresholds from 1–365, with early ≥ expiry."); return; }
            if (!(await ask({ title: "Save preferences", confirmLabel: "Save" }))) return;
            api.saveConfig({ days: a, early: b }).then(applyConfig).then(() => toast("Preferences saved")).catch((err) => toast(err instanceof Error ? err.message : "Save failed"));
          }}>
            <label htmlFor="warnDays">Expiring soon threshold (days)</label>
            <input id="warnDays" name="warnDays" type="number" min={1} max={365} defaultValue={config.days} />
            <label htmlFor="earlyDays">Early reminder threshold (days)</label>
            <input id="earlyDays" name="earlyDays" type="number" min={1} max={365} defaultValue={config.early} />
            <p>The Action Center uses these thresholds. Enable SMTP below to also email reminders.</p>
            <div><button className="primary" type="submit" disabled={!isAdmin}>Save preferences</button></div>
          </form>
        </section>
        )}
        {settingsTab === "data" && (
        <section className="panel">
          <div className="panelhead"><h2>Data management</h2></div>
          <div className="setting">
            <p>All records are stored in PostgreSQL. Export downloads the current inventory as JSON. Loading the sample dataset replaces all inventory with the original ~522-server demo snapshot (users and settings are kept).</p>
            <div className="actions">
              <button disabled={!isAdmin} onClick={() => download("DI-Inventory-backup.json", JSON.stringify({ data, config, diagrams }, null, 2), "application/json")}>Export JSON backup</button>
              <button disabled={!isAdmin} onClick={async () => { if (await ask({ title: "Load sample dataset", message: "Replace ALL current inventory with the sample demo dataset (~522 servers, licenses, SSL, proxies)? Users and settings are kept.", confirmLabel: "Load", danger: true })) { try { await fetch("/api/admin/reseed", { method: "POST" }); await reload(); setProjectFilter(""); setAppFilter(""); setPlatformFilter(""); setEnv(""); toast("Sample dataset loaded"); } catch { toast("Load failed"); } } }}>Load sample dataset</button>
            </div>
          </div>
        </section>
        )}
        {settingsTab === "ldap" && (
          <section className="panel">
            <div className="panelhead"><div><h2><Icon k="settings" /> LDAP / Active Directory</h2><div className="sub">Directory authentication and group mapping</div></div><Pill value={ldap.enabled ? "Enabled" : "Disabled"} /></div>
            <form id="ldap-form" className="setting integration" onSubmit={(e) => {
              e.preventDefault();
              const fd = formValues("ldap-form");
              saveSection("ldap", { enabled: checked("ldap-form", "enabled"), tls: checked("ldap-form", "tls"), url: fd.url, baseDN: fd.baseDN, bindDN: fd.bindDN, bindPassword: fd.bindPassword || "", userFilter: fd.userFilter, groupDN: fd.groupDN, defaultRole: fd.defaultRole });
            }}>
              <div className="fields">
                <label className="field checkfield wide"><input type="checkbox" name="enabled" defaultChecked={ldap.enabled} /> Enable LDAP authentication</label>
                <label className="field wide">LDAP / LDAPS server URL<input name="url" defaultValue={ldap.url} placeholder="ldaps://ad.corp.local:636" /></label>
                <label className="field">Base DN<input name="baseDN" defaultValue={ldap.baseDN} placeholder="DC=corp,DC=local" /></label>
                <label className="field">Bind DN / service account<input name="bindDN" defaultValue={ldap.bindDN} placeholder="CN=svc-ldap,OU=Svc,DC=corp,DC=local" /></label>
                <label className="field">Bind password<input type="password" name="bindPassword" autoComplete="off" placeholder={ldap.hasBindPassword ? "•••••• (leave blank to keep)" : "Service-account password"} /></label>
                <label className="field">User search filter<input name="userFilter" defaultValue={ldap.userFilter} /></label>
                <label className="field">Authorized group DN (optional)<input name="groupDN" defaultValue={ldap.groupDN} /></label>
                <label className="field">Default role for new LDAP users<select name="defaultRole" defaultValue={ldap.defaultRole}>{["Viewer", "Editor", "Admin"].map((x) => <option key={x}>{x}</option>)}</select></label>
                <label className="field checkfield wide"><input type="checkbox" name="tls" defaultChecked={ldap.tls} /> Verify TLS certificate</label>
              </div>
              <p>Credentials are encrypted at rest (AES-256-GCM). When enabled, users sign in with their directory username and password.</p>
              <div className="actions">
                <button className="primary" type="submit" disabled={!isAdmin}>Save LDAP settings</button>
                <button type="button" disabled={!isAdmin || testBusy === "ldap"} onClick={() => { const fd = formValues("ldap-form"); runTest("ldap", { url: fd.url, baseDN: fd.baseDN, bindDN: fd.bindDN, bindPassword: fd.bindPassword || "", userFilter: fd.userFilter, groupDN: fd.groupDN, tls: checked("ldap-form", "tls") }); }}>{testBusy === "ldap" ? "Testing…" : "Test connection"}</button>
              </div>
            </form>
          </section>
        )}
        {settingsTab === "smtp" && (
          <section className="panel">
            <div className="panelhead"><div><h2><Icon k="bell" /> SMTP Email</h2><div className="sub">Email relay for expiry notifications</div></div><Pill value={smtp.enabled ? "Enabled" : "Disabled"} /></div>
            <form id="smtp-form" className="setting integration" onSubmit={(e) => {
              e.preventDefault();
              const fd = formValues("smtp-form");
              const port = Number(fd.port);
              if (!Number.isInteger(port) || port < 1 || port > 65535) { toast("Enter a valid SMTP port"); return; }
              saveSection("smtp", { enabled: checked("smtp-form", "enabled"), host: fd.host, port, security: fd.security, sender: fd.sender, username: fd.username, password: fd.password || "", recipients: fd.recipients });
            }}>
              <div className="fields">
                <label className="field checkfield wide"><input type="checkbox" name="enabled" defaultChecked={smtp.enabled} /> Enable SMTP notifications</label>
                <label className="field">SMTP hostname<input name="host" defaultValue={smtp.host} placeholder="smtp.corp.local" /></label>
                <label className="field">SMTP port<input name="port" type="number" min={1} max={65535} defaultValue={smtp.port} /></label>
                <label className="field">Transport security<select name="security" defaultValue={smtp.security}>{["STARTTLS", "TLS", "None"].map((x) => <option key={x}>{x}</option>)}</select></label>
                <label className="field">From email address<input name="sender" defaultValue={smtp.sender} placeholder="di-inventory@corp.local" /></label>
                <label className="field">SMTP username (optional)<input name="username" defaultValue={smtp.username} autoComplete="off" /></label>
                <label className="field">SMTP password<input type="password" name="password" autoComplete="off" placeholder={smtp.hasPassword ? "•••••• (leave blank to keep)" : "SMTP password"} /></label>
                <label className="field wide">Default notification recipients<input name="recipients" defaultValue={smtp.recipients} placeholder="ops@corp.local, team@corp.local" /></label>
              </div>
              <p>Credentials are encrypted at rest. &ldquo;Send test email&rdquo; delivers to the default recipients above.</p>
              <div className="actions">
                <button className="primary" type="submit" disabled={!isAdmin}>Save SMTP settings</button>
                <button type="button" disabled={!isAdmin || testBusy.startsWith("smtp")} onClick={() => { const fd = formValues("smtp-form"); runTest("smtp", { host: fd.host, port: Number(fd.port), security: fd.security, sender: fd.sender, username: fd.username, password: fd.password || "", recipients: fd.recipients }); }}>{testBusy === "smtp" ? "Verifying…" : "Verify connection"}</button>
                <button type="button" disabled={!isAdmin || testBusy.startsWith("smtp")} onClick={() => { const fd = formValues("smtp-form"); runTest("smtp", { host: fd.host, port: Number(fd.port), security: fd.security, sender: fd.sender, username: fd.username, password: fd.password || "", recipients: fd.recipients }, { action: "send" }); }}>{testBusy === "smtp:send" ? "Sending…" : "Send test email"}</button>
              </div>
            </form>
          </section>
        )}
        {settingsTab === "s3" && (
        <section className="panel">
          <div className="panelhead"><div><h2><Icon k="server" /> S3 Object Storage</h2><div className="sub">Private bucket for certificate and key files</div></div><Pill value={s3.enabled ? "Enabled" : "Disabled"} /></div>
          <form id="s3-form" className="setting integration" onSubmit={(e) => {
            e.preventDefault();
            const fd = formValues("s3-form");
            saveSection("s3", { enabled: checked("s3-form", "enabled"), versioning: checked("s3-form", "versioning"), endpoint: fd.endpoint, region: fd.region, bucket: fd.bucket, prefix: fd.prefix, kms: fd.kms, accessKey: fd.accessKey, secretKey: fd.secretKey || "" });
          }}>
            <div className="fields">
              <label className="field checkfield wide"><input type="checkbox" name="enabled" defaultChecked={s3.enabled} /> Enable S3 uploads</label>
              <label className="field">S3 endpoint (optional)<input name="endpoint" defaultValue={s3.endpoint} placeholder="https://s3.ap-southeast-3.amazonaws.com or MinIO URL" /></label>
              <label className="field">Region<input name="region" defaultValue={s3.region} /></label>
              <label className="field">Private bucket name<input name="bucket" defaultValue={s3.bucket} placeholder="di-inventory-certs" /></label>
              <label className="field">Object key prefix<input name="prefix" defaultValue={s3.prefix} /></label>
              <label className="field">KMS key ARN / reference (optional)<input name="kms" defaultValue={s3.kms} /></label>
              <label className="field">Access key ID<input name="accessKey" defaultValue={s3.accessKey} autoComplete="off" /></label>
              <label className="field">Secret access key<input type="password" name="secretKey" autoComplete="off" placeholder={s3.hasSecretKey ? "•••••• (leave blank to keep)" : "Secret access key"} /></label>
              <label className="checkfield field wide"><input name="versioning" type="checkbox" defaultChecked={s3.versioning} /> Bucket versioning required</label>
            </div>
            <p>Use a private bucket with block-public-access, SSE-KMS and least-privilege IAM. The secret key is encrypted at rest and never returned to the browser.</p>
            <div className="actions">
              <button className="primary" type="submit" disabled={!isAdmin}>Save S3 configuration</button>
              <button type="button" disabled={!isAdmin || testBusy === "s3"} onClick={() => { const fd = formValues("s3-form"); runTest("s3", { endpoint: fd.endpoint, region: fd.region, bucket: fd.bucket, prefix: fd.prefix, kms: fd.kms, accessKey: fd.accessKey, secretKey: fd.secretKey || "" }); }}>{testBusy === "s3" ? "Testing…" : "Test S3 connection"}</button>
            </div>
          </form>
        </section>
        )}
      </>
    );
  }

  function UsersView() {
    const rows = users.filter((u) => !query || Object.values(u).some((v) => String(v).toLowerCase().includes(query.toLowerCase())));
    const userForm = (u: Partial<UserRec>, isNew: boolean) => (
      <form className="userform" onSubmit={async (e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        const source = isNew ? (v.source || "local") : (u.source || "local");
        if (isNew && source === "local" && !v.password) { toast("Password is required for local accounts."); return; }
        if (users.some((x) => x.username.toLowerCase() === v.username.toLowerCase() && x.id !== u.id)) { toast("Username already exists."); return; }
        if (!(await ask({ title: isNew ? "Add user" : "Save user", message: isNew ? `Create account "${v.username}" (${v.role})?` : `Save changes to "${v.username}"?`, confirmLabel: isNew ? "Add" : "Save" }))) return;
        const payload: Partial<UserRec> = { username: v.username, name: v.name, email: v.email, role: v.role, status: v.status };
        if (isNew) payload.source = source;
        if (v.password) payload.password = v.password;
        try {
          if (u.id) { const up = await api.updateUser(u.id, payload); setUsers((p) => p.map((x) => (x.id === u.id ? up : x))); }
          else { const created = await api.createUser(payload); setUsers((p) => [...p, created]); }
          setUserEdit(""); toast("User saved");
        } catch (err) { toast(err instanceof Error ? err.message : "Save failed"); }
      }}>
        {[["username", "Username"], ["name", "Full name"], ["email", "Email"]].map(([key, l]) => (
          <label className="field" key={key}>{l}<input name={key} defaultValue={String((u as Record<string, unknown>)[key] ?? "")} required={key !== "email"} type={key === "email" ? "email" : "text"} /></label>
        ))}
        <label className="field">Role<select name="role" defaultValue={u.role || "Viewer"}>{["Admin", "Editor", "Viewer"].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="field">Status<select name="status" defaultValue={u.status || "Active"}>{["Active", "Inactive"].map((x) => <option key={x}>{x}</option>)}</select></label>
        {isNew && <label className="field">Account type<select name="source" defaultValue="local"><option value="local">Local</option><option value="ldap">LDAP / Directory</option></select></label>}
        <label className="field">Password{isNew ? "" : " (blank = keep)"}<input name="password" type="password" autoComplete="new-password" placeholder={isNew ? "Required for local accounts" : "••••••"} /></label>
        <div><button type="submit" className="primary">Save</button> <button type="button" onClick={() => setUserEdit("")}>Cancel</button></div>
      </form>
    );
    return (
      <>
        <Head title="User Management" description="Role-based access control · local and directory accounts" actions={<button className="primary" disabled={!isAdmin} onClick={() => setUserEdit("new")}>+ Add user</button>} />
        <div className="notice">Admin manages settings, users and inventory. Editor manages inventory and uploads. Viewer is read-only. Access is enforced by the server on every request.</div>
        <section className="panel">
          <div className="panelhead"><h2>User list · {rows.length}</h2></div>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Username</th><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Source</th><th>Last login</th><th>Action</th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <React.Fragment key={u.id}>
                    <tr>
                      <td>{u.username}{u.id === user.id ? " (you)" : ""}</td><td>{u.name}</td><td>{u.email}</td><td><Pill value={u.role} /></td><td><Pill value={u.status} /></td>
                      <td><Pill value={u.source === "ldap" ? "LDAP" : "Local"} /></td>
                      <td className="sub">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "—"}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <button className="mini" disabled={!isAdmin} onClick={() => setUserEdit(u.id)}>Edit</button>{" "}
                        <button className="mini" disabled={!isAdmin || u.id === user.id} onClick={async () => { if (await ask({ title: "Delete user", message: `Delete user "${u.username}"? This cannot be undone.`, confirmLabel: "Delete", danger: true })) { try { await api.removeUser(u.id); setUsers((p) => p.filter((x) => x.id !== u.id)); toast("User deleted"); } catch (err) { toast(err instanceof Error ? err.message : "Delete failed"); } } }}>Delete</button>
                      </td>
                    </tr>
                    {userEdit === u.id && <tr className="detailrow"><td colSpan={8}>{userForm(u, false)}</td></tr>}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {userEdit === "new" && userForm({}, true)}
        </section>
        <section className="panel" style={{ marginTop: 10 }}>
          <div className="panelhead"><h2>Role permission matrix</h2></div>
          <table>
            <thead><tr><th>Permission</th><th>Admin</th><th>Editor</th><th>Viewer</th></tr></thead>
            <tbody>
              {[["View inventory / reports", "✓", "✓", "✓"], ["Edit inventory / renewal", "✓", "✓", "—"], ["Upload diagrams / certificate files", "✓", "✓", "—"], ["Manage users / roles", "✓", "—", "—"], ["Configure LDAP / SMTP / S3", "✓", "—", "—"]].map((r, i) => (
                <tr key={i}>{r.map((x, j) => <td key={j}>{x}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </section>
      </>
    );
  }

  // ---- Add / edit drawer ---------------------------------------------------
  function Drawer() {
    if (!modal) return null;
    const k = modal.kind;
    const existing = modal.id ? data[k].find((r) => r.id === modal.id) : undefined;
    const r: Rec = existing || { env: env || "", status: "Unverified", update: "Not reviewed", cert: "Unverified", key: "Unverified", csr: "Unverified", enabled: "Unknown" };
    return (
      <div className="overlay" onClick={(e) => { if ((e.target as HTMLElement).classList.contains("overlay")) setModal(null); }}>
        <div className="drawer" role="dialog" aria-modal="true" aria-label="Record details">
          <div className="drawerhead">
            <div><h2>{existing ? "Record details" : "Add record"} · {titles[k]}</h2><p>{existing?.id ? String(existing.id) : "New record"}</p></div>
            <button onClick={() => setModal(null)} aria-label="Close">✕</button>
          </div>
          {k === "ssl" && <div className="notice">Save the record, then expand Files / Details to upload certificate, key and CSR files (to S3 when configured).</div>}
          <form onSubmit={async (e) => {
            e.preventDefault();
            if (!(await ask({ title: existing ? "Save changes" : "Add record", message: `${existing ? "Save changes to" : "Add a new"} ${titles[k]} record?`, confirmLabel: existing ? "Save" : "Add" }))) return;
            const v = buildRecord(k, r, e.currentTarget);
            if (k === "license") v.updated = new Date().toISOString().slice(0, 10);
            await persist(k, v, !existing);
            setModal(null);
          }}>
            <div className="fields">{fieldInputs(k, r)}</div>
            {k === "license" && <ApprovalBox r={r} />}
            <div className="drawerfoot">
              <button type="button" onClick={() => setModal(null)}>Cancel</button>
              <button className="primary" type="submit">Save record</button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ---- role selector + bell count ------------------------------------------
  const alertCount = loaded ? allAlerts().length : 0;

  const notifications = () => { nav("dashboard"); requestAnimationFrame(() => document.querySelector(".alertpanel")?.scrollIntoView({ behavior: "smooth", block: "start" })); };

  // ---- environment options -------------------------------------------------
  const envOptions = useMemo(() => [...new Set(Object.values(data).flat().map((r) => norm(r.env)).filter(Boolean))].sort(), [data]);

  // ==========================================================================
  //  Layout
  // ==========================================================================
  return (
    <div className="layout">
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`} id="sidebar">
        <div className="brand">DI Inventory<small>DIGITAL INFRASTRUCTURE</small></div>
        <div className="navlabel">WORKSPACE</div>
        <nav id="nav">
          {navItems.map((k) => (
            <button key={k} className={`nav ${page === k ? "active" : ""}`} onClick={() => nav(k)}><Icon k={k} />{titles[k]}</button>
          ))}
        </nav>
        <div className="sidebarfooter"><b>Digital Infrastructure</b><br />Inventory Management System<br />Version 1.2</div>
      </aside>
      <div>
        <header className="top">
          <button className="mobile" onClick={() => setSidebarOpen((v) => !v)}>☰</button>
          <div className="search" id="searchbox">
            <span><Icon k="search" /></span>
            <input value={query} onChange={(e) => { setQuery(e.target.value); setPg(1); }} placeholder="Search inventory, hostname, license…" aria-label="Search inventory" />
          </div>
          <select aria-label="Environment" value={env} onChange={(e) => { setEnv(e.target.value); setPg(1); }}>
            <option value="">All environments</option>
            {envOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <span className="spacer" />
          <button aria-label="Notifications" onClick={notifications}><Icon k="bell" /> <b style={{ fontSize: 11, color: "#966900" }}>{alertCount}</b></button>
          <div className="profile">
            <button className="avatarbtn" aria-haspopup="menu" aria-expanded={userMenuOpen} title={user.name || user.username} onClick={() => setUserMenuOpen((v) => !v)}>
              <div className="avatar">{(user.name || user.username).slice(0, 2).toUpperCase()}</div>
            </button>
            {userMenuOpen && (
              <div className="profilemenu" role="menu">
                <div className="phead">
                  <b>{user.name || user.username}</b>
                  <small>{user.email || "No email set"}</small>
                  <div className="prole"><Pill value={user.role} /> <span className="sub">{user.source === "ldap" ? "Directory (LDAP)" : "Local account"}</span></div>
                </div>
                <button className="pitem" role="menuitem" onClick={() => { setUserMenuOpen(false); logout(); }}>↩ Sign out</button>
              </div>
            )}
          </div>
        </header>
        <main className="main" id="main">
          {!loaded ? (
            <div className="empty">Loading inventory from PostgreSQL…</div>
          ) : (
            <>
              {page === "dashboard" && <Dashboard />}
              {page === "report" && <Report />}
              {page === "settings" && <SettingsView />}
              {page === "users" && <UsersView />}
              {page === "diagram" && (
                <DiagramView
                  diagrams={diagrams} env={env} projectFilter={projectFilter} appFilter={appFilter} platformFilter={platformFilter} query={query}
                  selectedId={selectedDiagram} setSelectedId={setSelectedDiagram} canEdit={canEdit}
                  onAdd={addDiagram} onUpdateMeta={updateDiagram} onRemove={removeDiagram} toast={toast} confirm={ask}
                  scopeNode={<ScopeBar />}
                />
              )}
              {page === "tools" && ToolsView()}
              {(["license", "server", "ssl", "proxy"] as Kind[]).includes(page as Kind) && ListPage({ k: page as Kind })}
            </>
          )}
        </main>
      </div>
      <Drawer />
      {toolModal && (() => {
        const t = toolModal.id ? tools.find((x) => x.id === toolModal.id) : undefined;
        return (
          <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) { setToolModal(null); setToolLogo(""); } }}>
            <form className="drawer" role="dialog" aria-modal="true" onSubmit={saveTool}>
              <div className="drawerhead">
                <h2>{t ? "Edit tool" : "Add tool"}</h2>
                <button type="button" onClick={() => { setToolModal(null); setToolLogo(""); }}>✕</button>
              </div>
              <div className="toolpreview">
                <span className="toollogo lg">
                  {toolLogo
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={toolLogo} alt="logo preview" />
                    : <span className="toolinitial">LOGO</span>}
                </span>
                <div className="logocontrols">
                  <input id="toollogofile" type="file" accept="image/*" hidden onChange={onLogoFile} />
                  <button type="button" onClick={() => document.getElementById("toollogofile")?.click()}>Upload logo…</button>
                  {toolLogo && <button type="button" className="mini" onClick={() => setToolLogo("")}>Remove logo</button>}
                  <div className="sub">PNG, SVG or JPG · max 512 KB</div>
                </div>
              </div>
              <div className="fields">
                <label className="field wide">Tool name<input name="name" required defaultValue={t?.name || ""} placeholder="e.g. Jenkins Dev" /></label>
                <label className="field wide">Link (URL)<input name="url" required defaultValue={t?.url || ""} placeholder="https://jenkins.dev.corp.local" /></label>
                <label className="field wide">Category <span className="sub">(optional — groups the cards)</span><input name="category" defaultValue={t?.category || ""} placeholder="e.g. Jenkins, OCP CaaS" /></label>
              </div>
              <div className="drawerfoot">
                <button type="button" onClick={() => { setToolModal(null); setToolLogo(""); }}>Cancel</button>
                <button type="submit" className="primary">{t ? "Save tool" : "Add tool"}</button>
              </div>
            </form>
          </div>
        );
      })()}
      {confirmState && (
        <div className="overlay" style={{ justifyContent: "center", alignItems: "center" }} onClick={(e) => { if ((e.target as HTMLElement).classList.contains("overlay")) { confirmState.resolve(false); setConfirmState(null); } }}>
          <div className="confirmcard" role="dialog" aria-modal="true" aria-label={confirmState.title}>
            <h3>{confirmState.title}</h3>
            {confirmState.message && <p>{confirmState.message}</p>}
            <div className="actions">
              <button type="button" onClick={() => { confirmState.resolve(false); setConfirmState(null); }}>Cancel</button>
              <button type="button" className={confirmState.danger ? "danger" : "primary"} autoFocus onClick={() => { confirmState.resolve(true); setConfirmState(null); }}>{confirmState.confirmLabel || "Confirm"}</button>
            </div>
          </div>
        </div>
      )}
      {toastMsg && <div id="toast"><div className="toast" role="status">{toastMsg}</div></div>}
    </div>
  );
}
