'use client';

/* Named data for the components below, without Plasmic.

   A drop-in for Plasmic's <DataProvider name data>: every provider adds
   { [name]: data } on top of what its parents provided, and a page reads the
   merged object with useDataCtx() (what Studio called $ctx) or
   <DataCtxReader>{(ctx) => ...}</DataCtxReader>.

   Our data providers (DataProviderNew, DataProviderViews, DataTableNew,
   StaleDataBridge, SmartDataProvider) publish through this, so pages that are
   plain React now read e.g. ctx.data.main.rawData exactly as Studio did. */

import { createContext, useContext, useMemo } from 'react';

const Ctx = createContext({});

export function DataProvider({ name, data, children }) {
  const parent = useContext(Ctx);
  const value = useMemo(() => (name ? { ...parent, [name]: data } : parent), [parent, name, data]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDataCtx() {
  return useContext(Ctx);
}

export function DataCtxReader({ children }) {
  return children(useContext(Ctx));
}
