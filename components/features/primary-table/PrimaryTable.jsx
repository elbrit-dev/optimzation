/* Primary -- Table view (14 Dec 2026).
 *
 * The OLD tables, working as they always did (the user: "the function needs
 * to be the old table one, but the design needs to be modernised"): the
 * "UAT v2" report config with its three SmartDataTables --
 *
 *   Department + HQ      drills Department > HQ > Customer > Invoice > Brand > Item
 *   Customer + Invoice   Customer > Invoice > Item
 *   Invoice + Item
 *
 * with the config's own Pivot / Lakhs toggles, Filter & Sort, refresh, column
 * chooser, export and paging. Only the look is new, and only here: the
 * skin in PrimaryTable.module.css styles the shared table through its stable
 * data-table-part hooks, so other pages that use SmartDataTable are untouched.
 *
 * The month is the page header's: it is handed to the report as its date
 * filters (the date control seeds from them) and the provider is keyed on
 * it, so a new month reads afresh. The config's own date picker is hidden. */

import { useEffect, useMemo } from 'react';
import { SmartDataProvider } from '../../../share/src/components/SmartDataTable/SmartDataProvider';
import { SmartDataTable } from '../../../share/src/components/SmartDataTable/SmartDataTable';
import { useDataCtx } from '../../../share/src/lib/dataCtx';
import { getToken } from '../../../lib/erp/client';
import sty from './PrimaryTable.module.css';

const TABLES = [
  { viewId: 'main', view: 'Department + HQ', note: 'Department › HQ › Customer › Invoice › Brand › Item', loading: 'Fetching Department + HQ...' },
  { viewId: 'main2', view: 'Customer + Invoice', note: 'Customer › Invoice › Item', loading: 'Fetching Customer + Invoice...' },
  { viewId: 'main3', view: 'invoice + Item', title: 'Invoice + Item', note: 'Invoice › Item', loading: 'Fetching invoice + Item...' },
];

function Tables({ onError }) {
  const ctx = useDataCtx();
  const data = ctx?.data?.views?.main?.data;
  const failed = !!data && data.loading === false && data.status === 'error';
  useEffect(() => { if (failed) onError?.(new Error('Primary report failed')); }, [failed, onError]);
  return (
    <div className={sty.stack}>
      {TABLES.map((t) => (
        <section key={t.viewId} className={sty.sect} aria-label={t.title || t.view}>
          <header className={sty.sectHead}>
            <h3>{t.title || t.view}</h3>
            <small>{t.note}</small>
          </header>
          <div className={sty.sectBody}>
            <SmartDataTable view={t.view} viewId={t.viewId} loadingMessage={t.loading} />
          </div>
        </section>
      ))}
    </div>
  );
}

export default function PrimaryTable({ range, onError }) {
  const [from, to] = range;
  const overrides = useMemo(
    () => ({ api: { token: getToken(), variables: { filters: { from_date: from, to_date: to } } } }),
    [from, to],
  );
  return (
    <div className={sty.root}>
      <SmartDataProvider key={`${from}|${to}`} config="UAT v2" overrides={overrides}>
        <Tables onError={onError} />
      </SmartDataProvider>
    </div>
  );
}
