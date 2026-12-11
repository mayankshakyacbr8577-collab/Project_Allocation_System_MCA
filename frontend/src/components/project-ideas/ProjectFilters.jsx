import { Search } from "lucide-react";

const selectClass =
    "h-10 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 outline-none transition focus:border-[#23418F] focus:ring-2 focus:ring-blue-100";

function FilterSelect({ label, value, onChange, options }) {
    return (
        <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {label}
            </span>
            <select
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className={selectClass}
            >
                <option value="">All {label}s</option>
                {options.map((option) => (
                    <option key={option.id} value={option.id}>
                        {option.name}
                    </option>
                ))}
            </select>
        </label>
    );
}

function ProjectFilters({
    filters,
    onFilterChange,
    lookups,
    showApprovalStatus = false,
    showContributorType = false,
    compact = false,
}) {
    const difficulties = [
        { value: "EASY", label: "Easy" },
        { value: "INTERMEDIATE", label: "Intermediate" },
        { value: "ADVANCED", label: "Advanced" },
    ];
    const approvalStatuses = [
        { value: "PENDING_REVIEW", label: "Pending Review" },
        { value: "APPROVED", label: "Approved" },
        { value: "REJECTED", label: "Rejected" },
    ];
    const contributorTypes = [
        { value: "STUDENT", label: "Student" },
        { value: "ALUMNI", label: "Alumni" },
        { value: "FACULTY", label: "Faculty" },
        { value: "ADMIN", label: "Admin" },
    ];

    if (compact) {
        const inlineSelectClass =
            "h-10 max-w-[155px] rounded-lg border border-slate-200 bg-white px-2.5 text-[12.5px] font-medium text-slate-700 outline-none transition focus:border-[#1E3A8A] focus:ring-2 focus:ring-blue-100";

        return (
            <div className={`flex flex-wrap items-center gap-2.5 ${showContributorType ? "" : "xl:flex-nowrap"}`}>
                <div className="relative min-w-[190px] flex-1">
                    <Search
                        size={15}
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                        type="text"
                        value={filters.search}
                        onChange={(e) => onFilterChange("search", e.target.value)}
                        placeholder="Search by project title or ID..."
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[12.5px] text-slate-700 outline-none transition focus:border-[#1E3A8A] focus:ring-2 focus:ring-blue-100"
                    />
                </div>

                <select
                    aria-label="Filter by category"
                    value={filters.category_id}
                    onChange={(e) => onFilterChange("category_id", e.target.value)}
                    className={inlineSelectClass}
                >
                    <option value="">Category: All</option>
                    {(lookups.categories || []).map((opt) => (
                        <option key={opt.id} value={opt.id}>
                            Category: {opt.name}
                        </option>
                    ))}
                </select>

                <select
                    aria-label="Filter by SDG"
                    value={filters.sdg_id}
                    onChange={(e) => onFilterChange("sdg_id", e.target.value)}
                    className={inlineSelectClass}
                >
                    <option value="">SDG: All</option>
                    {(lookups.sdgs || []).map((opt) => (
                        <option key={opt.id} value={opt.id}>
                            SDG: {opt.code || opt.name}
                        </option>
                    ))}
                </select>

                <select
                    aria-label="Filter by domain"
                    value={filters.domain_id}
                    onChange={(e) => onFilterChange("domain_id", e.target.value)}
                    className={inlineSelectClass}
                >
                    <option value="">Domain: All</option>
                    {(lookups.domains || []).map((opt) => (
                        <option key={opt.id} value={opt.id}>
                            Domain: {opt.name}
                        </option>
                    ))}
                </select>

                <select
                    aria-label="Filter by difficulty"
                    value={filters.difficulty}
                    onChange={(e) => onFilterChange("difficulty", e.target.value)}
                    className={inlineSelectClass}
                >
                    <option value="">Difficulty: All</option>
                    {difficulties.map((d) => (
                        <option key={d.value} value={d.value}>
                            Difficulty: {d.label}
                        </option>
                    ))}
                </select>

                {showContributorType && (
                    <select
                        aria-label="Filter by source"
                        value={filters.contributor_type || ""}
                        onChange={(e) => onFilterChange("contributor_type", e.target.value)}
                        className={inlineSelectClass}
                    >
                        <option value="">Source: All</option>
                        {contributorTypes.map((c) => (
                            <option key={c.value} value={c.value}>
                                Source: {c.label}
                            </option>
                        ))}
                    </select>
                )}
            </div>
        );
    }

    return (
        <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-[220px] flex-1 flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Search
                </span>
                <div className="relative">
                    <Search
                        size={16}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                        type="text"
                        value={filters.search}
                        onChange={(e) => onFilterChange("search", e.target.value)}
                        placeholder="Search by title or project code..."
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[13px] text-slate-700 outline-none transition focus:border-[#23418F] focus:ring-2 focus:ring-blue-100"
                    />
                </div>
            </label>

            <FilterSelect
                label="Category"
                value={filters.category_id}
                onChange={(v) => onFilterChange("category_id", v)}
                options={lookups.categories}
            />
            <FilterSelect
                label="SDG"
                value={filters.sdg_id}
                onChange={(v) => onFilterChange("sdg_id", v)}
                options={lookups.sdgs}
            />
            <FilterSelect
                label="Domain"
                value={filters.domain_id}
                onChange={(v) => onFilterChange("domain_id", v)}
                options={lookups.domains}
            />

            <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Difficulty
                </span>
                <select
                    value={filters.difficulty}
                    onChange={(e) => onFilterChange("difficulty", e.target.value)}
                    className={selectClass}
                >
                    <option value="">All</option>
                    {difficulties.map((d) => (
                        <option key={d.value} value={d.value}>
                            {d.label}
                        </option>
                    ))}
                </select>
            </label>

            {showContributorType && (
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Submitted By
                    </span>
                    <select
                        value={filters.contributor_type || ""}
                        onChange={(e) => onFilterChange("contributor_type", e.target.value)}
                        className={selectClass}
                    >
                        <option value="">All Contributors</option>
                        {contributorTypes.map((c) => (
                            <option key={c.value} value={c.value}>
                                {c.label}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            {showApprovalStatus && (
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Approval Status
                    </span>
                    <select
                        value={filters.approval_status}
                        onChange={(e) => onFilterChange("approval_status", e.target.value)}
                        className={selectClass}
                    >
                        <option value="">All</option>
                        {approvalStatuses.map((s) => (
                            <option key={s.value} value={s.value}>
                                {s.label}
                            </option>
                        ))}
                    </select>
                </label>
            )}
        </div>
    );
}

export default ProjectFilters;
