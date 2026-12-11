import { useCallback, useEffect, useState } from "react";
import {
    AlertTriangle,
    ArrowLeftRight,
    CheckCircle2,
    Clock,
    Download,
    Eye,
    MessageSquare,
    Paperclip,
    RotateCcw,
    Search,
    X,
    XCircle,
} from "lucide-react";
import {
    downloadConcernAttachment,
    exportConcernsExcel,
    getConcerns,
    getConcernStats,
    reassignProject,
    reviewConcern,
} from "../../../services/concernService";
import { getProjects } from "../../../services/projectService";
import formatStatusLabel from "../../../utils/formatLabel";

const CATEGORY_LABELS = {
    INTEREST_MISMATCH: "Interest Mismatch",
    TECHNOLOGY_ISSUE: "Technology Issue",
    TEAM_ISSUE: "Team Issue",
    PROJECT_DIFFICULTY: "Project Difficulty",
};

const CATEGORY_COLORS = {
    INTEREST_MISMATCH: "border-blue-200 bg-blue-50 text-blue-700",
    TECHNOLOGY_ISSUE: "border-purple-200 bg-purple-50 text-purple-700",
    TEAM_ISSUE: "border-orange-200 bg-orange-50 text-orange-700",
    PROJECT_DIFFICULTY: "border-red-200 bg-red-50 text-red-700",
};

const STATUS_LABELS = {
    PENDING_REVIEW: "Pending Review",
    UNDER_DISCUSSION: "Under Discussion",
    APPROVED: "Approved",
    REJECTED: "Rejected",
};

const STATUS_COLORS = {
    PENDING_REVIEW: "border-amber-200 bg-amber-50 text-amber-700",
    UNDER_DISCUSSION: "border-blue-200 bg-blue-50 text-blue-700",
    APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-700",
    REJECTED: "border-red-200 bg-red-50 text-red-700",
};

