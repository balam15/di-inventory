// Real LDAP / Active Directory integration (ldapts).
// Used for directory-backed login and the Settings "Test connection" button.
import { Client } from "ldapts";
import type { LdapCfg } from "@/lib/config";

/** Escape a value used inside an LDAP search filter (RFC 4515). */
function esc(v: string): string {
  return v.replace(/[\\*()\0]/g, (c) => "\\" + c.charCodeAt(0).toString(16).padStart(2, "0"));
}

function newClient(cfg: LdapCfg): Client {
  return new Client({
    url: cfg.url,
    tlsOptions: { rejectUnauthorized: cfg.tls },
    timeout: 8000,
    connectTimeout: 8000,
  });
}

export interface LdapResult {
  dn: string;
  attributes: Record<string, unknown>;
  groups: string[];
}

/** Bind as the service account and run a base search — validates config. */
export async function ldapTest(cfg: LdapCfg): Promise<{ ok: boolean; message: string }> {
  if (!cfg.url) return { ok: false, message: "LDAP URL is required." };
  const client = newClient(cfg);
  try {
    if (cfg.bindDN) await client.bind(cfg.bindDN, cfg.bindPassword);
    const { searchEntries } = await client.search(cfg.baseDN || "", { scope: "base", filter: "(objectClass=*)", sizeLimit: 1 });
    return { ok: true, message: `Connected to ${cfg.url}. Base entry reachable (${searchEntries.length} returned).` };
  } catch (e) {
    return { ok: false, message: ldapErr(e) };
  } finally {
    await safeUnbind(client);
  }
}

/** Authenticate a user: bind service account, find the user, re-bind as them. */
export async function ldapAuthenticate(cfg: LdapCfg, username: string, password: string): Promise<LdapResult | null> {
  if (!password) return null;
  const client = newClient(cfg);
  try {
    if (cfg.bindDN) await client.bind(cfg.bindDN, cfg.bindPassword);
    const filter = (cfg.userFilter || "(sAMAccountName={username})").replace(/\{username\}/g, esc(username));
    const { searchEntries } = await client.search(cfg.baseDN || "", {
      scope: "sub",
      filter,
      attributes: ["dn", "cn", "mail", "displayName", "memberOf", "sAMAccountName"],
      sizeLimit: 2,
    });
    if (!searchEntries.length) return null;
    const entry = searchEntries[0];
    const userDN = entry.dn;

    // Verify the password by binding as the user.
    const userClient = newClient(cfg);
    try {
      await userClient.bind(userDN, password);
    } catch {
      return null; // bad credentials
    } finally {
      await safeUnbind(userClient);
    }

    const groups = ([] as string[]).concat((entry.memberOf as string | string[]) || []);
    // Optional authorized-group gate.
    if (cfg.groupDN && !groups.some((g) => g.toLowerCase() === cfg.groupDN.toLowerCase())) {
      return null;
    }
    return { dn: userDN, attributes: entry as unknown as Record<string, unknown>, groups };
  } catch {
    return null;
  } finally {
    await safeUnbind(client);
  }
}

async function safeUnbind(client: Client) {
  try { await client.unbind(); } catch { /* ignore */ }
}

function ldapErr(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timeout/i.test(m)) return `Cannot reach LDAP server: ${m}`;
  if (/invalid credentials/i.test(m)) return "Bind failed: invalid service-account credentials.";
  return m;
}
