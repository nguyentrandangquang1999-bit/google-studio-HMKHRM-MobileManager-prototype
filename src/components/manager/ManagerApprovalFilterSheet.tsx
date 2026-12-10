import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  isDateRangeInvalid,
  matchesViContains,
} from "@/lib/managerFilterUtils";
import type { ScopedSelectOption } from "@/services/shiftSwapApprovalAdapter";

export type FilterFieldConfig<TFilter> =
  | {
      kind: "TEXT";
      id: string;
      label: string;
      placeholder: string;
      getValue: (f: TFilter) => string;
      setValue: (f: TFilter, val: string) => TFilter;
    }
  | {
      kind: "MULTI_CHIP";
      id: string;
      label: string;
      options: ScopedSelectOption[];
      getValues: (f: TFilter) => string[];
      setValues: (f: TFilter, vals: string[]) => TFilter;
    }
  | {
      kind: "SEARCHABLE_MULTI_SELECT";
      id: string;
      label: string;
      searchPlaceholder: string;
      emptyOptionsText?: string;
      /** Defaults to true so search is always available on employee & shift selectors (§20) */
      alwaysShowSearch?: boolean;
      options: ScopedSelectOption[];
      getValues: (f: TFilter) => string[];
      setValues: (f: TFilter, vals: string[]) => TFilter;
    }
  | {
      kind: "DATE_RANGE";
      id: string;
      label: string;
      helperText?: string;
      getFrom: (f: TFilter) => string;
      getTo: (f: TFilter) => string;
      setRange: (f: TFilter, fromIso: string, toIso: string) => TFilter;
    };

export interface CollapsibleFilterSectionConfig<TFilter> {
  id: string;
  title: string;
  subtitle?: string;
  fields: FilterFieldConfig<TFilter>[];
}

export interface AppliedFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

/**
 * Stable module-level empty array preventing default parameter `= []` identity churn across renders (§13 FILTER-02).
 */
export const EMPTY_COLLAPSIBLE_SECTIONS: readonly CollapsibleFilterSectionConfig<never>[] =
  [];

type DraftUpdater<TFilter> = (updater: (prev: TFilter) => TFilter) => void;

function isFieldActive<TFilter>(
  field: FilterFieldConfig<TFilter>,
  filter: TFilter
): boolean {
  if (field.kind === "TEXT") {
    return field.getValue(filter).trim().length > 0;
  }
  if (
    field.kind === "MULTI_CHIP" ||
    field.kind === "SEARCHABLE_MULTI_SELECT"
  ) {
    return field.getValues(filter).length > 0;
  }
  if (field.kind === "DATE_RANGE") {
    return (
      field.getFrom(filter).trim().length > 0 ||
      field.getTo(filter).trim().length > 0
    );
  }
  return false;
}

function buildInitialExpandedSections<TFilter>(
  collapsibleSections: readonly CollapsibleFilterSectionConfig<TFilter>[],
  seedFilter: TFilter
): Record<string, boolean> {
  const initial: Record<string, boolean> = {};
  for (const sec of collapsibleSections) {
    initial[sec.id] = sec.fields.some((f) => isFieldActive(f, seedFilter));
  }
  return initial;
}

