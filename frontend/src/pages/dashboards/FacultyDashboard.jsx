import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    AlertTriangle,
    CheckSquare,
    ChevronLeft,
    ChevronRight,
    Download,
    Landmark,
    Plus,
} from "lucide-react";
import { getFacultyAnalytics } from "../../services/adminAnalyticsService";
import { exportAllocationsExcel } from "../../services/allocationService";

const PAGE_SIZE = 4;

const STATUS_BADGE_MAP = {
    ASSIGNED: {
        label: "Assigned",
        dot: "bg-emerald-600",
        pill: "bg-emerald-50 text-emerald-700",
    },
    IN_PROGRESS: {
        label: "In Progress",
        dot: "bg-emerald-600",
        pill: "bg-emerald-50 text-emerald-700",
    },
    PENDING_APPROVAL: {
        label: "Pending Approval",
        dot: "bg-slate-400",
        pill: "bg-slate-100 text-slate-600",
    },
    COMPLETED: {
        label: "Completed",
        dot: "bg-emerald-600",
        pill: "bg-emerald-50 text-emerald-700",
    },
    CHANGED: {
        label: "Changed",
        dot: "bg-slate-400",
        pill: "bg-slate-100 text-slate-600",
    },
};

const CATEGORY_LABELS = {
    INTEREST_MISMATCH: "Interest mismatch",
    TECHNOLOGY_ISSUE: "Technology issue",
    TEAM_ISSUE: "Team issue",
    PROJECT_DIFFICULTY: "Project difficulty",
};

const formatAssignedDate = (value) => {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

const formatConcernTime = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    const diffMs = Date.now() - date.getTime();
    const hours = Math.floor(diffMs / 3600000);
    if (hours < 1) {
        const mins = Math.max(1, Math.floor(diffMs / 60000));
        return `${mins}m ago`;
    }
    if (hours < 24) return `${hours}h ago`;
    if (hours < 48) return "Yesterday";
    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
    });
};