const formatDate = (value) => {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

function FacultyConcerns() {
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [stats, setStats] = useState({
        total: 0,
        pendingReview: 0,
        underDiscussion: 0,
        approved: 0,
        rejected: 0,
        avgResponseHours: null,
    });
    const [concerns, setConcerns] = useState([]);
    const [pagination, setPagination] = useState({
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 1,
    });

    const [search, setSearch] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [page, setPage] = useState(1);

    const [detailConcern, setDetailConcern] = useState(null);

    const [reassignTarget, setReassignTarget] = useState(null);
    const [availableProjects, setAvailableProjects] = useState([]);
    const [loadingProjects, setLoadingProjects] = useState(false);
    const [selectedNewProjectId, setSelectedNewProjectId] = useState("");
    const [reassignmentReason, setReassignmentReason] = useState("");

    const fetchStats = useCallback(async () => {
        try {
            const res = await getConcernStats();
            if (res?.stats) setStats(res.stats);
        } catch {
            // Non-blocking KPI refresh
        }
    }, []);

    const fetchQueue = useCallback(async () => {
        try {
            setLoading(true);
            setError("");
            const res = await getConcerns({
                page,
                limit: 10,
                search: search || undefined,
                category: categoryFilter || undefined,
                status: statusFilter || undefined,
            });
            setConcerns(res.concerns || []);
            setPagination(
                res.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 }
            );
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    err.message ||
                    "Failed to load student concerns."
            );
        } finally {
            setLoading(false);
        }
    }, [page, search, categoryFilter, statusFilter]);

    useEffect(() => {
        let cancelled = false;
        const init = async () => {
            try {
                const res = await getConcernStats();
                if (!cancelled && res?.stats) setStats(res.stats);
            } catch {
                // Non-blocking KPI refresh
            }
        };
        init();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const delayMs = search ? 200 : 0;
        const timer = setTimeout(fetchQueue, delayMs);
        return () => clearTimeout(timer);
    }, [fetchQueue, search]);

    const handleReviewDecision = async (concernId, decision) => {
        try {
            setActionLoading(true);
            setError("");
            setSuccess("");
            const res = await reviewConcern(concernId, { decision });
            setSuccess(res.message || "Concern status updated.");
            if (detailConcern?.id === concernId) {
                setDetailConcern((prev) =>
                    prev ? { ...prev, status: decision } : null
                );
            }
            await Promise.all([fetchStats(), fetchQueue()]);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    err.message ||
                    "Unable to update concern status."
            );
        } finally {
            setActionLoading(false);
        }
    };

    const openReassignModal = async (concern) => {
        setReassignTarget(concern);
        setSelectedNewProjectId("");
        setReassignmentReason("");
        setError("");
        try {
            setLoadingProjects(true);
            const res = await getProjects({
                approval_status: "APPROVED",
                limit: 100,
            });
            const list = (res.data || []).filter(
                (p) =>
                    Number(p.id) !== Number(concern.projectId) &&
                    (p.availability_status === "AVAILABLE" || Boolean(p.allow_multiple_teams))
            );
            setAvailableProjects(list);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    err.message ||
                    "Failed to load available projects."
            );
        } finally {
            setLoadingProjects(false);
        }
    };

    const handleReassignSubmit = async (e) => {
        e.preventDefault();
        if (!reassignTarget || !selectedNewProjectId) return;

        try {
            setActionLoading(true);
            setError("");
            setSuccess("");
            const res = await reassignProject(reassignTarget.id, {
                newProjectId: Number(selectedNewProjectId),
                reassignmentReason: reassignmentReason.trim() || undefined,
            });
            setSuccess(
                res.message || "Student reassigned to new project successfully."
            );
            setReassignTarget(null);
            await Promise.all([fetchStats(), fetchQueue()]);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    err.message ||
                    "Unable to reassign project."
            );
        } finally {
            setActionLoading(false);
        }
    };

    const kpiCards = [
        {
            label: "Pending Review",
            value: stats.pendingReview || 0,
            icon: Clock,
            accent: "bg-amber-50 text-amber-700",
        },
        {
            label: "Under Discussion",
            value: stats.underDiscussion || 0,
            icon: MessageSquare,
            accent: "bg-blue-50 text-blue-700",
        },
        {
            label: "Approved",
            value: stats.approved || 0,
            icon: CheckCircle2,
            accent: "bg-emerald-50 text-emerald-700",
        },
        {
            label: "Rejected",
            value: stats.rejected || 0,
            icon: XCircle,
            accent: "bg-red-50 text-red-700",
        },
    ];

    const hasActiveFilters = Boolean(search || categoryFilter || statusFilter);

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-3">
                        <h1 className="text-2xl font-bold tracking-tight text-[#0B1B5A]">
                            Student Concerns
                        </h1>
                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-0.5 text-xs font-bold text-amber-700">
                            {stats.pendingReview || 0} Pending
                        </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                        Review student project concerns, collaborate on resolutions, and reassign approved cases.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {stats.avgResponseHours !== null &&
                        stats.avgResponseHours !== undefined && (
                            <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600 shadow-xs">
                                Avg Resolution Time:{" "}
                                <span className="font-bold text-slate-900">
                                    {stats.avgResponseHours} hrs
                                </span>
                            </div>
                        )}
                    <button
                        type="button"
                        onClick={() =>
                            exportConcernsExcel({
                                search: search || undefined,
                                category: categoryFilter || undefined,
                                status: statusFilter || undefined,
                            }).catch(() => setError("Unable to export concerns."))
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
                    >
                        <Download size={14} />
                        Export Requests
                    </button>
                </div>
            </div>

            {error && (
                <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <AlertTriangle size={17} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {success && (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                    <span>{success}</span>
                </div>
            )}

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {kpiCards.map((card) => {
                    const Icon = card.icon;
                    return (
                        <div
                            key={card.label}
                            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                        >
                            <div>
                                <p className="text-xs font-semibold text-slate-500">
                                    {card.label}
                                </p>
                                <p className="mt-1.5 text-2xl font-extrabold text-slate-900">
                                    {card.value}
                                </p>
                            </div>
                            <div
                                className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.accent}`}
                            >
                                <Icon size={20} />
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Filters & Table */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
                    <div className="relative min-w-[220px] flex-1">
                        <Search
                            size={16}
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Search student, project, reason..."
                            className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm text-slate-800 outline-none focus:border-[#0A4FD8]"
                        />
                    </div>

                    <select
                        value={categoryFilter}
                        onChange={(e) => {
                            setCategoryFilter(e.target.value);
                            setPage(1);
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-[#0A4FD8]"
                    >
                        <option value="">All Categories</option>
                        <option value="INTEREST_MISMATCH">Interest Mismatch</option>
                        <option value="TECHNOLOGY_ISSUE">Technology Issue</option>
                        <option value="TEAM_ISSUE">Team Issue</option>
                        <option value="PROJECT_DIFFICULTY">Project Difficulty</option>
                    </select>

                    <select
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value);
                            setPage(1);
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-[#0A4FD8]"
                    >
                        <option value="">All Statuses</option>
                        <option value="PENDING_REVIEW">Pending Review</option>
                        <option value="UNDER_DISCUSSION">Under Discussion</option>
                        <option value="APPROVED">Approved</option>
                        <option value="REJECTED">Rejected</option>
                    </select>

                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch("");
                                setCategoryFilter("");
                                setStatusFilter("");
                                setPage(1);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
                        >
                            <RotateCcw size={14} />
                            Reset
                        </button>
                    )}
                </div>

                {loading ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                        Loading concerns review queue...
                    </div>
                ) : concerns.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                        No student concerns match the selected filters.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                                <tr>
                                    <th className="px-4 py-3 font-semibold">Student</th>
                                    <th className="px-4 py-3 font-semibold">Current Project</th>
                                    <th className="px-4 py-3 font-semibold">Category</th>
                                    <th className="px-4 py-3 font-semibold">Submitted</th>
                                    <th className="px-4 py-3 font-semibold">Status</th>
                                    <th className="px-4 py-3 text-right font-semibold">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {concerns.map((concern) => {
                                    const canReview =
                                        concern.status === "PENDING_REVIEW" ||
                                        concern.status === "UNDER_DISCUSSION";
                                    return (
                                        <tr key={concern.id} className="hover:bg-slate-50/60">
                                            <td className="px-4 py-3">
                                                <p className="font-semibold text-slate-900">
                                                    {concern.studentName}
                                                </p>
                                                <p className="text-xs text-slate-500">
                                                    {concern.collegeId}
                                                </p>
                                            </td>
                                            <td className="px-4 py-3">
                                                <p className="font-medium text-slate-900">
                                                    {concern.projectTitle}
                                                </p>
                                                <p className="text-xs text-slate-500">
                                                    {concern.projectCode} · {concern.reasonSummary}
                                                </p>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                                        CATEGORY_COLORS[concern.category] || ""
                                                    }`}
                                                >
                                                    {CATEGORY_LABELS[concern.category] ||
                                                        formatStatusLabel(concern.category)}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-xs text-slate-500">
                                                {formatDate(concern.submittedAt)}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                                        STATUS_COLORS[concern.status] || ""
                                                    }`}
                                                >
                                                    {STATUS_LABELS[concern.status] ||
                                                        formatStatusLabel(concern.status)}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setDetailConcern(concern)}
                                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                                    >
                                                        <Eye size={13} />
                                                        View
                                                    </button>

                                                    {concern.status === "PENDING_REVIEW" && (
                                                        <button
                                                            type="button"
                                                            disabled={actionLoading}
                                                            onClick={() =>
                                                                handleReviewDecision(
                                                                    concern.id,
                                                                    "UNDER_DISCUSSION"
                                                                )
                                                            }
                                                            className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                                                        >
                                                            Discuss
                                                        </button>
                                                    )}

                                                    {canReview && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                disabled={actionLoading}
                                                                onClick={() =>
                                                                    handleReviewDecision(
                                                                        concern.id,
                                                                        "APPROVED"
                                                                    )
                                                                }
                                                                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                                                            >
                                                                Approve
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={actionLoading}
                                                                onClick={() =>
                                                                    handleReviewDecision(
                                                                        concern.id,
                                                                        "REJECTED"
                                                                    )
                                                                }
                                                                className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                                                            >
                                                                Reject
                                                            </button>
                                                        </>
                                                    )}

                                                    {concern.status === "APPROVED" &&
                                                        (concern.allocationStatus === "CHANGED" ? (
                                                            <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                                                                Reassigned
                                                            </span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    openReassignModal(concern)
                                                                }
                                                                className="inline-flex items-center gap-1 rounded-lg bg-[#0A4FD8] px-2.5 py-1 text-xs font-semibold text-white hover:brightness-110"
                                                            >
                                                                <ArrowLeftRight size={13} />
                                                                Change Project
                                                            </button>
                                                        ))}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                {pagination.totalPages > 1 && (
                    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
                        <span>
                            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                        </span>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                disabled={page <= 1}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40"
                            >
                                Previous
                            </button>
                            <button
                                type="button"
                                disabled={page >= pagination.totalPages}
                                onClick={() =>
                                    setPage((p) => Math.min(pagination.totalPages, p + 1))
                                }
                                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Detail Modal */}
            {detailConcern && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
                        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                            <div>
                                <p className="text-xs font-semibold text-slate-400">
                                    {detailConcern.studentName} ({detailConcern.collegeId}) ·{" "}
                                    {detailConcern.allocationCode}
                                </p>
                                <h3 className="mt-1 text-lg font-bold text-slate-900">
                                    {detailConcern.reasonSummary}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setDetailConcern(null)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="mt-4 space-y-3 text-sm">
                            <div className="flex flex-wrap gap-2">
                                <span
                                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                        CATEGORY_COLORS[detailConcern.category] || ""
                                    }`}
                                >
                                    {CATEGORY_LABELS[detailConcern.category] ||
                                        formatStatusLabel(detailConcern.category)}
                                </span>
                                <span
                                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                        STATUS_COLORS[detailConcern.status] || ""
                                    }`}
                                >
                                    {STATUS_LABELS[detailConcern.status] ||
                                        formatStatusLabel(detailConcern.status)}
                                </span>
                            </div>

                            <div>
                                <p className="text-xs font-semibold uppercase text-slate-400">
                                    Current Project
                                </p>
                                <p className="mt-0.5 font-medium text-slate-800">
                                    {detailConcern.projectTitle} ({detailConcern.projectCode})
                                </p>
                            </div>

                            <div>
                                <p className="text-xs font-semibold uppercase text-slate-400">
                                    Detailed Explanation
                                </p>
                                <p className="mt-1 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                                    {detailConcern.detailedExplanation}
                                </p>
                            </div>

                            {detailConcern.attachmentUrl && (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                                    <span className="flex items-center gap-2 truncate">
                                        <Paperclip size={13} className="shrink-0 text-[#23418F]" />
                                        <span className="truncate font-medium">
                                            {detailConcern.attachmentUrl.split("/").pop()}
                                        </span>
                                    </span>
                                    {!detailConcern.attachmentUrl.startsWith("attachment://") && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                downloadConcernAttachment(
                                                    detailConcern.id,
                                                    detailConcern.attachmentUrl.split("/").pop()
                                                )
                                            }
                                            className="font-semibold text-[#0A4FD8] hover:underline"
                                        >
                                            Download
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                                <div>
                                    <p className="text-slate-400">Submitted</p>
                                    <p className="font-semibold text-slate-800">
                                        {formatDate(detailConcern.submittedAt)}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-slate-400">Resolved</p>
                                    <p className="font-semibold text-slate-800">
                                        {formatDate(detailConcern.resolvedAt)}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Change Project / Reassign Modal */}
            {reassignTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <form
                        onSubmit={handleReassignSubmit}
                        className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
                    >
                        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                            <div>
                                <h3 className="text-lg font-bold text-slate-900">
                                    Change Project Allocation
                                </h3>
                                <p className="mt-0.5 text-xs text-slate-500">
                                    Reassign {reassignTarget.studentName} ({reassignTarget.collegeId}) from{" "}
                                    <span className="font-semibold text-slate-700">
                                        {reassignTarget.projectTitle}
                                    </span>
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setReassignTarget(null)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="mt-4 space-y-4">
                            <div>
                                <label
                                    htmlFor="new-project-select"
                                    className="mb-1.5 block text-xs font-semibold uppercase text-slate-600"
                                >
                                    Select Replacement Project *
                                </label>
                                {loadingProjects ? (
                                    <p className="text-xs text-slate-500">
                                        Loading approved available projects...
                                    </p>
                                ) : (
                                    <select
                                        id="new-project-select"
                                        required
                                        value={selectedNewProjectId}
                                        onChange={(e) =>
                                            setSelectedNewProjectId(e.target.value)
                                        }
                                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0A4FD8]"
                                    >
                                        <option value="">
                                            -- Choose an available approved project --
                                        </option>
                                        {availableProjects.map((project) => (
                                            <option key={project.id} value={project.id}>
                                                {project.project_code} — {project.title}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>

                            <div>
                                <label
                                    htmlFor="reassignment-reason"
                                    className="mb-1.5 block text-xs font-semibold uppercase text-slate-600"
                                >
                                    Reassignment Remarks (Optional)
                                </label>
                                <textarea
                                    id="reassignment-reason"
                                    rows={3}
                                    value={reassignmentReason}
                                    onChange={(e) => setReassignmentReason(e.target.value)}
                                    placeholder="Reason or notes for the project change..."
                                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0A4FD8]"
                                />
                            </div>
                        </div>

                        <div className="mt-6 flex justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={() => setReassignTarget(null)}
                                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={actionLoading || !selectedNewProjectId}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A4FD8] px-4 py-2 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50"
                            >
                                <ArrowLeftRight size={15} />
                                {actionLoading ? "Reassigning..." : "Confirm Reassignment"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}

export default FacultyConcerns;
