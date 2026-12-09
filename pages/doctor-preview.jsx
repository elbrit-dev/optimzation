/**
 * TEMPORARY, LOCAL ONLY — /doctor-preview. DELETE BEFORE THE FINAL COMMIT.
 *
 * The new Doctor List exactly as the /doctor-new Plasmic copy page will run it,
 * without Plasmic: the same list engine (Elbrit DataProvider (Views)) on the
 * same "Doctors" query, with the Studio settings for /doctor-new. Everything
 * not named in those settings is copied from the live Doctor page.
 *
 * ERP URL and Auth Token come the way the Doctor page gets them: the fixed ERP
 * GraphQL address, and the signed-in user's own token from localStorage
 * "token". Sign in on this localhost first.
 *
 * Renders nothing unless NODE_ENV is "development".
 */
import Head from "next/head";
import { useRouter } from "next/router";
import { useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import DataProviderViews from "@/app/datatable/components/DataProviderViews";
import DataView from "@/app/datatable/components/DataView";
import { useSlotId } from "@/app/datatable/components/DataSlot";
import { TableOperationsContext } from "@/app/datatable/contexts/TableOperationsContext";
import DoctorList from "../components/DoctorList";

const IS_DEV = process.env.NODE_ENV === "development";

/* ---- SCREEN PROBE (temporary, with this page) ------------------------------
   Writes what the Doctor list SHOWS to the browser console as
   "[doctor-preview] screen ..." lines (the Next dev log records them too):
   how many cards, the letter headers in order with their "N doctors", the
   first and last cards (DR code and name), the A–Z bar's letters (a dot for
   a letter with no doctors), and whether placeholders, "No doctor found" or
   an error are up. Read from the page itself, once it has settled. Plus
   "engine": what Doctor List decides its order from (the list's sort, its
   query name, whether the screen counts as a phone, its rows) -- to see why
   the engine's own rows sometimes show for a moment on opening. Plus any
   error the engine reports. Logging only. */
const PROBE = "[doctor-preview]";
const probe = (label, value) => console.info(`${PROBE} ${label} ${JSON.stringify(value)}`);

function readScreen() {
  const list = document.querySelector('section[aria-label="Doctors"]');
  if (!list) return null;
  const cards = [...list.querySelectorAll(".dl-grid > *")].filter((el) => el.querySelector("h3"));
  const label = (el) => {
    const code = el.querySelector('[aria-label^="Copy code "]')?.getAttribute("aria-label")?.slice(10) ?? "?";
    return `${code} ${el.querySelector("h3")?.textContent?.trim() ?? ""}`;
  };
  const headers = [...list.querySelectorAll(".dl-azh")].map(
    (h) => `${h.querySelector(".dl-azl")?.textContent ?? ""} ${h.querySelector(".dl-azn")?.textContent ?? ""}`.trim(),
  );
  const rail = document.querySelector(".dl-rail");
  return {
    cards: cards.length,
    headers,
    first: cards.slice(0, 3).map(label),
    last: cards.slice(-3).map(label),
    rail: rail
      ? {
          shown: getComputedStyle(rail).visibility === "visible",
          letters: [...rail.querySelectorAll("button")]
            .map((b) => (b.getAttribute("aria-disabled") === "true" ? "." : b.textContent))
            .join(""),
        }
      : null,
    placeholders: list.querySelectorAll('[role="status"] .dr-sk').length > 0,
    empty: /No doctor found/.test(list.textContent ?? ""),
    error: /Couldn.t load/.test(list.textContent ?? ""),
  };
}

/** The list's state Doctor List reads (the same slot lookup it does). */
function useEngineState() {
  const ops = useContext(TableOperationsContext);
  const slotId = useSlotId();
  const list = !ops ? null : ops.rawData !== undefined ? ops : (ops[slotId ?? "main"] ?? ops.main ?? null);
  return list
    ? {
        sort: list.sortConfig ? `${list.sortConfig.field} ${list.sortConfig.direction}` : null,
        query: typeof list.dataSource === "string" ? list.dataSource : typeof list.dataSource,
        rows: Array.isArray(list.sortedData) ? list.sortedData.length : null,
        loading: Boolean(list.executingQuery || list.isLoading || list.isRevalidating),
        phone: typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)")?.matches,
      }
    : { list: null };
}

/** Logs the screen each time it changes, once it has been still for a moment. */
function ScreenProbe() {
  const engine = useEngineState();
  const engineRef = useRef(engine);
  useEffect(() => {
    engineRef.current = engine;
  });
  useEffect(() => {
    let last = "";
    let t = 0;
    const report = () => {
      const screen = readScreen();
      const now = JSON.stringify(screen && { ...screen, engine: engineRef.current });
      if (now !== last) {
        last = now;
        console.info(`${PROBE} screen ${now}`);
      }
    };
    const observer = new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(report, 700);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style"] });
    t = setTimeout(report, 700);
    return () => {
      observer.disconnect();
      clearTimeout(t);
    };
  }, []);
  return null;
}
/* ---- end SCREEN PROBE ---- */