const SearchableMultiSelectField = <TFilter,>({
  field,
  draft,
  updateDraft,
}: {
  field: Extract<
    FilterFieldConfig<TFilter>,
    { kind: "SEARCHABLE_MULTI_SELECT" }
  >;
  draft: TFilter;
  updateDraft: DraftUpdater<TFilter>;
}) => {
  const [query, setQuery] = useState("");
  const selected = field.getValues(draft);
  const showSearchBox =
    field.alwaysShowSearch !== false && field.options.length > 0;

  const visibleOptions = useMemo(() => {
    if (!query.trim()) return field.options;
    return field.options.filter((opt) =>
      matchesViContains(
        `${opt.label} ${opt.subLabel ?? ""} ${opt.metaLabel ?? ""}`,
        query
      )
    );
  }, [field.options, query]);

  const toggleValue = (val: string) => {
    updateDraft((prev) => {
      const currSelected = field.getValues(prev);
      const next = currSelected.includes(val)
        ? currSelected.filter((x) => x !== val)
        : [...currSelected, val];
      return field.setValues(prev, next);
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">
          {field.label}
          {selected.length > 0 ? (
            <span className="ml-1.5 text-[#558BAD] font-bold tabular-nums">
              ({selected.length})
            </span>
          ) : null}
        </span>
        {selected.length > 0 ? (
          <button
            type="button"
            onClick={() => updateDraft((prev) => field.setValues(prev, []))}
            className="text-[11px] font-semibold text-[#558BAD] hover:text-[#446E8A] whitespace-nowrap"
          >
            Xóa chọn
          </button>
        ) : null}
      </div>

      {showSearchBox ? (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-testid={`filter-search-${field.id}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={field.searchPlaceholder}
            className="w-full min-h-[42px] pl-8 pr-8 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-[#558BAD]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              aria-label="Xóa từ khóa tìm tùy chọn"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}

      {field.options.length === 0 ? (
        <p className="text-xs text-slate-400 py-1.5">
          {field.emptyOptionsText ?? "Không có dữ liệu trong phạm vi quản lý."}
        </p>
      ) : visibleOptions.length === 0 ? (
        <p className="text-xs text-slate-400 py-1.5">
          Không tìm thấy tùy chọn khớp từ khóa.
        </p>
      ) : (
        <div className="max-h-56 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
          {visibleOptions.map((opt) => {
            const checked = selected.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                data-testid={`filter-option-${field.id}-${opt.value}`}
                aria-pressed={checked}
                onClick={() => toggleValue(opt.value)}
                className={`w-full min-h-[46px] px-3 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors ${
                  checked ? "bg-[#F0F6FA]" : "bg-white hover:bg-slate-50"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p
                    className={`text-xs leading-snug break-words ${
                      checked
                        ? "font-semibold text-slate-900"
                        : "font-medium text-slate-800"
                    }`}
                  >
                    {opt.label}
                  </p>
                  {opt.subLabel ? (
                    <p className="text-[11px] text-slate-600 leading-snug break-words tabular-nums">
                      {opt.subLabel}
                    </p>
                  ) : null}
                  {opt.metaLabel ? (
                    <p className="text-[11px] text-slate-500 leading-snug break-words">
                      {opt.metaLabel}
                    </p>
                  ) : null}
                </div>
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    checked
                      ? "bg-[#558BAD] border-[#558BAD] text-white"
                      : "border-slate-300 bg-white"
                  }`}
                >
                  {checked ? <Check className="w-3.5 h-3.5" /> : null}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const FilterFieldRenderer = <TFilter,>({
  field,
  draft,
  updateDraft,
}: {
  field: FilterFieldConfig<TFilter>;
  draft: TFilter;
  updateDraft: DraftUpdater<TFilter>;
}) => {
  if (field.kind === "TEXT") {
    const val = field.getValue(draft);
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`filter-input-${field.id}`}
            className="text-xs font-semibold text-slate-800"
          >
            {field.label}
          </label>
          {val.trim() ? (
            <button
              type="button"
              onClick={() => updateDraft((prev) => field.setValue(prev, ""))}
              className="text-[11px] font-semibold text-[#558BAD] hover:text-[#446E8A] whitespace-nowrap"
            >
              Xóa
            </button>
          ) : null}
        </div>
        <div className="relative">
          <input
            id={`filter-input-${field.id}`}
            data-testid={`filter-text-${field.id}`}
            type="text"
            value={val}
            onChange={(e) => {
              const nextVal = e.target.value;
              updateDraft((prev) => field.setValue(prev, nextVal));
            }}
            placeholder={field.placeholder}
            className="w-full min-h-[44px] px-3 pr-9 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#558BAD]"
          />
          {val ? (
            <button
              type="button"
              onClick={() => updateDraft((prev) => field.setValue(prev, ""))}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              aria-label={`Xóa ${field.label}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (field.kind === "MULTI_CHIP") {
    const selected = field.getValues(draft);
    const toggle = (val: string) => {
      updateDraft((prev) => {
        const currSelected = field.getValues(prev);
        const next = currSelected.includes(val)
          ? currSelected.filter((x) => x !== val)
          : [...currSelected, val];
        return field.setValues(prev, next);
      });
    };

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            {field.label}
            {selected.length > 0 ? (
              <span className="ml-1.5 text-[#558BAD] font-bold tabular-nums">
                ({selected.length})
              </span>
            ) : null}
          </span>
          {selected.length > 0 ? (
            <button
              type="button"
              onClick={() => updateDraft((prev) => field.setValues(prev, []))}
              className="text-[11px] font-semibold text-[#558BAD] hover:text-[#446E8A] whitespace-nowrap"
            >
              Xóa chọn
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {field.options.map((opt) => {
            const active = selected.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                data-testid={`filter-chip-${field.id}-${opt.value}`}
                aria-pressed={active}
                onClick={() => toggle(opt.value)}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors text-left ${
                  active
                    ? "bg-[#558BAD] border-[#558BAD] text-white"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {active ? <Check className="w-3.5 h-3.5 shrink-0" /> : null}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (field.kind === "SEARCHABLE_MULTI_SELECT") {
    return (
      <SearchableMultiSelectField
        field={field}
        draft={draft}
        updateDraft={updateDraft}
      />
    );
  }

  if (field.kind === "DATE_RANGE") {
    const fromVal = field.getFrom(draft);
    const toVal = field.getTo(draft);
    const invalidRange = isDateRangeInvalid(fromVal, toVal);

    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            {field.label}
          </span>
          {fromVal || toVal ? (
            <button
              type="button"
              onClick={() =>
                updateDraft((prev) => field.setRange(prev, "", ""))
              }
              className="text-[11px] font-semibold text-[#558BAD] hover:text-[#446E8A] whitespace-nowrap"
            >
              Xóa khoảng ngày
            </button>
          ) : null}
        </div>
        {field.helperText ? (
          <p className="text-[11px] text-slate-500">{field.helperText}</p>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <span className="text-[11px] text-slate-500 block">Từ ngày</span>
            <input
              type="date"
              data-testid={`filter-date-from-${field.id}`}
              aria-label={`${field.label} - Từ ngày`}
              value={fromVal}
              onChange={(e) => {
                const nextFrom = e.target.value;
                updateDraft((prev) =>
                  field.setRange(prev, nextFrom, field.getTo(prev))
                );
              }}
              className={`w-full min-h-[44px] px-2.5 rounded-xl border bg-white text-xs text-slate-900 focus:outline-none ${
                invalidRange
                  ? "border-rose-400 focus:border-rose-600"
                  : "border-slate-200 focus:border-[#558BAD]"
              }`}
            />
          </div>
          <div className="space-y-1">
            <span className="text-[11px] text-slate-500 block">Đến ngày</span>
            <input
              type="date"
              data-testid={`filter-date-to-${field.id}`}
              aria-label={`${field.label} - Đến ngày`}
              value={toVal}
              onChange={(e) => {
                const nextTo = e.target.value;
                updateDraft((prev) =>
                  field.setRange(prev, field.getFrom(prev), nextTo)
                );
              }}
              className={`w-full min-h-[44px] px-2.5 rounded-xl border bg-white text-xs text-slate-900 focus:outline-none ${
                invalidRange
                  ? "border-rose-400 focus:border-rose-600"
                  : "border-slate-200 focus:border-[#558BAD]"
              }`}
            />
          </div>
        </div>
        {invalidRange ? (
          <p className="text-[11px] text-rose-700 font-medium">
            Ngày bắt đầu không được lớn hơn ngày kết thúc.
          </p>
        ) : null}
      </div>
    );
  }

  return null;
};

/**
 * Isolated Filter Session Component (R1.2.2 §§13–16 FILTER-02 Fix).
 * - Mounted ONLY while `open === true` and keyed by `scopeSessionKey`.
 * - Initializes `draft` and `expandedSections` ONCE on session mount via `useState(() => ...)`.
 * - Never depends on `useEffect([open, appliedFilter, collapsibleSections])`, completely eliminating
 *   draft overwrites, parent rerender resets, and `collapsibleSections = []` infinite effect loops.
 */
function FilterSheetSession<TFilter>({
  title,
  initialDraft,
  appliedFilter,
  defaultFilter,
  primaryFields,
  collapsibleSections,
  countActiveFilters,
  previewMatchCount,
  preserveQuickSearchOnReset,
  onApply,
  onClose,
}: {
  title: string;
  initialDraft: TFilter;
  appliedFilter: TFilter;
  defaultFilter: TFilter;
  primaryFields: FilterFieldConfig<TFilter>[];
  collapsibleSections: readonly CollapsibleFilterSectionConfig<TFilter>[];
  countActiveFilters: (f: TFilter) => number;
  previewMatchCount?: (draft: TFilter) => number;
  preserveQuickSearchOnReset?: (
    currentApplied: TFilter,
    baseDefault: TFilter
  ) => TFilter;
  onApply: (committed: TFilter) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TFilter>(() => initialDraft);
  const [expandedSections, setExpandedSections] = useState<
    Record<string, boolean>
  >(() => buildInitialExpandedSections(collapsibleSections, initialDraft));

  const updateDraft = useCallback<DraftUpdater<TFilter>>((updater) => {
    setDraft((prev) => updater(prev));
  }, []);

  const allFields: FilterFieldConfig<TFilter>[] = [
    ...primaryFields,
    ...collapsibleSections.flatMap((s) => s.fields),
  ];

  const hasInvalidDateRange = allFields.some(
    (f) =>
      f.kind === "DATE_RANGE" &&
      isDateRangeInvalid(f.getFrom(draft), f.getTo(draft))
  );

  const draftActiveCount = countActiveFilters(draft);
  const matchedCount =
    !hasInvalidDateRange && previewMatchCount
      ? previewMatchCount(draft)
      : null;

  const handleResetDraft = () => {
    const resetTarget = preserveQuickSearchOnReset
      ? preserveQuickSearchOnReset(appliedFilter, defaultFilter)
      : defaultFilter;
    setDraft(resetTarget);
  };

  return (
    <div
      data-testid="manager-approval-filter-sheet"
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-[430px] bg-white rounded-t-3xl max-h-[86vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 shrink-0" />

        {/* Sticky Sheet Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 bg-white">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 font-display truncate">
              {title}
            </h3>
            <p className="text-[11px] text-slate-500">
              {draftActiveCount > 0
                ? `Đang chọn ${draftActiveCount} tiêu chí lọc`
                : "Chưa chọn điều kiện lọc nâng cao"}
            </p>
          </div>
          <button
            type="button"
            data-testid="filter-sheet-close-btn"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Đóng bộ lọc"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Filter Body */}
        <div className="p-4 overflow-y-auto overscroll-contain space-y-4 flex-1">
          {primaryFields.map((field) => (
            <React.Fragment key={field.id}>
              <FilterFieldRenderer
                field={field}
                draft={draft}
                updateDraft={updateDraft}
              />
            </React.Fragment>
          ))}

          {collapsibleSections.map((sec) => {
            const isOpen = Boolean(expandedSections[sec.id]);
            const secActiveCount = sec.fields.filter((f) =>
              isFieldActive(f, draft)
            ).length;
            return (
              <div
                key={sec.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden"
              >
                <button
                  type="button"
                  data-testid={`filter-section-toggle-${sec.id}`}
                  aria-expanded={isOpen}
                  onClick={() =>
                    setExpandedSections((prev) => ({
                      ...prev,
                      [sec.id]: !prev[sec.id],
                    }))
                  }
                  className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 transition-colors"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-slate-900 block">
                      {sec.title}
                      {secActiveCount > 0 ? (
                        <span className="ml-1.5 text-[#558BAD] tabular-nums">
                          ({secActiveCount})
                        </span>
                      ) : null}
                    </span>
                    {sec.subtitle ? (
                      <span className="text-[11px] text-slate-500 block">
                        {sec.subtitle}
                      </span>
                    ) : null}
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>
                {isOpen ? (
                  <div className="p-3.5 pt-2.5 border-t border-slate-200/80 space-y-4 bg-white">
                    {sec.fields.map((field) => (
                      <React.Fragment key={field.id}>
                        <FilterFieldRenderer
                          field={field}
                          draft={draft}
                          updateDraft={updateDraft}
                        />
                      </React.Fragment>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Sticky Sheet Footer — Brand Blue matching Attendance TicketFilterBottomSheet */}
        <div className="px-4 py-3 border-t border-slate-200 bg-white grid grid-cols-[auto_1fr] gap-2.5 shrink-0 pb-safe">
          <button
            type="button"
            data-testid="filter-sheet-reset-btn"
            onClick={handleResetDraft}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Đặt lại</span>
          </button>
          <button
            type="button"
            data-testid="filter-sheet-apply-btn"
            disabled={hasInvalidDateRange}
            onClick={() => {
              if (!hasInvalidDateRange) {
                onApply(draft);
              }
            }}
            className="min-h-[44px] px-4 rounded-xl bg-[#558BAD] hover:bg-[#446E8A] text-white text-xs font-bold disabled:bg-slate-200 disabled:text-slate-400 disabled:pointer-events-none transition-colors whitespace-nowrap tabular-nums"
          >
            {matchedCount !== null
              ? `Áp dụng (${matchedCount} yêu cầu)`
              : "Áp dụng bộ lọc"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ManagerApprovalFilterSheet<TFilter>({
  open,
  title,
  appliedFilter,
  defaultFilter,
  primaryFields,
  collapsibleSections,
  countActiveFilters,
  previewMatchCount,
  preserveQuickSearchOnReset,
  scopeSessionKey = "default-scope",
  onApply,
  onClose,
}: {
  open: boolean;
  title: string;
  appliedFilter: TFilter;
  defaultFilter: TFilter;
  primaryFields: FilterFieldConfig<TFilter>[];
  collapsibleSections?: readonly CollapsibleFilterSectionConfig<TFilter>[];
  countActiveFilters: (f: TFilter) => number;
  previewMatchCount?: (draft: TFilter) => number;
  preserveQuickSearchOnReset?: (
    currentApplied: TFilter,
    baseDefault: TFilter
  ) => TFilter;
  /** Persona + authorized branch scope signature so mid-session scope changes cleanly reset draft (§14.7) */
  scopeSessionKey?: string;
  onApply: (committed: TFilter) => void;
  onClose: () => void;
}) {
  const prevOpenScopeRef = useRef<string | null>(null);

  if (!open) {
    prevOpenScopeRef.current = null;
    return null;
  }

  const scopeChangedWhileOpen =
    prevOpenScopeRef.current !== null &&
    prevOpenScopeRef.current !== scopeSessionKey;
  prevOpenScopeRef.current = scopeSessionKey;

  const resolvedSections =
    collapsibleSections ??
    (EMPTY_COLLAPSIBLE_SECTIONS as unknown as readonly CollapsibleFilterSectionConfig<TFilter>[]);

  const initialDraft = scopeChangedWhileOpen ? defaultFilter : appliedFilter;

  return (
    <React.Fragment key={scopeSessionKey}>
      <FilterSheetSession
        title={title}
        initialDraft={initialDraft}
        appliedFilter={appliedFilter}
        defaultFilter={defaultFilter}
        primaryFields={primaryFields}
        collapsibleSections={resolvedSections}
        countActiveFilters={countActiveFilters}
        previewMatchCount={previewMatchCount}
        preserveQuickSearchOnReset={preserveQuickSearchOnReset}
        onApply={onApply}
        onClose={onClose}
      />
    </React.Fragment>
  );
}

/**
 * Compact mobile operational list toolbar:
 * [ Tìm kiếm... (X) ] [ Lọc (n) ]
 * + Scoped result summary ("Hiển thị X/Y yêu cầu")
 * + Brand Blue removable applied filter chips + "Xóa bộ lọc" action.
 */
export const CompactApprovalListToolbar: React.FC<{
  searchQuery: string;
  searchPlaceholder: string;
  onSearchChange: (val: string) => void;
  activeFilterCount: number;
  onOpenFilterSheet: () => void;
  visibleCount: number;
  totalScopedCount: number;
  unitLabelVi?: string;
  appliedChips?: AppliedFilterChip[];
  onClearAllFilters: () => void;
}> = ({
  searchQuery,
  searchPlaceholder,
  onSearchChange,
  activeFilterCount,
  onOpenFilterSheet,
  visibleCount,
  totalScopedCount,
  unitLabelVi = "yêu cầu",
  appliedChips = [],
  onClearAllFilters,
}) => {
  const hasAnyFilterOrSearch =
    activeFilterCount > 0 || searchQuery.trim().length > 0;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full min-h-[44px] pl-9 pr-9 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#558BAD]"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
              aria-label="Xóa từ khóa tìm kiếm"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        <button
          type="button"
          data-testid="open-domain-filter-btn"
          onClick={onOpenFilterSheet}
          className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            activeFilterCount > 0
              ? "bg-[#558BAD] border-[#558BAD] text-white hover:bg-[#446E8A]"
              : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span className="tabular-nums">
            {activeFilterCount > 0 ? `Lọc (${activeFilterCount})` : "Lọc"}
          </span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 px-0.5 text-xs">
        <span className="text-slate-600 tabular-nums">
          Hiển thị{" "}
          <strong className="text-slate-900 font-semibold">
            {visibleCount}/{totalScopedCount}
          </strong>{" "}
          {unitLabelVi}
        </span>
        {hasAnyFilterOrSearch ? (
          <button
            type="button"
            onClick={onClearAllFilters}
            className="text-xs font-semibold text-[#558BAD] hover:text-[#446E8A] whitespace-nowrap"
          >
            Xóa bộ lọc
          </button>
        ) : null}
      </div>

      {appliedChips.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {appliedChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[#558BAD]/35 bg-[#F0F6FA] text-[11px] font-medium text-[#446E8A] flex items-center gap-1.5 hover:bg-[#558BAD]/15 transition-colors max-w-full"
            >
              <span className="truncate">{chip.label}</span>
              <X className="w-3 h-3 text-[#558BAD] shrink-0" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};

/**
 * Distinct Empty States (§40):
 * 1. No requests in scope (totalScopedCount === 0)
 * 2. No requests matching applied filters/search (totalScopedCount > 0 && visibleCount === 0)
 */
export const ScopedListEmptyState: React.FC<{
  totalScopedCount: number;
  emptyScopeMessageVi: string;
  emptyFilteredMessageVi?: string;
  onClearAllFilters: () => void;
}> = ({
  totalScopedCount,
  emptyScopeMessageVi,
  emptyFilteredMessageVi = "Không có yêu cầu nào khớp với điều kiện tìm kiếm hoặc bộ lọc đang áp dụng.",
  onClearAllFilters,
}) => {
  if (totalScopedCount === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-1.5">
        <p className="text-xs font-semibold text-slate-800">
          Chưa có yêu cầu trong phạm vi quản lý
        </p>
        <p className="text-xs text-slate-500 leading-relaxed">
          {emptyScopeMessageVi}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
      <div className="space-y-1">
        <p className="text-xs font-semibold text-slate-800">
          Không tìm thấy yêu cầu phù hợp
        </p>
        <p className="text-xs text-slate-500 leading-relaxed">
          {emptyFilteredMessageVi}
        </p>
      </div>
      <button
        type="button"
        onClick={onClearAllFilters}
        className="min-h-[44px] px-4 rounded-xl bg-[#558BAD] text-white text-xs font-semibold hover:bg-[#446E8A] transition-colors whitespace-nowrap"
      >
        Xóa bộ lọc
      </button>
    </div>
  );
};
