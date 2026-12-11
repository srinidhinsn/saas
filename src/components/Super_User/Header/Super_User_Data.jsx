import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import axios from "axios";
import * as XLSX from "xlsx";
import { Search, Download, ArrowLeft, Store, ArrowUpRight, ChevronUp, ChevronDown } from "lucide-react";
import Order_Place from "../../Super_User/Order_Place/Order_Place";

/* ─── Export (logic unchanged) ───────────────────────────── */
const exportToExcel = (clients, realm, activeClientId) => {
  try {
    const today = new Date().toLocaleDateString();
    const rows = [
      ["Realm", realm],
      ["Total Tenants", clients.length],
      ["Export Date", today],
      [],
      ["Tenant Name", "Realm", "Status"],
    ];
    clients.forEach((c) =>
      rows.push([c.name, c.realm, activeClientId === c.id ? "Active" : "Inactive"])
    );
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [{ wch: 25 }, { wch: 15 }, { wch: 12 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Tenants Summary");
    XLSX.writeFile(wb, `Tenants_${realm}_${new Date().toISOString().split("T")[0]}.xlsx`);
    return true;
  } catch (err) {
    console.error("Export failed:", err);
    return false;
  }
};

/* ─── Small pieces ───────────────────────────────────────── */
const Avatar = ({ name }) => {
  const initials = (name || "?").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-ui font-bold
                    bg-brand-soft text-brand-dark border border-brand-line">
      {initials}
    </div>
  );
};

const Toast = ({ message, onDone }) => {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 3000);
    return () => clearTimeout(t);
  }, [message, onDone]);
  if (!message) return null;
  return (
    <div className="fixed top-5 right-5 z-[1400] flex items-center gap-2 px-4 py-3 rounded-panel bg-brand-light border border-brand-line shadow-soft text-brand-dark text-ui font-bold">
      <span className="w-2 h-2 rounded-full bg-brand" />
      {message}
    </div>
  );
};

const SortTh = ({ label, field, sort, onSort, className = "" }) => {
  const on = sort.field === field;
  return (
    <th className={`px-4 py-3 text-left text-ui font-bold text-brand-dark ${className}`}>
      <button type="button" onClick={() => onSort(field)} className="inline-flex items-center gap-1 hover:text-brand">
        {label}
        {on ? (sort.dir === "asc" ? <ChevronUp size={14} /> : <ChevronDown size={14} />) : <ChevronDown size={14} className="opacity-30" />}
      </button>
    </th>
  );
};