function FacultyDashboard() {
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState("");
    const [analytics, setAnalytics] = useState(null);
    const [page, setPage] = useState(1);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            try {
                const res = await getFacultyAnalytics();
                if (!cancelled) {
                    setAnalytics(res.analytics || null);
                    setError("");
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.message ||
                            "Unable to load faculty dashboard."
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleExportReport = async () => {
        try {
            setExporting(true);
            await exportAllocationsExcel();
        } catch (err) {
            setError(
                err.response?.data?.message || "Unable to export supervision report."
            );
        } finally {
            setExporting(false);
        }
    };

    const faculty = analytics?.faculty || {};
    const kpis = analytics?.kpis || {};
    const recentAllocations = useMemo(
        () => analytics?.recentAllocations || [],
        [analytics]
    );
    const pendingConcerns = analytics?.pendingConcernsList || [];

    const totalPages = Math.max(1, Math.ceil(recentAllocations.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);

    const paginatedAssignments = useMemo(() => {
        const start = (safePage - 1) * PAGE_SIZE;
        return recentAllocations.slice(start, start + PAGE_SIZE);
    }, [recentAllocations, safePage]);

    if (loading) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                Loading your supervision overview...
            </div>
        );
    }

    if (error && !analytics) {
        return (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
                {error}
            </div>
        );
    }

    const totalRecords = kpis.totalAllocations ?? recentAllocations.length;
    const startIdx = recentAllocations.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
    const endIdx = Math.min(safePage * PAGE_SIZE, recentAllocations.length);

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        Faculty Dashboard
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Welcome back, {faculty.name || "Faculty"}. Here is your project supervision overview.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={handleExportReport}
                        disabled={exporting}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60"
                    >
                        <Download size={14} />
                        {exporting ? "Exporting..." : "Export Report"}
                    </button>

                    <Link
                        to="/faculty/assignments"
                        className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#172f73]"
                    >
                        <Plus size={14} />
                        Assign Project
                    </Link>
                </div>
            </div>

            {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                    {error}
                </div>
            )}

            {/* 3 KPI Cards */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {/* Assigned Projects */}
                <div className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#1E3A8A]">
                        <CheckSquare size={18} strokeWidth={1.9} />
                    </div>
                    <div>
                        <p className="text-xs font-medium text-slate-500">
                            Assigned Projects
                        </p>
                        <p className="mt-1.5 text-2xl font-bold leading-none text-slate-900">
                            {kpis.totalAllocations || 0}
                        </p>
                        <p className="mt-2 text-[11px] text-slate-400">
                            {kpis.addedThisMonth || 0} added this month
                        </p>
                    </div>
                </div>

                {/* Students Guided */}
                <div className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#1E3A8A]">
                        <Landmark size={18} strokeWidth={1.9} />
                    </div>
                    <div>
                        <p className="text-xs font-medium text-slate-500">
                            Students Guided
                        </p>
                        <p className="mt-1.5 text-2xl font-bold leading-none text-slate-900">
                            {kpis.studentsGuided || 0}
                        </p>
                        <p className="mt-2 text-[11px] text-slate-400">
                            {kpis.primaryBatch || "2025-27"} batch
                        </p>
                    </div>
                </div>

                {/* Pending Concerns */}
                <div className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FF] text-[#1E3A8A]">
                        <AlertTriangle size={18} strokeWidth={1.9} />
                    </div>
                    <div>
                        <p className="text-xs font-medium text-slate-500">
                            Pending Concerns
                        </p>
                        <p className="mt-1.5 text-2xl font-bold leading-none text-slate-900">
                            {kpis.openConcerns || 0}
                        </p>
                        <p className="mt-2 text-[11px] text-slate-400">
                            {(kpis.openConcerns || 0) > 0
                                ? "Requires attention"
                                : "All caught up"}
                        </p>
                    </div>
                </div>
            </div>

            {/* Bottom 2-Column Section: Recent Assignments (2 cols) + Pending Concerns (1 col) */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Recent Assignments */}
                <section className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-2">
                    <div>
                        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                            <div>
                                <h2 className="text-base font-semibold text-slate-900">
                                    Recent Assignments
                                </h2>
                                <p className="mt-0.5 text-xs text-slate-500">
                                    Projects assigned to your student teams
                                </p>
                            </div>
                            <Link
                                to="/faculty/history"
                                className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                            >
                                View all
                            </Link>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[600px] text-left text-xs">
                                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                    <tr>
                                        <th className="px-6 py-3">Project</th>
                                        <th className="px-4 py-3">Team</th>
                                        <th className="px-4 py-3">Assigned</th>
                                        <th className="px-6 py-3">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {paginatedAssignments.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={4}
                                                className="px-6 py-10 text-center text-xs text-slate-500"
                                            >
                                                No supervised assignments yet.
                                            </td>
                                        </tr>
                                    ) : (
                                        paginatedAssignments.map((row) => {
                                            const badge =
                                                STATUS_BADGE_MAP[row.status] ||
                                                STATUS_BADGE_MAP.ASSIGNED;

                                            return (
                                                <tr key={row.id} className="hover:bg-slate-50/70">
                                                    <td className="px-6 py-3.5 font-semibold text-slate-800">
                                                        {row.project_title}
                                                    </td>
                                                    <td className="px-4 py-3.5 text-slate-600">
                                                        {row.target_name}
                                                    </td>
                                                    <td className="px-4 py-3.5 text-slate-500">
                                                        {formatAssignedDate(row.assigned_date)}
                                                    </td>
                                                    <td className="px-6 py-3.5">
                                                        <span
                                                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.pill}`}
                                                        >
                                                            <span
                                                                className={`h-1.5 w-1.5 rounded-full ${badge.dot}`}
                                                            />
                                                            {badge.label}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Footer Pagination */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500">
                        <span>
                            Showing {startIdx}-{endIdx} of {totalRecords} records
                        </span>

                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                disabled={safePage <= 1}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                aria-label="Previous page"
                                className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                            >
                                <ChevronLeft size={14} />
                            </button>

                            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
                                (num) => (
                                    <button
                                        key={num}
                                        type="button"
                                        onClick={() => setPage(num)}
                                        className={`flex h-7 min-w-[28px] items-center justify-center rounded-md border px-2 text-xs font-semibold transition ${
                                            num === safePage
                                                ? "border-[#1E3A8A] bg-[#1E3A8A] text-white"
                                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                        }`}
                                    >
                                        {num}
                                    </button>
                                )
                            )}

                            <button
                                type="button"
                                disabled={safePage >= totalPages}
                                onClick={() =>
                                    setPage((p) => Math.min(totalPages, p + 1))
                                }
                                aria-label="Next page"
                                className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                            >
                                <ChevronRight size={14} />
                            </button>
                        </div>
                    </div>
                </section>

                {/* Pending Concerns */}
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                    <div className="border-b border-slate-100 px-6 py-4">
                        <h2 className="text-base font-semibold text-slate-900">
                            Pending Concerns
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                            Student requests requiring review
                        </p>
                    </div>

                    <div className="divide-y divide-slate-100">
                        {pendingConcerns.length === 0 ? (
                            <div className="px-6 py-12 text-center">
                                <p className="text-xs text-slate-500">
                                    No pending student concerns right now.
                                </p>
                                <Link
                                    to="/faculty/concerns"
                                    className="mt-2 inline-block text-xs font-semibold text-[#1E3A8A] hover:underline"
                                >
                                    View all concerns
                                </Link>
                            </div>
                        ) : (
                            pendingConcerns.map((concern) => {
                                const initial = (concern.studentName || "S")
                                    .trim()
                                    .charAt(0)
                                    .toUpperCase();

                                return (
                                    <Link
                                        key={concern.id}
                                        to="/faculty/concerns"
                                        className="flex items-center justify-between gap-3 px-6 py-4 transition hover:bg-slate-50/70"
                                    >
                                        <div className="flex min-w-0 items-center gap-3">
                                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF4FF] text-xs font-bold text-[#1E3A8A]">
                                                {initial}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="truncate text-[13px] font-semibold text-slate-900">
                                                    {concern.studentName}
                                                </p>
                                                <p className="truncate text-[11.5px] text-slate-500">
                                                    {CATEGORY_LABELS[concern.category] ||
                                                        concern.reasonSummary}
                                                </p>
                                            </div>
                                        </div>

                                        <span className="shrink-0 text-[11px] text-slate-400">
                                            {formatConcernTime(concern.submittedAt)}
                                        </span>
                                    </Link>
                                );
                            })
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}

export default FacultyDashboard;
