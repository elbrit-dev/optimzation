import React, { useCallback, useRef, useState } from "react";

/**
 * "Download" pill for the doctor list page.
 *
 * Pulls EVERY doctor the signed-in user can see (not just the loaded page) and
 * saves an Excel file: one row per doctor per role-profile seat, with the
 * employee(s) sitting in that seat. Reads with the user's own token, so ERP's
 * permissions decide which doctors land in the file — a rep gets their own
 * doctors, an admin gets everyone.
 *
 * Paged by key, not by cursor: `after` together with a filter throws "Filter
 * must be a tuple or list" on our ERP (see DATAPROVIDER_VIEWS.md). So each
 * batch is sorted by name and asks for `name > last name seen`.
 */

const PILL_BASE =
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-gray-200 bg-white text-[11px] font-semibold text-slate-800 sm:gap-1.5 sm:text-xs";
const PILL_HEIGHT = { height: "1.75rem" };

const QUERY = `query DoctorListDownload($first: Int, $filter: [DBFilterInput]) {
  Leads(first: $first, filter: $filter, sortBy: {field: NAME, direction: ASC}) {
    edges { node {
      name lead_name city custom_specialty__name custom_category__name
      territory { name }
      custom_role_profile {
        role_profile_list__name department__name
        role_profile_list { custom_employee_id { employee employee_name } }
      }
    } }
  }
}`;

const DEFAULT_FILTER = [{ fieldname: "status", value: "ACTIVE", operator: "EQ" }];

function stripAuthScheme(token) {
  return String(token ?? "").trim().replace(/^(token|bearer)\s+/i, "");
}

function readToken(authToken) {
  const bound = stripAuthScheme(authToken);
  if (bound) return bound;
  try {
    return stripAuthScheme(window.localStorage.getItem("token"));
  } catch {
    return "";
  }
}

async function gql(erpUrl, token, variables) {
  const res = await fetch(erpUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: "token " + token,
    },
    body: JSON.stringify({ query: QUERY, variables }),
  });
  if (!res.ok) throw new Error(`ERP answered ${res.status}`);
  const payload = await res.json();
  if (payload?.errors?.length && !payload?.data?.Leads) {
    throw new Error(payload.errors[0]?.message || "GraphQL error");
  }
  return payload.data?.Leads;
}

/** Doctor → rows: one per distinct seat, a single blank-seat row if none. */
function toRows(node) {
  const base = {
    "Dr Code": node.name ?? "",
    "Dr Name": node.lead_name ?? "",
    "Dr City": node.city ?? "",
    "Dr HQ": node.territory?.name ?? "",
    Speciality: node.custom_specialty__name ?? "",
    Category: node.custom_category__name ?? "",
  };
  const seats = new Map();
  (Array.isArray(node.custom_role_profile) ? node.custom_role_profile : []).forEach((rp) => {
    const seat = rp?.role_profile_list__name;
    if (!seat || seats.has(seat)) return; // child rows are routinely duplicated
    const holders = rp.role_profile_list?.custom_employee_id;
    const people = (Array.isArray(holders) ? holders : holders ? [holders] : [])
      .filter((p) => p?.employee);
    seats.set(seat, {
      "Role Profile": seat,
      Department: rp.department__name ?? "",
      "Emp Name": people.map((p) => p.employee_name ?? p.employee).join(", "),
      "Emp Code": people.map((p) => p.employee).join(", "),
    });
  });
  if (seats.size === 0) {
    return [{ ...base, "Role Profile": "", Department: "", "Emp Name": "", "Emp Code": "" }];
  }
  return [...seats.values()].map((s) => ({ ...base, ...s }));
}

export default function DoctorListDownload({
  erpUrl = "https://erp.elbrit.org/api/method/graphql",
  authToken,
  label = "Download",
  fileName = "Doctor List",
  batchSize = 2000,
  filter,
  className,
}) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const runningRef = useRef(false);

  const run = useCallback(async () => {
    if (runningRef.current) return;
    const token = readToken(authToken);
    if (!erpUrl || !token) {
      setError("Not signed in to ERP");
      return;
    }
    runningRef.current = true;
    setBusy(true);
    setError("");
    setProgress("0");
    try {
      const rows = [];
      let doctors = 0;
      let last = null;
      const size = Math.max(100, Math.min(5000, Number(batchSize) || 2000));
      const base = Array.isArray(filter) && filter.length ? filter : DEFAULT_FILTER;
      // Guard against a server that ignores the key filter and repeats a batch.
      for (let guard = 0; guard < 500; guard += 1) {
        const page = await gql(erpUrl, token, {
          first: size,
          filter: last == null ? base : [...base, { fieldname: "name", operator: "GT", value: last }],
        });
        const nodes = (page?.edges ?? []).map((e) => e?.node).filter(Boolean);
        nodes.forEach((n) => { doctors += 1; rows.push(...toRows(n)); });
        setProgress(doctors.toLocaleString("en-IN"));
        const next = nodes.length ? nodes[nodes.length - 1].name : null;
        if (nodes.length < size || !next || next === last) break;
        last = next;
      }

      const XLSX = await import("xlsx");
      const sheet = XLSX.utils.json_to_sheet(rows, {
        header: ["Dr Code", "Dr Name", "Dr City", "Dr HQ", "Speciality", "Category",
          "Role Profile", "Department", "Emp Name", "Emp Code"],
      });
      sheet["!cols"] = [12, 28, 16, 18, 16, 10, 22, 28, 28, 14].map((wch) => ({ wch }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Doctors");
      const stamp = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(book, `${fileName} ${stamp}.xlsx`);
    } catch (e) {
      setError(e?.message || "Download failed");
    } finally {
      runningRef.current = false;
      setBusy(false);
      setProgress("");
    }
  }, [erpUrl, authToken, batchSize, filter, fileName]);

  return (
    <div className={`relative inline-flex shrink-0 ${className ?? ""}`}>
      <button
        type="button"
        onClick={run}
        disabled={busy}
        aria-label="Download full doctor list"
        title={error || "Download the full doctor list as Excel"}
        className={`${PILL_BASE} gap-1 px-2 hover:bg-gray-50 disabled:opacity-60 sm:px-2 ${error ? "border-red-300 text-red-700" : ""}`}
        style={PILL_HEIGHT}
      >
        <i
          className={`pi ${busy ? "pi-spin pi-spinner" : error ? "pi-exclamation-triangle" : "pi-download"} text-[10px] ${error ? "text-red-500" : "text-gray-500"}`}
          aria-hidden="true"
        />
        {busy ? (
          `${progress || "0"} doctors…`
        ) : (
          // Icon only on phones so the control row fits beside the search bar.
          <span className="hidden sm:inline">{error ? "Retry" : label}</span>
        )}
      </button>
    </div>
  );
}