/* ═══════════════════════════════════════════════════════════
   Super_User_Data — realm chips on top, tenant table, then POS
═══════════════════════════════════════════════════════════ */
const Super_User_Data = ({ clientId, token, screenIds }) => {
  const [allClients, setAllClients] = useState([]);
  const [realmList, setRealmList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedRealm, setSelectedRealm] = useState(
    () => localStorage.getItem("selected_client_realm") || "all"
  );
  const [activeClient, setActiveClient] = useState(null);
  const [toastMsg, setToastMsg] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sort, setSort] = useState({ field: "name", dir: "asc" });
  const tokenRef = useRef(token);
  useEffect(() => { tokenRef.current = token; }, [token]);

  const sameRealm = (c, r) => String(c.realm || "").toLowerCase() === String(r).toLowerCase();

  const clients = useMemo(
    () => (!selectedRealm || selectedRealm === "all" ? allClients : allClients.filter((c) => sameRealm(c, selectedRealm))),
    [allClients, selectedRealm]
  );

  const countFor = (r) => (r === "all" ? allClients.length : allClients.filter((c) => sameRealm(c, r)).length);

  /* follow realm changes made elsewhere */
  useEffect(() => {
    const onStorage = () => setSelectedRealm(localStorage.getItem("selected_client_realm") || "all");
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  /* load realms + tenants (logic unchanged, plus realm list) */
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setLoading(true);
        const base = import.meta.env.VITE_API_USER_SERVICE_URL;
        const headers = () => ({
          Authorization: `Bearer ${localStorage.getItem("access_token") || tokenRef.current}`,
        });
        const failed = [];

        const rr = await axios.get(`${base}/${clientId}/users/realms?realm=realm`, { headers: headers() });
        const realms = rr.data.data.realms || [];

        const results = await Promise.all(
          realms.map((r) =>
            axios
              .get(`${base}/${clientId}/users/realm?realm=${r}`, { headers: headers() })
              .then((x) => (x.data.data.clients || []).map((c) => ({ ...c, realm: c.realm || r })))
              .catch(() => { failed.push(r); return []; })
          )
        );
        const list = [...new Map(results.flat().map((c) => [c.id, c])).values()];

        if (cancelled) return;
        setRealmList(realms);
        setAllClients(list);

        const saved = localStorage.getItem("selected_client_realm");
        if (!saved || (saved !== "all" && !realms.includes(saved))) {
          const initial = realms[0] || "all";
          setSelectedRealm(initial);
          localStorage.setItem("selected_client_realm", initial);
        }
        if (failed.length) setToastMsg(`Could not load realm: ${failed.join(", ")}`);
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [clientId]);

  /* active client from localStorage */
  useEffect(() => {
    const sync = () => {
      const id = localStorage.getItem("selected_client_id");
      const name = localStorage.getItem("selected_client_name");
      setActiveClient(id ? { id, name } : null);
    };
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("selected-client-changed", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("selected-client-changed", sync);
    };
  }, []);

  const handleEnter = useCallback((id, name) => {
    localStorage.setItem("selected_client_id", id);
    localStorage.setItem("selected_client_name", name);
    window.dispatchEvent(new Event("selected-client-changed"));
    setActiveClient({ id, name });
  }, []);

  const handleLeave = () => {
    localStorage.removeItem("selected_client_id");
    localStorage.removeItem("selected_client_name");
    window.dispatchEvent(new Event("selected-client-changed"));
    setActiveClient(null);
  };

  const changeRealm = (r) => {
    setSelectedRealm(r);
    localStorage.setItem("selected_client_realm", r);
    localStorage.removeItem("selected_client_id");
    localStorage.removeItem("selected_client_name");
    window.dispatchEvent(new Event("storage"));
    setActiveClient(null);
  };

  const onSort = (field) =>
    setSort((s) => (s.field === field ? { field, dir: s.dir === "asc" ? "desc" : "asc" } : { field, dir: "asc" }));

  /* filter + sort — everything on one page, no pagination */
  const rows = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const list = clients.filter((c) => (c.name || "").toLowerCase().includes(q));
    const k = sort.field;
    list.sort((a, b) => String(a[k] || "").localeCompare(String(b[k] || ""), undefined, { sensitivity: "base" }));
    return sort.dir === "asc" ? list : list.reverse();
  }, [clients, searchQuery, sort]);

  const handleExport = () => {
    setExporting(true);
    setTimeout(() => {
      const ok = exportToExcel(rows, selectedRealm, activeClient?.id);
      setToastMsg(ok ? "Excel file downloaded" : "Export failed. Please try again.");
      setExporting(false);
    }, 300);
  };

  /* POS must always open with super_user_v1 */
  const posScreenIds = screenIds?.includes("super_user_v1")
    ? screenIds
    : [...(screenIds || []), "super_user_v1"];

  const activeRealm = allClients.find((c) => c.id === activeClient?.id)?.realm;

  return (
    <div className="h-[calc(100dvh-var(--header-h,4rem)-var(--footer-h,0px))] bg-canvas font-inter text-ink flex flex-col overflow-hidden">
      <Toast message={toastMsg} onDone={() => setToastMsg("")} />

      {/* ══════════ TOP: realm chips ══════════ */}
      {!activeClient?.id && (
      <div className="shrink-0 bg-surface border-b border-line px-3 sm:px-5 py-3">
        <div className="flex gap-2 overflow-x-auto scrollbar-hide">
          {loading && realmList.length === 0 &&
            [1, 2, 3, 4].map((i) => <div key={i} className="h-10 w-28 rounded-full bg-brand-soft animate-pulse shrink-0" />)}
          {(realmList.length > 0 ? ["all", ...realmList] : []).map((r) => {
            const on = r === selectedRealm;
            return (
              <button
                key={r}
                type="button"
                onClick={() => changeRealm(r)}
                aria-pressed={on}
                className={`shrink-0 flex items-center gap-2 h-10 pl-4 pr-3 rounded-full border text-ui font-bold capitalize transition-colors
                  ${on ? "bg-brand text-white border-brand shadow-button" : "bg-surface text-ink-soft border-line hover:border-brand-ring hover:text-brand-dark"}`}
              >
                {r}
                <span className={`min-w-[1.5rem] h-6 px-1.5 rounded-full grid place-items-center text-micro font-bold
                  ${on ? "bg-white/25 text-white" : "bg-brand-light text-brand-dark"}`}>
                  {countFor(r)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* ══════════ TENANT TABLE (all on one page) ══════════ */}
      {!activeClient?.id && (
        <div className="flex-1 min-h-0 p-3 sm:p-5">
          <section className="h-full flex flex-col bg-surface border border-line rounded-panel shadow-panel overflow-hidden">

            {/* Panel header */}
            <div className="shrink-0 flex flex-wrap items-center gap-3 px-4 pt-4 pb-3">
              <div className="mr-auto min-w-0">
                <h2 className="text-panel-title text-brand-dark capitalize truncate">
                  {selectedRealm === "all" ? "All Tenants" : `${selectedRealm} Tenants`}
                </h2>
                <p className="text-ui-sm text-ink-muted">Select a tenant to open its order screen</p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search tenants"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="ui-input"
                />
              </div>
              <button
                type="button"
                className="ui-btn ui-btn-config gap-1.5"
                onClick={handleExport}
                disabled={exporting || loading || rows.length === 0}
                title="Export to Excel"
              >
                <Download size={15} /> <span className="hidden sm:inline">Export</span>
              </button>
            </div>

            {/* Table */}
            <div className="flex-1 min-h-0 overflow-auto px-4">
              <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-ui">
                <thead>
                  <tr>
                    <th className="sticky top-0 z-10 bg-brand-light rounded-l-panel px-4 py-3 text-left text-ui font-bold text-brand-dark w-14">#</th>
                    <SortTh label="Tenant name" field="name" sort={sort} onSort={onSort} className="sticky top-0 z-10 bg-brand-light" />
                    <SortTh label="Realm" field="realm" sort={sort} onSort={onSort} className="sticky top-0 z-10 bg-brand-light hidden sm:table-cell" />
                    <th className="sticky top-0 z-10 bg-brand-light px-4 py-3 text-left text-ui font-bold text-brand-dark hidden lg:table-cell">Tenant ID</th>
                    <th className="sticky top-0 z-10 bg-brand-light rounded-r-panel px-4 py-3 text-right text-ui font-bold text-brand-dark">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loading &&
                    Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={5} className="px-4 py-3 border-b border-line-soft">
                          <div className="h-8 rounded-lg bg-brand-soft animate-pulse" />
                        </td>
                      </tr>
                    ))}

                  {!loading && rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-16 text-center">
                        <div className="w-12 h-12 mx-auto rounded-full bg-brand-light border border-brand-line grid place-items-center mb-2">
                          <Store size={20} className="text-brand" />
                        </div>
                        <p className="text-body font-bold text-brand-dark">No tenants found</p>
                        <p className="text-ui text-ink-muted">Pick another realm or clear the search.</p>
                      </td>
                    </tr>
                  )}

                  {!loading &&
                    rows.map((c, i) => (
                      <tr
                        key={c.id}
                        onClick={() => handleEnter(c.id, c.name)}
                        className="group cursor-pointer odd:bg-surface even:bg-canvas hover:bg-brand-light transition-colors"
                      >
                        <td className="px-4 py-3 border-b border-line-soft text-ink-muted">{i + 1}</td>
                        <td className="px-4 py-3 border-b border-line-soft">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar name={c.name} />
                            <div className="min-w-0">
                              <p className="font-bold text-ink truncate">{c.name}</p>
                              <p className="text-ui-sm text-ink-muted capitalize sm:hidden">{c.realm}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 border-b border-line-soft hidden sm:table-cell">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-state-vacant-bg text-state-vacant text-micro font-bold capitalize">
                            {c.realm}
                          </span>
                        </td>
                        <td className="px-4 py-3 border-b border-line-soft hidden lg:table-cell font-mono text-ui-sm text-ink-muted">
                          <span className="block max-w-[14rem] truncate">{c.id}</span>
                        </td>
                        <td className="px-4 py-3 border-b border-line-soft text-right">
                          <span className="inline-flex items-center gap-1 text-ui font-bold text-brand-dark group-hover:text-brand">
                            Open POS <ArrowUpRight size={15} />
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {/* Footer count */}
            <div className="shrink-0 px-4 py-2.5 border-t border-line-soft text-ui-sm text-ink-muted">
              Showing {rows.length} of {clients.length} tenant{clients.length !== 1 ? "s" : ""}
            </div>
          </section>
        </div>
      )}

      {/* ══════════ POS ══════════ */}
      {activeClient?.id && (
        <>
          <div className="shrink-0 bg-surface border-b border-line px-3 sm:px-5 py-2 flex items-center gap-3">
            <button type="button" onClick={handleLeave} aria-label="Back to tenant list"
              className="ui-btn !h-9 gap-1.5 shrink-0">
              <ArrowLeft size={16} /> <span className="hidden sm:inline">Tenants</span>
            </button>
            <Avatar name={activeClient.name} />
            <div className="min-w-0">
              <p className="text-body font-extrabold text-ink truncate leading-tight">{activeClient.name}</p>
              <p className="text-ui-sm text-ink-muted capitalize truncate">{activeRealm || selectedRealm}</p>
            </div>

            {/* quick switch */}
            <select
              value={activeClient.id}
              onChange={(e) => {
                const c = allClients.find((x) => x.id === e.target.value);
                if (c) handleEnter(c.id, c.name);
              }}
              className="ml-auto h-9 max-w-[45%] sm:max-w-[16rem] rounded-button-sm border border-brand-line bg-surface text-ui font-semibold text-ink px-2 focus:outline-none focus:border-brand-ring"
              aria-label="Switch tenant"
            >
              {rows.some((c) => c.id === activeClient.id) ? null : (
                <option value={activeClient.id}>{activeClient.name}</option>
              )}
              {rows.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          <div className="flex-1 min-h-0">
            <Order_Place
              key={activeClient.id}              /* remount on tenant switch */
              embedded
              clientId={activeClient.id}
              token={token}
              onOrderUpdate={() => {}}
              realm={activeRealm || (selectedRealm === "all" ? undefined : selectedRealm)}
              screenIds={posScreenIds}
            />
          </div>
        </>
      )}
    </div>
  );
};

export default Super_User_Data;