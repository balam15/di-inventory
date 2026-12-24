"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/lib/icons";
import { Head } from "@/components/common";
import { type DiagramRec, matchesEnv } from "@/lib/model";

// draw.io editor is vendored into this app's own static files (public/drawio),
// so it is served from our own origin — no separate service. Can be pointed at
// an external draw.io with NEXT_PUBLIC_DRAWIO_URL (e.g. http://host:8080).
const DRAWIO_BASE = (process.env.NEXT_PUBLIC_DRAWIO_URL || "/drawio").replace(/\/$/, "");

const BLANK_XML =
  '<mxfile><diagram name="Page-1"><mxGraphModel dx="800" dy="600" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';

function looksLikeDrawio(xml: string): boolean {
  return /<mxfile[\s>]/.test(xml) || /<mxGraphModel[\s>]/.test(xml);
}

export interface DiagramViewProps {
  diagrams: DiagramRec[];
  env: string;
  projectFilter: string;
  appFilter: string;
  platformFilter: string;
  query: string;
  selectedId: string;
  setSelectedId: (id: string) => void;
  canEdit: boolean;
  onAdd: (d: Partial<DiagramRec>) => Promise<DiagramRec | void>;
  onUpdateMeta: (id: string, meta: Partial<DiagramRec>) => void;
  onRemove: (id: string) => void;
  toast: (t: string) => void;
  confirm: (opts: { title: string; message?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
  scopeNode?: React.ReactNode;
}

export default function DiagramView(props: DiagramViewProps) {
  const { diagrams, env, projectFilter, appFilter, platformFilter, query, selectedId, setSelectedId, canEdit, onAdd, onUpdateMeta, onRemove, toast, confirm, scopeNode } = props;
  const [editingMeta, setEditingMeta] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const matchScope = useCallback(
    (r: DiagramRec) =>
      (!projectFilter || (r.project || "Unassigned") === projectFilter) &&
      (!appFilter || r.app === appFilter) &&
      (!platformFilter || r.platform === platformFilter),
    [projectFilter, appFilter, platformFilter]
  );

  const items = useMemo(
    () =>
      diagrams.filter(
        (d) =>
          matchesEnv(d as unknown as Record<string, unknown>, env) &&
          matchScope(d) &&
          (!query || `${d.name} ${d.project} ${d.app} ${d.env}`.toLowerCase().includes(query.toLowerCase()))
      ),
    [diagrams, env, matchScope, query]
  );
  const selected = items.find((d) => d.id === selectedId) || items[0];
  const selectedXml = selected?.xml || "";

  // Origin the draw.io iframe posts from (same origin when vendored locally).
  const drawioOrigin = useMemo(() => {
    if (typeof window === "undefined") return "*";
    if (/^https?:\/\//i.test(DRAWIO_BASE)) { try { return new URL(DRAWIO_BASE).origin; } catch { return "*"; } }
    return window.location.origin;
  }, []);

  const post = useCallback((msg: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify(msg), drawioOrigin);
  }, [drawioOrigin]);

  const persistXml = useCallback((id: string, xml: string) => {
    onUpdateMeta(id, { xml });
  }, [onUpdateMeta]);

  // draw.io embed protocol: load the selected diagram, persist on save/autosave.
  useEffect(() => {
    function onMsg(e: MessageEvent) {
      if (drawioOrigin !== "*" && e.origin !== drawioOrigin) return;
      let msg: { event?: string; xml?: string } | null = null;
      try { msg = typeof e.data === "string" ? JSON.parse(e.data) : null; } catch { return; }
      if (!msg || !msg.event) return;
      if (msg.event === "init") {
        post({ action: "load", autosave: canEdit ? 1 : 0, xml: selectedXml || BLANK_XML, title: selected?.name || "" });
      } else if ((msg.event === "autosave" || msg.event === "save") && canEdit && selected && msg.xml) {
        const xml = msg.xml;
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => persistXml(selected.id, xml), msg.event === "save" ? 0 : 1200);
        if (msg.event === "save") toast("Diagram saved");
      }
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [selected, selectedXml, canEdit, post, persistXml, toast, drawioOrigin]);

  const editorSrc = useMemo(() => {
    const base = `${DRAWIO_BASE}/index.html?embed=1&proto=json&spin=1&libraries=1&ui=min&noExitBtn=1`;
    return canEdit ? base : `${base}&chromeless=1`;
  }, [canEdit]);

  function download(name: string, content: string) {
    const url = URL.createObjectURL(new Blob([content], { type: "application/xml" }));
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function newDiagram() {
    if (!(await confirm({ title: "Create new diagram", message: "Start a new blank diagram?", confirmLabel: "Create" }))) return;
    const created = await onAdd({
      name: "Untitled diagram", filename: "untitled.drawio",
      app: appFilter || "Unassigned", project: projectFilter || "Unassigned",
      platform: platformFilter || "", env: env || "ALL", xml: BLANK_XML,
    });
    if (created && "id" in created) { setSelectedId((created as DiagramRec).id); setEditingMeta(true); }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      if (f.size > 5 * 1024 * 1024) throw Error("File limit is 5 MB");
      const xml = await f.text();
      if (!looksLikeDrawio(xml)) throw Error("Not a Draw.io file (.drawio / .xml)");
      if (!(await confirm({ title: "Import diagram", message: `Import "${f.name}" as a new diagram?`, confirmLabel: "Import" }))) return;
      const created = await onAdd({
        name: f.name.replace(/\.(drawio|xml)$/i, ""), filename: f.name,
        app: appFilter || "Unassigned", project: projectFilter || "Unassigned",
        platform: platformFilter || "", env: env || "ALL", xml,
      });
      if (created && "id" in created) { setSelectedId((created as DiagramRec).id); setEditingMeta(false); }
    } catch (error) {
      toast("Cannot import: " + (error as Error).message);
    }
  }

  function fullscreen() {
    const panel = document.querySelector(".diagramcanvas") as HTMLElement & { requestFullscreen?: () => Promise<void> } | null;
    if (document.fullscreenElement) document.exitFullscreen();
    else panel?.requestFullscreen?.().catch(() => toast("Fullscreen unavailable"));
  }

  return (
    <>
      <Head
        title="Inventory Diagram"
        description="Draw and manage architecture diagrams with the built-in Draw.io editor."
        actions={
          <>
            <button disabled={!canEdit} onClick={() => fileRef.current?.click()}>↑ Import</button>
            <button className="primary" disabled={!canEdit} onClick={newDiagram}>+ New diagram</button>
            <input ref={fileRef} type="file" accept=".drawio,.xml" hidden onChange={onFile} />
          </>
        }
      />
      {scopeNode}
      <div className="diagramlayout">
        <section className="panel">
          <div className="panelhead"><h2>Diagram library · {items.length}</h2></div>
          <div className="diagramlist">
            {items.length ? items.map((d) => (
              <button key={d.id} className={`diagramitem ${selected?.id === d.id ? "chosen" : ""}`} onClick={() => { setSelectedId(d.id); setEditingMeta(false); }}>
                <Icon k="diagram" />
                <div>
                  <b>{d.name}</b>
                  <div className="sub">{d.project || "Unassigned"} / {d.app} · {d.env}</div>
                </div>
              </button>
            )) : <div className="empty">No diagrams yet. Click <b>+ New diagram</b> to start drawing.</div>}
          </div>
        </section>
        <section className="panel diagramcanvas">
          <div className="panelhead">
            <div>
              <h2>{selected?.name || "No diagram selected"}</h2>
              <div className="sub">{selected ? `${selected.filename}${canEdit ? " · changes save automatically" : " · read-only"}` : "Create or pick a diagram"}</div>
            </div>
            {selected ? (
              <div className="actions">
                <button onClick={() => download(selected.filename || "diagram.drawio", selected.xml)}>Download</button>
                <button disabled={!canEdit} onClick={() => setEditingMeta((v) => !v)}>Edit details</button>
                <button onClick={fullscreen}>⛶ Fullscreen</button>
                <button disabled={!canEdit} onClick={async () => { if (await confirm({ title: "Remove diagram", message: `Delete "${selected.name}"? This cannot be undone.`, confirmLabel: "Delete", danger: true })) { onRemove(selected.id); setSelectedId(""); } }}>Remove</button>
              </div>
            ) : null}
          </div>
          <div className="diagramstage">
            {selected ? (
              <iframe
                key={selected.id}
                ref={iframeRef}
                className="drawioframe"
                title="Draw.io editor"
                src={editorSrc}
              />
            ) : (
              <div className="empty">Select a diagram from the library, or create a new one to start drawing.</div>
            )}
          </div>
        </section>
      </div>
      {editingMeta && selected && (
        <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) setEditingMeta(false); }}>
          <form
            className="drawer"
            role="dialog"
            aria-modal="true"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              if (!(await confirm({ title: "Save details", confirmLabel: "Save" }))) return;
              onUpdateMeta(selected.id, { name: v.name, project: v.project, platform: v.platform, app: v.app, env: (v.env || "ALL").toUpperCase() });
              setEditingMeta(false);
              toast("Diagram details saved");
            }}
          >
            <div className="drawerhead">
              <h2>Diagram details</h2>
              <button type="button" onClick={() => setEditingMeta(false)}>✕</button>
            </div>
            <div className="fields">
              <label className="field wide">Diagram name<input name="name" required defaultValue={selected.name} /></label>
              <label className="field">Project<input name="project" defaultValue={selected.project || "Unassigned"} /></label>
              <label className="field">Platform<input name="platform" defaultValue={selected.platform || ""} /></label>
              <label className="field">Application (match inventory)<input name="app" required defaultValue={selected.app} /></label>
              <label className="field">Environment<input name="env" defaultValue={selected.env} /></label>
            </div>
            <div className="drawerfoot">
              <button type="button" onClick={() => setEditingMeta(false)}>Cancel</button>
              <button className="primary" type="submit">Save details</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
