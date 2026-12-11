import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    Eye,
    FileText,
    Info,
    MessageSquare,
    Paperclip,
    Plus,
    RotateCcw,
    Search,
    Send,
    ShieldCheck,
    Upload,
    UserRound,
    X,
} from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { getMyProject } from "../../../services/allocationService";
import {
    downloadConcernAttachment,
    getConcerns,
    getConcernStats,
    submitConcern,
} from "../../../services/concernService";
import formatStatusLabel from "../../../utils/formatLabel";

const USE_MOCK = import.meta.env.VITE_USE_MOCK !== "false";

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/png",
    "image/jpeg",
    "image/webp",
]);
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".png", ".jpg", ".jpeg", ".webp"];

const CATEGORY_OPTIONS = [
    {
        value: "INTEREST_MISMATCH",
        label: "Interest Mismatch",
        description: "Assigned topic does not align with your academic interests.",
    },
    {
        value: "TECHNOLOGY_ISSUE",
        label: "Technology Issue",
        description: "Required hardware, tools, or software stack is unavailable.",
    },
    {
        value: "TEAM_ISSUE",
        label: "Team Issue",
        description: "Collaboration or workload imbalance within the project team.",
    },
    {
        value: "PROJECT_DIFFICULTY",
        label: "Project Difficulty",
        description: "Scope or technical complexity exceeds current prerequisites.",
    },
];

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

const HOW_IT_WORKS_STEPS = [
    {
        step: "01",
        title: "Submit Concern",
        detail: "Select a concern category, explain your situation, and attach supporting proof if needed.",
    },
    {
        step: "02",
        title: "Faculty Review",
        detail: "Your assigned faculty mentor reviews the request against project progress and guidelines.",
    },
    {
        step: "03",
        title: "Discussion & Decision",
        detail: "The mentor may mark it Under Discussion or issue an Approved / Rejected decision.",
    },
    {
        step: "04",
        title: "Project Reassignment",
        detail: "If approved, your mentor reassigns you to an eligible available project with fresh milestones.",
    },
];

