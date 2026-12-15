'use client';

import { useState, useEffect, useMemo } from 'react';
import { Sidebar } from 'primereact/sidebar';
import { Button, Field, Icon } from '@/design-system';
import { Checkbox } from 'primereact/checkbox';
import { startCase, uniq, filter as lodashFilter, toLower, isNil } from 'lodash';
import { getDataValue, resolveNestedValues } from '../utils/dataAccessUtils';

// Hook to detect mobile viewport
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  return isMobile;
}

export default function FilterSortSidebar({
  visible,
  onHide,
  searchFields = {},
  sortFields = {},
  tableData = [],
  columnTypes = {},
  currentSortConfig = null,
  currentFilterValues = {},
  onApply,
  onClear,
  // Sort-only mode: hides the filter tabs and shows just the "Sort by" pane.
  // Apply passes the existing filter values through untouched; Clear resets only
  // the sort. Default false — the original Filter and Sort behavior.
  sortOnly = false,
}) {
  const [activeTabIndex, setActiveTabIndex] = useState(0);
  const [selectedSortField, setSelectedSortField] = useState(currentSortConfig?.field || null);
  const [selectedSortDirection, setSelectedSortDirection] = useState(currentSortConfig?.direction || 'asc');
  const [selectedFilterValues, setSelectedFilterValues] = useState(currentFilterValues || {});
  const [fieldSearchTerms, setFieldSearchTerms] = useState({}); // Search terms per field: { fieldKey: searchTerm }

  // Sync with props when sidebar opens
  useEffect(() => {
    if (visible) {
      // Sync sort config
      if (currentSortConfig) {
        setSelectedSortField(currentSortConfig.field);
        setSelectedSortDirection(currentSortConfig.direction);
      } else {
        setSelectedSortField(null);
        setSelectedSortDirection('asc');
      }

      // Sync filter values
      setSelectedFilterValues(currentFilterValues || {});
    }
  }, [visible]); // Only sync when sidebar opens/closes

  // Sort-only mode has a single pane — make sure it's the one showing.
  useEffect(() => {
    if (visible && sortOnly) setActiveTabIndex(0);
  }, [visible, sortOnly]);

  // Map from fieldKey (nestedPath || topLevelKey) to its {topLevelKey, nestedPath} pair,
  // so filters can resolve through nested/array fields, not just flat row properties.
  const fieldKeyToPath = useMemo(() => {
    const map = {};
    Object.keys(searchFields).forEach(topLevelKey => {
      const nestedPaths = searchFields[topLevelKey];
      if (!Array.isArray(nestedPaths)) return;
      nestedPaths.forEach(nestedPath => {
        map[nestedPath || topLevelKey] = { topLevelKey, nestedPath };
      });
    });
    return map;
  }, [searchFields]);

  // Helper function to filter data by selectedFilterValues, excluding a specific field
  const filterDataExcludingField = (data, filterValues, excludeFieldKey) => {
    if (!data || !Array.isArray(data) || data.length === 0) {
      return data;
    }

    // Build filter sets for all fields except the excluded one
    const filterSets = {};
    Object.keys(filterValues).forEach(fieldKey => {
      if (fieldKey !== excludeFieldKey) {
        const values = filterValues[fieldKey];
        if (Array.isArray(values) && values.length > 0) {
          filterSets[fieldKey] = new Set(values.map(v => String(v)));
        }
      }
    });

    // If no filters to apply (excluding the current field), return all data
    if (Object.keys(filterSets).length === 0) {
      return data;
    }

    // Filter data by applying all filters except the excluded field
    return lodashFilter(data, (row) => {
      // Fast null check
      if (!row || typeof row !== 'object') return false;

      // Check all filters with early exit
      for (const fieldKey of Object.keys(filterSets)) {
        const filterSet = filterSets[fieldKey];
        if (!filterSet || filterSet.size === 0) continue;

        const path = fieldKeyToPath[fieldKey];
        // Array-aware: resolve through nested/array fields; matches if ANY
        // resolved value (e.g. any list item) is in the filter set.
        const cellValues = path
          ? resolveNestedValues(row, path.topLevelKey, path.nestedPath)
          : [getDataValue(row, fieldKey)];

        const hasNullMatch = cellValues.every(v => isNil(v))
          && (filterSet.has('null') || filterSet.has('') || filterSet.has('undefined'));
        const hasValueMatch = cellValues.some(v => !isNil(v) && filterSet.has(String(v)));

        if (!hasNullMatch && !hasValueMatch) {
          return false; // Early exit on mismatch
        }
      }

      // All filters passed
      return true;
    });
  };

  // Extract unique values and their counts for each searchField from tableData
  // Filtered by selectedFilterValues (excluding the current field) for real-time preview
  const fieldUniqueValues = useMemo(() => {
    const values = {};
    const valueCounts = {};

    if (!tableData || !Array.isArray(tableData) || tableData.length === 0) {
      return { values, counts: valueCounts };
    }

    Object.keys(searchFields).forEach(topLevelKey => {
      const nestedPaths = searchFields[topLevelKey];
      if (!Array.isArray(nestedPaths)) return;

      nestedPaths.forEach(nestedPath => {
        const fieldKey = nestedPath || topLevelKey;
        
        // Filter data by selectedFilterValues, excluding the current field
        // This ensures we see all available values for the current field
        // while respecting filters on other fields
        const filteredData = filterDataExcludingField(tableData, selectedFilterValues, fieldKey);
        
        const allValues = filteredData
          .flatMap(row => {
            if (!row || typeof row !== 'object') return [];
            // Array-aware: resolves through nested/array fields, returning
            // every matching value (e.g. one per list item).
            return resolveNestedValues(row, topLevelKey, nestedPath);
          })
          .filter(val => val !== null && val !== undefined && val !== '')
          .map(val => String(val));

        // Get unique values
        const uniqueVals = uniq(allValues).sort();

        // Count occurrences of each value
        const counts = {};
        allValues.forEach(val => {
          counts[val] = (counts[val] || 0) + 1;
        });

        values[fieldKey] = uniqueVals;
        valueCounts[fieldKey] = counts;
      });
    });

    return { values, counts: valueCounts };
  }, [searchFields, tableData, selectedFilterValues]);

  // Pre-compute filtered values for all fields (hooks must be called unconditionally)
  const fieldFilteredValues = useMemo(() => {
    const filtered = {};
    Object.keys(fieldUniqueValues.values).forEach(fieldKey => {
      const uniqueValues = fieldUniqueValues.values[fieldKey] || [];
      const searchTerm = fieldSearchTerms[fieldKey] || '';

      if (!searchTerm || !searchTerm.trim()) {
        filtered[fieldKey] = uniqueValues;
      } else {
        const searchLower = toLower(searchTerm.trim());
        filtered[fieldKey] = lodashFilter(uniqueValues, value =>
          toLower(String(value)).includes(searchLower)
        );
      }
    });
    return filtered;
  }, [fieldUniqueValues.values, fieldSearchTerms]);

  // Build sort field options from sortFields
  const sortFieldOptions = useMemo(() => {
    const options = [];

    Object.keys(sortFields).forEach(topLevelKey => {
      const nestedPaths = sortFields[topLevelKey];
      if (!Array.isArray(nestedPaths)) return;

      nestedPaths.forEach(nestedPath => {
        const fullPath = nestedPath ? `${topLevelKey}.${nestedPath}` : topLevelKey;
        // Use only the last path segment for the label — a multi-level nested
        // path (e.g. inside a list field) shouldn't render its full dotted string.
        const lastSegment = nestedPath ? nestedPath.split('.').pop() : topLevelKey;
        const displayName = startCase(lastSegment.split('__').join(' ').split('_').join(' '));

        options.push({
          label: displayName,
          value: fullPath,
        });
      });
    });

    return options;
  }, [sortFields]);

  // Initialize filter values state - only when sidebar opens or searchFields change
  useEffect(() => {
    if (visible) {
      const fieldKeys = [];
      Object.keys(searchFields).forEach(topLevelKey => {
        const nestedPaths = searchFields[topLevelKey];
        if (Array.isArray(nestedPaths)) {
          nestedPaths.forEach(nestedPath => {
            fieldKeys.push(nestedPath || topLevelKey);
          });
        }
      });

      // Give every field an empty list, but never touch one that already has a
      // value. Checked against the latest values (prev), not this render's:
      // the sync above has just copied in the filters that are on (for
      // example a speciality chip picked outside the panel), and reading the
      // older values here used to blank them, so Apply then dropped them.
      if (fieldKeys.length > 0) {
        setSelectedFilterValues(prev => {
          const base = prev || {};
          let next = null;
          fieldKeys.forEach(fieldKey => {
            if (!Object.prototype.hasOwnProperty.call(base, fieldKey)) {
              if (!next) next = { ...base };
              next[fieldKey] = [];
            }
          });
          return next || base;
        });
      }
    }
  }, [visible, searchFields]); // Removed selectedFilterValues from dependencies

  const handleApply = () => {
    const sortConfig = selectedSortField
      ? { field: selectedSortField, direction: selectedSortDirection }
      : null;

    // Close sidebar first for immediate UI feedback
    onHide?.();

    // Then apply the changes
    onApply?.(sortConfig, selectedFilterValues);
  };

  const handleClear = () => {
    setSelectedSortField(null);
    setSelectedSortDirection('asc');
    if (sortOnly) return; // sort-only: leave the filter selections alone
    setSelectedFilterValues({});
    onClear?.();
  };

  const hasActiveFilters = useMemo(() => {
    const hasSort = selectedSortField !== null;
    if (sortOnly) return hasSort;
    const hasFilters = Object.values(selectedFilterValues).some(
      vals => Array.isArray(vals) && vals.length > 0
    );
    return hasSort || hasFilters;
  }, [selectedSortField, selectedFilterValues, sortOnly]);

  // Determine if mobile (for responsive positioning)
  const isMobile = useIsMobile();

  return (
    <Sidebar
unstyled
      visible={visible}
      onHide={onHide}
      position={isMobile ? 'bottom' : 'left'}
      blockScroll
      className={isMobile ? 'w-full' : ''}
      style={isMobile ? { height: '80vh' } : { width: '600px', maxWidth: '90vw' }}
      header={
        <h2 className="text-lg font-semibold text-body m-0">{sortOnly ? 'Sort' : 'Filter and Sort'}</h2>
      }
    >
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-hidden flex min-h-0">
          {/* Left Sidebar - Tab Navigation (hidden in sort-only mode: single pane) */}
          {!sortOnly && (
          <div className="w-32 border-r border-line-subtle bg-sunken overflow-y-auto overflow-x-hidden flex-shrink-0">
            <div className="p-2">
              <button
                onClick={() => setActiveTabIndex(0)}
                className={`w-full text-left px-2 py-2 rounded-md mb-1 transition-colors relative text-sm ${activeTabIndex === 0
                    ? 'bg-brand-tint text-brand font-medium'
                    : 'text-body hover:bg-brand-tint-weak'
                  }`}
              >
                <span className="flex items-start justify-between gap-1 min-w-0">
                  <span className="text-xs break-words">Sort by</span>
                  {selectedSortField && (
                    <span className="w-2 h-2 mt-1 bg-brand rounded-full flex-shrink-0"></span>
                  )}
                </span>
              </button>

              {(() => {
                let tabCounter = 1;
                return Object.keys(searchFields).map((topLevelKey) => {
                  const nestedPaths = searchFields[topLevelKey];
                  if (!Array.isArray(nestedPaths) || nestedPaths.length === 0) return null;

                  return nestedPaths.map((nestedPath) => {
                    const fieldKey = nestedPath || topLevelKey;
                    const uniqueValues = fieldUniqueValues.values[fieldKey] || [];

                    // Only show tabs with >1 unique value
                    if (uniqueValues.length <= 1) return null;

                    // Use only the last path segment for the label — same rationale as sortFieldOptions above.
                    const lastSegment = nestedPath ? nestedPath.split('.').pop() : topLevelKey;
                    const displayName = startCase(lastSegment.split('__').join(' ').split('_').join(' '));
                    const currentTabIndex = tabCounter++;
                    const tabKey = `${topLevelKey}-${nestedPath}`;
                    const selectedCount = Array.isArray(selectedFilterValues[fieldKey]) 
                      ? selectedFilterValues[fieldKey].length 
                      : 0;

                    return (
                      <button
                        key={tabKey}
                        onClick={() => setActiveTabIndex(currentTabIndex)}
                        className={`w-full text-left px-2 py-2 rounded-md mb-1 transition-colors relative text-sm ${activeTabIndex === currentTabIndex
                            ? 'bg-brand-tint text-brand font-medium'
                            : 'text-body hover:bg-brand-tint-weak'
                          }`}
                      >
                        <span className="flex items-start justify-between gap-1 min-w-0">
                          <span className="text-xs break-words">{displayName}</span>
                          {selectedCount > 0 && (
                            <span className="ml-1 px-1.5 py-0.5 text-xs font-medium bg-brand text-on-brand rounded-full min-w-[1.25rem] text-center flex-shrink-0">
                              {selectedCount}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  });
                });
              })()}
            </div>
          </div>
          )}

          {/* Right Content Area - Full Height */}
          <div className="flex-1 overflow-hidden bg-surface min-h-0 min-w-0 flex flex-col">
            {activeTabIndex === 0 && (
              <div className="pl-4 flex-1 overflow-y-auto min-h-0">
                <div className="space-y-1">
                  {sortFieldOptions.flatMap((option) => {
                    // Determine field type from columnTypes or field name
                    const fieldName = option.value.split('.').pop(); // Get last part of path
                    const fieldType = columnTypes[fieldName] || 'string';
                    const isDateField = fieldType === 'date' ||
                      option.label.toLowerCase().includes('date') ||
                      option.label.toLowerCase().includes('time');
                    const isNumericField = fieldType === 'number';

                    // Create labels based on field type
                    let ascLabel, descLabel;
                    if (isDateField) {
                      ascLabel = `${option.label} - Oldest to Latest`;
                      descLabel = `${option.label} - Latest to Oldest`;
                    } else if (isNumericField) {
                      ascLabel = `${option.label} - Low to High`;
                      descLabel = `${option.label} - High to Low`;
                    } else {
                      // String fields
                      ascLabel = `${option.label} - A to Z`;
                      descLabel = `${option.label} - Z to A`;
                    }

                    return [
                      {
                        label: ascLabel,
                        value: option.value,
                        direction: 'asc',
                        fullValue: { field: option.value, direction: 'asc' }
                      },
                      {
                        label: descLabel,
                        value: option.value,
                        direction: 'desc',
                        fullValue: { field: option.value, direction: 'desc' }
                      }
                    ];
                  }).map((sortOption, idx) => {
                    const isSelected = selectedSortField === sortOption.value &&
                      selectedSortDirection === sortOption.direction;
                    return (
                      <label
                        key={idx}
                        className="flex items-center cursor-pointer p-2 rounded hover:bg-brand-tint-weak"
                      >
                        <input
                          type="radio"
                          name="sortOption"
                          checked={isSelected}
                          onChange={() => {
                            setSelectedSortField(sortOption.value);
                            setSelectedSortDirection(sortOption.direction);
                          }}
                          className="mr-3 w-4 h-4 text-brand"
                        />
                        <span className="text-sm text-body flex-1">{sortOption.label}</span>
                      </label>
                    );
                  })}
                  {sortFieldOptions.length === 0 && (
                    <p className="text-sm text-ds-secondary">No sort fields available</p>
                  )}
                </div>
              </div>
            )}

            {activeTabIndex > 0 && (() => {
              // Find the corresponding field for this tab index
              let currentFieldKey = null;
              let tabCounter = 1;

              for (const topLevelKey of Object.keys(searchFields)) {
                const nestedPaths = searchFields[topLevelKey];
                if (!Array.isArray(nestedPaths)) continue;

                for (const nestedPath of nestedPaths) {
                  if (tabCounter === activeTabIndex) {
                    currentFieldKey = nestedPath || topLevelKey;
                    break;
                  }
                  tabCounter++;
                }
                if (currentFieldKey) break;
              }

              if (!currentFieldKey) return null;

              const uniqueValues = fieldUniqueValues.values[currentFieldKey] || [];
              const valueCounts = fieldUniqueValues.counts[currentFieldKey] || {};
              const selectedValues = selectedFilterValues[currentFieldKey] || [];
              const filteredValues = fieldFilteredValues[currentFieldKey] || [];
              const searchTerm = fieldSearchTerms[currentFieldKey] || '';

              const toggleValue = (value) => {
                setSelectedFilterValues(prev => {
                  const current = prev[currentFieldKey] || [];
                  const isSelected = current.includes(value);
                  return {
                    ...prev,
                    [currentFieldKey]: isSelected
                      ? current.filter(v => v !== value)
                      : [...current, value]
                  };
                });
              };

              const selectAll = () => {
                setSelectedFilterValues(prev => ({
                  ...prev,
                  [currentFieldKey]: [...filteredValues]
                }));
              };

              const clearAll = () => {
                setSelectedFilterValues(prev => ({
                  ...prev,
                  [currentFieldKey]: []
                }));
              };

              const handleSearchChange = (value) => {
                setFieldSearchTerms(prev => ({
                  ...prev,
                  [currentFieldKey]: value
                }));
              };

              return (
                <div className="pl-4 pr-2 flex-1 overflow-hidden flex flex-col min-h-0 min-w-0">
                  {uniqueValues.length > 0 && (
                    <>
                      <div className="mb-3 flex items-center gap-2 flex-shrink-0 min-w-0">
                        {/* Select-all, then the search Field. This was a lara
                            `p-inputgroup`, whose CSS `unstyled` drops — the
                            addon lost its frame and the pair came apart. */}
                        <input
                              type="checkbox"
                              title="Select all"
                              checked={filteredValues.length > 0 && filteredValues.every(val => selectedValues.includes(val))}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  selectAll();
                                } else {
                                  clearAll();
                                }
                              }}
                              aria-label="Select all"
                              className="w-4 h-4 shrink-0 accent-[var(--color-brand)]"
                            />
                        <Field
                          value={searchTerm}
                          onChange={(v) => handleSearchChange(v)}
                          placeholder="Search"
                          aria-label="Search values"
                          prefix={<Icon name="search" size="sm" />}
                          className="min-w-0 flex-1"
                        />
                        <span className="text-xs text-ds-secondary ml-auto whitespace-nowrap flex-shrink-0">
                          {selectedValues.length}/{filteredValues.length}
                        </span>
                      </div>
                      <div className="space-y-1 flex-1 overflow-y-auto overflow-x-hidden min-h-0 min-w-0">
                        {filteredValues.length > 0 ? (
                          filteredValues.map((value, idx) => {
                            const isSelected = selectedValues.includes(value);
                            const count = valueCounts[value] || 0;
                            return (
                              <label
                                key={idx}
                                className="flex items-start cursor-pointer p-2 rounded hover:bg-brand-tint-weak min-w-0 gap-2"
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleValue(value)}
                                  className="mt-0.5 w-4 h-4 text-brand border-line rounded focus:ring-focus flex-shrink-0"
                                />
                                <span className="text-sm text-body flex-1 break-words min-w-0">{value}</span>
                                <span className="text-xs text-ds-secondary text-right min-w-[2rem] flex-shrink-0">{count}</span>
                              </label>
                            );
                          })
                        ) : (
                          <p className="text-sm text-ds-secondary">No values match your search</p>
                        )}
                      </div>
                    </>
                  )}
                  {uniqueValues.length === 0 && (
                    <p className="text-sm text-ds-secondary">No values available</p>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Footer with Apply and Clear buttons */}
        <div className="border-t border-line-subtle p-4 bg-sunken">
          <div className="flex gap-2">
            <Button type="default" icon={<i className="pi pi-times" />} onClick={handleClear} className="flex-1" disabled={!hasActiveFilters}>Clear</Button>
            <Button icon={<i className="pi pi-check" />} onClick={handleApply} className="flex-1" disabled={!hasActiveFilters}>Apply</Button>
          </div>
        </div>
      </div>
    </Sidebar>
  );
}