// The Doctor page's own value for DoctorCard's ERP URL.
const ERP_URL = "https://erp.elbrit.org/api/method/graphql";

const VIEWS = [
  { id: "cards", label: "Cards", icon: "pi pi-th-large" },
  { id: "table", label: "Table", icon: "pi pi-table" },
];
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100, 200];
const SERVER_SEARCH_FIELDS = ["lead_name", "name", "custom_specialty", "custom_category", "city"];
const LETTER_RAIL_VIEWS = ["cards"];

/* Name order from the FIRST request, and on every "load more".
   Doctor List's Sort By Name sets the engine's sort, but only once the query's
   Sort Fields have loaded -- by then the engine's first fetch is already out,
   and the engine drops a variable change that arrives while a fetch is running
   (runQuery returns early and never retries). So the unsorted DR-code page
   stayed. Starting the list with these variables means every request asks ERP
   for lead_name A to Z; when Doctor List then sets the same sort, the variables
   come out identical and nothing re-runs. A sort picked in the Filter / Sort
   panel still replaces them. */
const NAME_ORDER = { sortField: "LEAD_NAME", sortDirection: "ASC" };

// The token is read in the browser only: the server pass renders nothing.
const noSubscribe = () => () => {};
function readToken() {
  try {
    return localStorage.getItem("token") ?? "";
  } catch {
    return "";
  }
}

export default function DoctorPreviewPage() {
  if (!IS_DEV) return null;
  return <DoctorPreview />;
}

function DoctorPreview() {
  const router = useRouter();
  // null on the server, then the signed-in user's token ("" if signed out).
  const token = useSyncExternalStore(noSubscribe, readToken, () => null);
  const overrides = useMemo(() => ({ token, variables: NAME_ORDER }), [token]);
  const logError = useCallback((e) => probe("engine-error", String(e?.detail ?? e?.message ?? e)), []);

  // Same as the Doctor page: "Doctor detail" goes to /doctor-detail/<id>.
  const openDetail = useCallback(
    (payload) => {
      const id = payload?.doctor?.name;
      if (id) router.push(`/doctor-detail/${encodeURIComponent(id)}`);
    },
    [router]
  );

  // The violet Add doctor button opens the wizard inside Doctor List; this
  // only notes in the dev log that it was pressed.
  const addDoctor = useCallback(() => probe("add-doctor", "pressed"), []);

  // "Save to ERP": OFF unless the address ends in ?saveToErp=1. Off, every
  // Save / Inactivate / Upload shows its success with "Demo – not saved" and
  // writes nothing.
  const saveToErp = router.query?.saveToErp === "1";

  if (token === null) return null;

  return (
    <>
      <Head>
        <title>Doctor preview (dev only)</title>
      </Head>
      {!token ? (
        <p style={{ padding: 16, fontFamily: "sans-serif" }}>
          Not signed in on this localhost. Sign in, then open /doctor-preview again.
        </p>
      ) : (
        <DataProviderViews
          // Query and token, as on the Doctor page.
          presetDataSource="Doctors"
          presetName="doc"
          overrides={overrides}
          onError={logError}
          // Studio settings for /doctor-new.
          hideProviderHeader
          showSearch={false}
          hideNativeFilterSort={false}
          enableServerSearch
          enableServerSort
          enableServerFilter
          enableServerPaging
          showLetterRail={false}
          contentPadding="none"
          // Everything else as on the live Doctor page.
          views={VIEWS}
          showViewSwitcher={false}
          viewSwitcherPosition="header"
          viewSwitcherAlign="right"
          keepInactiveMounted
          letterRailViews={LETTER_RAIL_VIEWS}
          serverSearchFields={SERVER_SEARCH_FIELDS}
          serverSearchDebounceMs={400}
          serverSearchMatchLimit={500}
          showRecentSearches
          recentSearchLimit={5}
          pageSize={20}
          pageStep={10}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          pageSizeVariable="first"
          showPageSizeControl
          paginatorPosition="both"
          showLoadMore={false}
          // "Button" (with Show Load More off): the engine leaves loading more
          // to Doctor List, which loads as the reader scrolls.
          loadMoreMode="button"
          loadMorePlacement="sticky"
          loadMoreVariant="floating"
          loadMoreBottomGap="0rem"
          loadTrigger="near-end"
          infiniteScrollMargin="400px"
          scrollDistancePerBatch={0}
          maxAutoBatches={20}
          skeletonCount={3}
          skeletonVariant="row"
          staleWhileRevalidate={false}
        >
          <DataView viewId="cards">
            <ScreenProbe />
            <DoctorList
              showTopBar
              showChips
              sortByName
              showLetterBar
              erpUrl={ERP_URL}
              authToken={token}
              cardClick="preview"
              clickable
              detailLabel="Doctor detail"
              showAvatar
              showCopyCode
              showCategories
              onDoctorClick={openDetail}
              onAddDoctor={addDoctor}
              saveToErp={saveToErp}
            />
          </DataView>
        </DataProviderViews>
      )}
    </>
  );
}