const MOCK_FALLBACK_ALLOCATION = {
    id: 101,
    allocationCode: "AL-250101",
    projectCode: "PRJ-2026-0001",
    projectTitle: "AI-Powered Student Attendance Tracker",
    facultyName: "Dr. Rajesh Kumar",
    status: "IN_PROGRESS",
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

function StudentConcerns() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [allocation, setAllocation] = useState(null);
    const [stats, setStats] = useState({
        total: 0,
        pendingReview: 0,
        underDiscussion: 0,
        approved: 0,
        rejected: 0,
    });
    const [concerns, setConcerns] = useState([]);
    const [selectedConcern, setSelectedConcern] = useState(null);

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    const [category, setCategory] = useState("INTEREST_MISMATCH");
    const [reasonSummary, setReasonSummary] = useState("");
    const [detailedExplanation, setDetailedExplanation] = useState("");
    const [attachmentFile, setAttachmentFile] = useState(null);
    const [attachmentError, setAttachmentError] = useState("");
    const fileInputRef = useRef(null);

    const isNonLeaderTeamMember =
        allocation?.targetType === "TEAM" &&
        Array.isArray(allocation?.members) &&
        allocation.members.length > 0 &&
        Boolean(user?.id) &&
        !allocation.members.some(
            (m) => Number(m.id) === Number(user.id) && m.isLeader
        );

    const loadContextAndStats = useCallback(async () => {
        try {
            const [allocResult, statsResult] = await Promise.allSettled([
                getMyProject(),
                getConcernStats(),
            ]);

            if (allocResult.status === "fulfilled" && allocResult.value?.allocation) {
                setAllocation(allocResult.value.allocation);
            } else if (USE_MOCK) {
                setAllocation(MOCK_FALLBACK_ALLOCATION);
            } else {
                setAllocation(null);
            }

            if (statsResult.status === "fulfilled" && statsResult.value?.stats) {
                setStats(statsResult.value.stats);
            }
        } catch {
            if (USE_MOCK) setAllocation(MOCK_FALLBACK_ALLOCATION);
        }
    }, []);

    const fetchConcerns = useCallback(async () => {
        try {
            setLoading(true);
            setError("");
            const res = await getConcerns({
                page: 1,
                limit: 20,
                search: search || undefined,
                status: statusFilter || undefined,
            });
            setConcerns(res.concerns || []);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    err.message ||
                    "Failed to load your concerns."
            );
        } finally {
            setLoading(false);
        }
    }, [search, statusFilter]);

    useEffect(() => {
        let cancelled = false;
        const init = async () => {
            try {
                const [allocResult, statsResult] = await Promise.allSettled([
                    getMyProject(),
                    getConcernStats(),
                ]);
                if (cancelled) return;

                if (allocResult.status === "fulfilled" && allocResult.value?.allocation) {
                    setAllocation(allocResult.value.allocation);
                } else if (USE_MOCK) {
                    setAllocation(MOCK_FALLBACK_ALLOCATION);
                } else {
                    setAllocation(null);
                }

                if (statsResult.status === "fulfilled" && statsResult.value?.stats) {
                    setStats(statsResult.value.stats);
                }
            } catch {
                if (!cancelled && USE_MOCK) setAllocation(MOCK_FALLBACK_ALLOCATION);
            }
        };
        init();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const delayMs = search ? 200 : 0;
        const timer = setTimeout(fetchConcerns, delayMs);
        return () => clearTimeout(timer);
    }, [fetchConcerns, search]);

    const handleFileSelect = (file) => {
        setAttachmentError("");
        if (!file) {
            setAttachmentFile(null);
            if (fileInputRef.current) fileInputRef.current.value = "";
            return;
        }

        const lowerName = file.name.toLowerCase();
        const hasValidExt = ALLOWED_EXTENSIONS.some((ext) =>
            lowerName.endsWith(ext)
        );
        const hasValidMime = !file.type || ALLOWED_MIME_TYPES.has(file.type);

        if (!hasValidExt || !hasValidMime) {
            setAttachmentFile(null);
            setAttachmentError(
                "Invalid file type. Only PDF, DOCX, PNG, JPG, JPEG, or WEBP files are allowed."
            );
            return;
        }

        if (file.size > MAX_ATTACHMENT_BYTES) {
            setAttachmentFile(null);
            setAttachmentError("File exceeds the maximum allowed size of 5 MB.");
            return;
        }

        setAttachmentFile(file);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSuccess("");

        if (!allocation?.id) {
            setError("An active project allocation is required before raising a concern.");
            return;
        }

        if (!reasonSummary.trim() || !detailedExplanation.trim()) {
            setError("Please provide both a reason summary and a detailed explanation.");
            return;
        }

        if (attachmentError) {
            setError(attachmentError);
            return;
        }

        try {
            setSubmitting(true);
            const res = await submitConcern({
                allocationId: Number(allocation.id),
                category,
                reasonSummary: reasonSummary.trim(),
                detailedExplanation: detailedExplanation.trim(),
                attachmentFile: attachmentFile || null,
            });

            setSuccess(res.message || "Concern submitted successfully.");
            setCategory("INTEREST_MISMATCH");
            setReasonSummary("");
            setDetailedExplanation("");
            setAttachmentFile(null);
            setAttachmentError("");
            if (fileInputRef.current) fileInputRef.current.value = "";

            await Promise.all([loadContextAndStats(), fetchConcerns()]);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                    err.message ||
                    "Unable to submit concern."
            );
        } finally {
            setSubmitting(false);
        }
    };

    const kpiCards = [
        {
            label: "Total Submitted",
            value: stats.total || 0,
            icon: FileText,
            accent: "bg-blue-50 text-[#23418F]",
        },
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
            accent: "bg-sky-50 text-sky-700",
        },
        {
            label: "Approved",
            value: stats.approved || 0,
            icon: CheckCircle2,
            accent: "bg-emerald-50 text-emerald-700",
        },
    ];

    return (
        <div className="space-y-6">
            {/* Page Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-[#0B1B5A]">
                        Raise a Concern
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Submit a formal concern about your current project allocation and track faculty review decisions.
                    </p>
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

            {/* Current Project Context Banner (Read-Only) */}
            {allocation ? (
                <div className="rounded-2xl border border-blue-100 bg-gradient-to-r from-[#0B1B5A] via-[#1C3C94] to-[#0A4FD8] p-5 text-white shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                                <span className="rounded-md bg-white/15 px-2.5 py-1">
                                    {allocation.projectCode}
                                </span>
                                <span className="rounded-md bg-white/15 px-2.5 py-1">
                                    Allocation: {allocation.allocationCode}
                                </span>
                                {allocation.status && (
                                    <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5">
                                        {formatStatusLabel(allocation.status)}
                                    </span>
                                )}
                            </div>
                            <h2 className="mt-2.5 text-lg font-bold">
                                {allocation.projectTitle}
                            </h2>
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-blue-100">
                                <UserRound size={14} />
                                Assigned Mentor: {allocation.facultyName || "No faculty assigned"}
                            </p>
                        </div>
                        <Link
                            to="/student/dashboard"
                            className="rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                        >
                            View Project Dashboard
                        </Link>
                    </div>
                </div>
            ) : (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
                    <div className="flex items-start gap-3">
                        <Info size={20} className="mt-0.5 shrink-0 text-amber-700" />
                        <div>
                            <h2 className="text-sm font-bold">
                                No Active Project Allocation Found
                            </h2>
                            <p className="mt-0.5 text-xs text-amber-800">
                                Concerns can only be raised for an active project allocation. Browse approved projects or contact your faculty coordinator first.
                            </p>
                        </div>
                    </div>
                    <Link
                        to="/student/projects"
                        className="rounded-xl bg-[#0A4FD8] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
                    >
                        Browse Projects
                    </Link>
                </div>
            )}

            {/* KPI Summary Row */}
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

            {/* Form + How It Works Grid */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* Concern Submission Form */}
                <form
                    onSubmit={handleSubmit}
                    className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2"
                >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EDF3FF] text-[#23418F]">
                                <Plus size={18} />
                            </div>
                            <div>
                                <h2 className="text-base font-bold text-slate-900">
                                    Submit New Concern
                                </h2>
                                <p className="text-xs text-slate-500">
                                    Provide clear context so your mentor can review your request quickly.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Category */}
                    <div>
                        <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                            Concern Category *
                        </label>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {CATEGORY_OPTIONS.map((opt) => {
                                const selected = category === opt.value;
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => setCategory(opt.value)}
                                        className={`rounded-xl border p-3.5 text-left transition ${
                                            selected
                                                ? "border-[#0A4FD8] bg-[#EDF3FF]/70 ring-1 ring-[#0A4FD8]"
                                                : "border-slate-200 bg-white hover:border-slate-300"
                                        }`}
                                    >
                                        <p className="text-sm font-semibold text-slate-900">
                                            {opt.label}
                                        </p>
                                        <p className="mt-0.5 text-xs text-slate-500">
                                            {opt.description}
                                        </p>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Reason for Change */}
                    <div>
                        <label
                            htmlFor="concern-reason-summary"
                            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                        >
                            Reason for Change *
                        </label>
                        <input
                            id="concern-reason-summary"
                            type="text"
                            maxLength={255}
                            required
                            value={reasonSummary}
                            onChange={(e) => setReasonSummary(e.target.value)}
                            placeholder="Brief summary (e.g. Required GPU hardware unavailable for team)"
                            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0A4FD8]"
                        />
                    </div>

                    {/* Detailed Explanation */}
                    <div>
                        <label
                            htmlFor="concern-detailed-explanation"
                            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                        >
                            Detailed Explanation *
                        </label>
                        <textarea
                            id="concern-detailed-explanation"
                            rows={4}
                            required
                            value={detailedExplanation}
                            onChange={(e) => setDetailedExplanation(e.target.value)}
                            placeholder="Describe the issue in detail, steps already taken with your team/mentor, and what outcome you are requesting..."
                            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0A4FD8]"
                        />
                    </div>

                    {/* Optional Attachment Dropzone */}
                    <div>
                        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                            Supporting Document (Optional)
                        </label>
                        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center transition hover:border-[#0A4FD8] hover:bg-[#EDF3FF]/40">
                            <Upload size={20} className="text-[#23418F]" />
                            <span className="mt-2 text-xs font-semibold text-slate-700">
                                {attachmentFile
                                    ? attachmentFile.name
                                    : "Click to attach PDF, DOCX, or Image (Max 5 MB)"}
                            </span>
                            <span className="mt-0.5 text-[11px] text-slate-400">
                                {attachmentFile
                                    ? `${(attachmentFile.size / 1024).toFixed(1)} KB selected`
                                    : "Accepted formats: .pdf, .docx, .png, .jpg, .jpeg, .webp"}
                            </span>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".pdf,.docx,.png,.jpg,.jpeg,.webp"
                                className="hidden"
                                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                            />
                        </label>

                        {attachmentFile && (
                            <div className="mt-2 flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                                <span className="flex items-center gap-1.5 truncate font-medium text-slate-700">
                                    <Paperclip size={13} />
                                    {attachmentFile.name}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => handleFileSelect(null)}
                                    className="font-semibold text-red-600 hover:underline"
                                >
                                    Remove
                                </button>
                            </div>
                        )}

                        {attachmentError && (
                            <p className="mt-1.5 text-xs font-medium text-red-600">
                                {attachmentError}
                            </p>
                        )}
                    </div>

                    {/* Policy Notice */}
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#23418F]" />
                        <p>
                            <span className="font-semibold text-slate-800">Policy Notice:</span>{" "}
                            Only one active concern (Pending Review or Under Discussion) can be open per allocation. For team allocations, concerns must be submitted by the designated team leader.
                        </p>
                    </div>

                    {isNonLeaderTeamMember && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                            <Info size={16} className="mt-0.5 shrink-0 text-amber-700" />
                            <p>
                                Only your designated team leader can raise a concern for this team allocation.
                            </p>
                        </div>
                    )}

                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={submitting || !allocation || isNonLeaderTeamMember}
                            className="inline-flex items-center gap-2 rounded-xl bg-[#0A4FD8] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Send size={15} />
                            {submitting ? "Submitting..." : "Submit Concern"}
                        </button>
                    </div>
                </form>

                {/* 4-Step How It Works Guide */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                    <h2 className="text-base font-bold text-slate-900">How It Works</h2>
                    <p className="mt-1 text-xs text-slate-500">
                        Follow the four-stage concern resolution workflow.
                    </p>

                    <div className="mt-5 space-y-4">
                        {HOW_IT_WORKS_STEPS.map((item) => (
                            <div
                                key={item.step}
                                className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                            >
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#23418F] text-xs font-bold text-white">
                                    {item.step}
                                </span>
                                <div>
                                    <p className="text-sm font-semibold text-slate-900">
                                        {item.title}
                                    </p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                                        {item.detail}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Submitted Concerns History */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
                    <h2 className="text-base font-bold text-slate-900">
                        My Submitted Concerns
                    </h2>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <div className="relative">
                            <Search
                                size={15}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search reason or project..."
                                className="rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-[#0A4FD8]"
                            />
                        </div>

                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none focus:border-[#0A4FD8]"
                        >
                            <option value="">All Statuses</option>
                            <option value="PENDING_REVIEW">Pending Review</option>
                            <option value="UNDER_DISCUSSION">Under Discussion</option>
                            <option value="APPROVED">Approved</option>
                            <option value="REJECTED">Rejected</option>
                        </select>

                        {(search || statusFilter) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch("");
                                    setStatusFilter("");
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                                <RotateCcw size={13} />
                                Reset
                            </button>
                        )}
                    </div>
                </div>

                {loading ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                        Loading submitted concerns...
                    </div>
                ) : concerns.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                        No concerns submitted yet.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                                <tr>
                                    <th className="px-4 py-3 font-semibold">Project</th>
                                    <th className="px-4 py-3 font-semibold">Category</th>
                                    <th className="px-4 py-3 font-semibold">Reason</th>
                                    <th className="px-4 py-3 font-semibold">Submitted</th>
                                    <th className="px-4 py-3 font-semibold">Status</th>
                                    <th className="px-4 py-3 text-right font-semibold">
                                        Action
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {concerns.map((concern) => (
                                    <tr key={concern.id} className="hover:bg-slate-50/60">
                                        <td className="px-4 py-3">
                                            <p className="font-semibold text-slate-900">
                                                {concern.projectTitle}
                                            </p>
                                            <p className="text-xs text-slate-500">
                                                {concern.projectCode} · {concern.allocationCode}
                                            </p>
                                        </td>
                                        <td className="px-4 py-3">
                                            <span
                                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                                    CATEGORY_COLORS[concern.category] ||
                                                    "border-slate-200 bg-slate-50 text-slate-700"
                                                }`}
                                            >
                                                {CATEGORY_LABELS[concern.category] ||
                                                    formatStatusLabel(concern.category)}
                                            </span>
                                        </td>
                                        <td className="max-w-xs truncate px-4 py-3 text-slate-700">
                                            {concern.reasonSummary}
                                        </td>
                                        <td className="px-4 py-3 text-xs text-slate-500">
                                            {formatDate(concern.submittedAt)}
                                        </td>
                                        <td className="px-4 py-3">
                                            <span
                                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                                    STATUS_COLORS[concern.status] ||
                                                    "border-slate-200 bg-slate-50 text-slate-700"
                                                }`}
                                            >
                                                {STATUS_LABELS[concern.status] ||
                                                    formatStatusLabel(concern.status)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => setSelectedConcern(concern)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                            >
                                                <Eye size={13} />
                                                Details
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Concern Detail Modal */}
            {selectedConcern && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
                        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                            <div>
                                <p className="text-xs font-semibold text-slate-400">
                                    Concern #{selectedConcern.id} · {selectedConcern.allocationCode}
                                </p>
                                <h3 className="mt-1 text-lg font-bold text-slate-900">
                                    {selectedConcern.reasonSummary}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedConcern(null)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="mt-4 space-y-3 text-sm">
                            <div className="flex flex-wrap gap-2">
                                <span
                                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                        CATEGORY_COLORS[selectedConcern.category] || ""
                                    }`}
                                >
                                    {CATEGORY_LABELS[selectedConcern.category] ||
                                        formatStatusLabel(selectedConcern.category)}
                                </span>
                                <span
                                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                        STATUS_COLORS[selectedConcern.status] || ""
                                    }`}
                                >
                                    {STATUS_LABELS[selectedConcern.status] ||
                                        formatStatusLabel(selectedConcern.status)}
                                </span>
                            </div>

                            <div>
                                <p className="text-xs font-semibold uppercase text-slate-400">
                                    Project & Mentor
                                </p>
                                <p className="mt-0.5 font-medium text-slate-800">
                                    {selectedConcern.projectTitle} ({selectedConcern.projectCode})
                                </p>
                                <p className="text-xs text-slate-500">
                                    Supervisor: {selectedConcern.facultyName}
                                </p>
                            </div>

                            <div>
                                <p className="text-xs font-semibold uppercase text-slate-400">
                                    Detailed Explanation
                                </p>
                                <p className="mt-1 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                                    {selectedConcern.detailedExplanation}
                                </p>
                            </div>

                            {selectedConcern.attachmentUrl && (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                                    <span className="flex items-center gap-2 truncate">
                                        <Paperclip size={13} className="shrink-0 text-[#23418F]" />
                                        <span className="truncate font-medium">
                                            {selectedConcern.attachmentUrl.split("/").pop()}
                                        </span>
                                    </span>
                                    {!selectedConcern.attachmentUrl.startsWith("attachment://") && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                downloadConcernAttachment(
                                                    selectedConcern.id,
                                                    selectedConcern.attachmentUrl.split("/").pop()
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
                                        {formatDate(selectedConcern.submittedAt)}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-slate-400">Resolved</p>
                                    <p className="font-semibold text-slate-800">
                                        {formatDate(selectedConcern.resolvedAt)}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default StudentConcerns;
