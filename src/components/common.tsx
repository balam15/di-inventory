import React from "react";
import { Icon } from "@/lib/icons";
import {
  type Rec, type Kind, type Config, pillClass, stateOf, reminder, val, fmt, group,
} from "@/lib/model";

export function Pill({ value }: { value: unknown }) {
  const x = String(value ?? "Unknown");
  return <span className={`pill ${pillClass(x)}`}>{x}</span>;
}

export function DemoTag() {
  return <span className="demo-tag">DEMO</span>;
}

export function Stat({
  k, label, n, sub, onClick,
}: {
  k: string; label: string; n: number; sub: string; onClick?: () => void;
}) {
  return (
    <div
      className="stat"
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick?.(); }
      }}
    >
      <div className="ico"><Icon k={k} /></div>
      <div className="label">{label}</div>
      <div className="number">{fmt(n)}</div>
      <small>{sub}</small>
    </div>
  );
}

export function Bars({ items }: { items: [string, number][] }) {
  const max = Math.max(1, ...items.map((x) => x[1]));
  if (!items.length) return <div className="empty">No data</div>;
  return (
    <>
      {items.map(([k, n], i) => (
        <div className="barrow" key={i}>
          <span title={k}>{k.length > 17 ? k.slice(0, 16) + "…" : k}</span>
          <div className="track"><div className="fill" style={{ width: `${(n / max) * 100}%` }} /></div>
          <b className="right">{fmt(n)}</b>
        </div>
      ))}
    </>
  );
}

const DONUT_COLORS: Record<string, string> = {
  Active: "#28a467", Expired: "#dc4b42", "Expiring soon": "#e6ae22", Unknown: "#a6afb8", "No SSL": "#d9dee3",
};

export function Donut({ counts }: { counts: Record<string, number> }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  let pos = 0;
  const segments = Object.entries(counts).map(([k, n]) => {
    const start = pos;
    pos += (n / (total || 1)) * 100;
    return `${DONUT_COLORS[k] || "#8292a3"} ${start}% ${pos}%`;
  });
  return (
    <div className="donutarea">
      <div className="donut" style={{ background: total ? `conic-gradient(${segments.join(",")})` : "#eceff1" }}>
        <div>
          {total}
          <small style={{ fontSize: 10, fontWeight: 400, color: "#687480" }}>records</small>
        </div>
      </div>
      <div className="legend">
        {Object.entries(counts).map(([k, n]) => (
          <span key={k}>
            <i className="dot" style={{ background: DONUT_COLORS[k] || "#8292a3" }} />
            {k} · <b>{n}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Charts({
  serverRows, licenseCounts, sslCounts,
}: {
  serverRows: Rec[]; licenseCounts: Record<string, number>; sslCounts: Record<string, number>;
}) {
  return (
    <div className="chartgrid">
      <div className="chart">
        <h3>Resources by environment</h3>
        <Bars items={group(serverRows, "env").slice(0, 9)} />
      </div>
      <div className="chart">
        <h3>License lifecycle</h3>
        <Donut counts={licenseCounts} />
      </div>
      <div className="chart">
        <h3>SSL lifecycle</h3>
        <Donut counts={sslCounts} />
      </div>
    </div>
  );
}

// Faithful port of cell(k,r,key) including the v1.2 overrides.
export function CellValue({ k, r, colKey, config }: { k: Kind; r: Rec; colKey: string; config: Config }) {
  if (colKey === "platform") return r.platform ? <span className="pill blue">{String(r.platform)}</span> : <>—</>;
  if (colKey === "project") {
    const p = (r.project as string) || "Unassigned";
    return <span className={`pill ${p === "Unassigned" ? "" : "blue"}`}>{p}</span>;
  }
  if (colKey === "approval") {
    const n = (["apTech", "apBudget", "apFPPB", "apManagement", "apProcurement", "apPO"]).filter((f) => r[f] === "Yes").length;
    return <span className={`pill ${n === 6 ? "good" : n ? "warn" : ""}`}>{n}/6 approved</span>;
  }
  if (k === "ssl" && ["cert", "key", "csr"].includes(colKey) && r["file_" + colKey]) return <Pill value="Upload pending" />;

  if (colKey === "state" || colKey === "status") return <Pill value={stateOf(k, r, config)} />;
  if (["env", "update", "cert", "key", "csr"].includes(colKey)) return <Pill value={r[colKey] || "Unknown"} />;
  if (colKey === "reminder") return <>{val(reminder(r, config))}</>;
  if (colKey === "host") return <><span className="strong">{val(r.host || r.app)}</span>{r.source === "DEMO" ? <> <DemoTag /></> : null}</>;
  if (colKey === "app") return <><span className="strong">{val(r.app)}</span>{r.source === "DEMO" ? <> <DemoTag /></> : null}</>;
  if (colKey === "expiry") return <>{r.expiry ? String(r.expiry) : "—"}</>;
  return <>{val(r[colKey])}</>;
}

export function Head({ title, description, actions }: { title: string; description: string; actions?: React.ReactNode }) {
  return (
    <>
      <div className="crumb">Workspace / {title}</div>
      <div className="pagehead">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className="actions">{actions}</div>
      </div>
    </>
  );
}
