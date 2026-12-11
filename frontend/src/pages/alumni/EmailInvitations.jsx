import { useCallback, useEffect, useMemo, useState } from "react";
import {
    AlertTriangle,
    ChartNoAxesColumn,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Eye,
    FolderOpen,
    Mail,
    Plus,
    Search,
    Trash2,
    X,
} from "lucide-react";
import api from "../../services/authService";
import kietLogo from "../../assets/logo.png";

const PAGE_SIZE = 5;

const DURATION_OPTIONS = [
    { value: 24, label: "24 Hours" },
    { value: 48, label: "2 Days" },
    { value: 72, label: "3 Days" },
    { value: 120, label: "5 Days" },
    { value: 168, label: "7 Days" },
    { value: 360, label: "15 Days" },
];

const STATUS_BADGE_MAP = {
    NOT_INVITED: {
        label: "Not Invited",
        dot: "bg-slate-400",
        pill: "bg-slate-100 text-slate-600",
    },
    INVITATION_SENT: {
        label: "Invitation Sent",
        dot: "bg-amber-500",
        pill: "bg-amber-50 text-amber-700",
    },
    LINK_OPENED: {
        label: "Link Opened",
        dot: "bg-blue-600",
        pill: "bg-blue-50 text-blue-700",
    },
    IDEA_SUBMITTED: {
        label: "Project Idea Submitted",
        dot: "bg-emerald-600",
        pill: "bg-emerald-50 text-emerald-700",
    },
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const createEmptyRow = () => ({
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    email: "",
    graduationYear: "",
    company: "",
    designation: "",
});

const inferNameFromEmail = (email) => {
    const local = String(email || "").split("@")[0] || "";
    const words = local
        .replace(/[._-]+/g, " ")
        .replace(/\d+/g, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    if (words.length === 0) return "Alumni";
    return words
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ");
};

const formatLastContact = (value) => {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "—";
    return parsed.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

const formatDeadlinePreview = (durationHours) => {
    const deadline = new Date(Date.now() + Number(durationHours || 48) * 60 * 60 * 1000);
    return deadline.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
    });
};

function EmailInvitations() {
    const [alumni, setAlumni] = useState([]);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [page, setPage] = useState(1);
    const [durationHours, setDurationHours] = useState(48);

    const [loading, setLoading] = useState(true);
    const [sendingBulk, setSendingBulk] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [selectedIds, setSelectedIds] = useState([]);

    // Add Multiple Alumni modal
    const [showAddModal, setShowAddModal] = useState(false);
    const [bulkEmailInput, setBulkEmailInput] = useState("");
    const [addRows, setAddRows] = useState([createEmptyRow()]);
    const [addDurationHours, setAddDurationHours] = useState(48);
    const [modalError, setModalError] = useState("");

    // Preview Alumni Invitation modal
    const [previewData, setPreviewData] = useState(null);

    const fetchAlumni = useCallback(async (searchTerm = "") => {
        try {
            setLoading(true);
            setError("");
            const response = await api.get("/alumni", {
                params: searchTerm.trim() ? { search: searchTerm.trim() } : {},
            });
            setAlumni(response.data.alumni || []);
        } catch (err) {
            setError(
                err.response?.data?.message || "Unable to load alumni records."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const delayMs = search ? 250 : 0;
        const timer = setTimeout(() => {
            fetchAlumni(search);
        }, delayMs);

        return () => clearTimeout(timer);
    }, [search, fetchAlumni]);

    const kpis = useMemo(() => {
        let invitationsSent = 0;
        let linksOpened = 0;
        let ideasSubmitted = 0;

        for (const item of alumni) {
            const status = item.invitation_status || "NOT_INVITED";
            if (status !== "NOT_INVITED") {
                invitationsSent += 1;
            }
            if (status === "LINK_OPENED" || status === "IDEA_SUBMITTED") {
                linksOpened += 1;
            }
            if (status === "IDEA_SUBMITTED") {
                ideasSubmitted += 1;
            }
        }

        const conversionRate =
            invitationsSent > 0
                ? ((ideasSubmitted / invitationsSent) * 100).toFixed(1)
                : "0.0";

        return {
            invitationsSent,
            linksOpened,
            ideasSubmitted,
            conversionRate,
        };
    }, [alumni]);

    const filteredAlumni = useMemo(() => {
        if (!statusFilter) return alumni;
        return alumni.filter(
            (item) => (item.invitation_status || "NOT_INVITED") === statusFilter
        );
    }, [alumni, statusFilter]);

    const totalPages = Math.max(1, Math.ceil(filteredAlumni.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);

    const paginatedAlumni = useMemo(() => {
        const start = (safePage - 1) * PAGE_SIZE;
        return filteredAlumni.slice(start, start + PAGE_SIZE);
    }, [filteredAlumni, safePage]);

    const selectedAlumniList = useMemo(
        () => alumni.filter((item) => selectedIds.includes(item.id)),
        [alumni, selectedIds]
    );

    const allPageSelected =
        paginatedAlumni.length > 0 &&
        paginatedAlumni.every((item) => selectedIds.includes(item.id));

    const toggleSelectAllPage = () => {
        if (allPageSelected) {
            const pageSet = new Set(paginatedAlumni.map((item) => item.id));
            setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
        } else {
            const merged = new Set([
                ...selectedIds,
                ...paginatedAlumni.map((item) => item.id),
            ]);
            setSelectedIds([...merged]);
        }
    };

    const toggleSelectOne = (id) => {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    };

    const handleOpenPreviewEmail = () => {
        setError("");
        if (selectedAlumniList.length === 0) {
            setError("Please select one or more alumni recipients first.");
            return;
        }
        setPreviewData({
            source: "table",
            durationHours,
            recipients: selectedAlumniList.map((item) => ({
                id: item.id,
                name: item.name,
                email: item.email,
            })),
        });
    };

    const openAddModal = () => {
        setBulkEmailInput("");
        setAddRows([createEmptyRow()]);
        setAddDurationHours(durationHours);
        setModalError("");
        setShowAddModal(true);
    };

    const handleAddBulkEmailsToRows = () => {
        setModalError("");
        const rawTokens = bulkEmailInput
            .split(/[\s,;]+/)
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean);

        if (rawTokens.length === 0) {
            setModalError("Enter one or more email addresses separated by commas or new lines.");
            return;
        }

        const invalid = rawTokens.filter((email) => !EMAIL_REGEX.test(email));
        if (invalid.length > 0) {
            setModalError(`Invalid email format: ${invalid.join(", ")}`);
            return;
        }

        setAddRows((prev) => {
            const existingEmails = new Set(
                prev.map((r) => r.email.trim().toLowerCase()).filter(Boolean)
            );
            const cleanedPrev = prev.filter(
                (r) => r.name.trim() || r.email.trim() || r.company.trim()
            );

            const appended = [];
            for (const email of rawTokens) {
                if (existingEmails.has(email)) continue;
                existingEmails.add(email);
                appended.push({
                    ...createEmptyRow(),
                    name: inferNameFromEmail(email),
                    email,
                });
            }

            const combined = [...cleanedPrev, ...appended];
            return combined.length > 0 ? combined : [createEmptyRow()];
        });
        setBulkEmailInput("");
    };

    const updateAddRow = (key, field, value) => {
        setModalError("");
        setAddRows((prev) =>
            prev.map((row) => (row.key === key ? { ...row, [field]: value } : row))
        );
    };

    const removeAddRow = (key) => {
        setAddRows((prev) => {
            const next = prev.filter((row) => row.key !== key);
            return next.length > 0 ? next : [createEmptyRow()];
        });
    };

    const handlePreviewFromAddModal = (e) => {
        e.preventDefault();
        setModalError("");

        let workingRows = [...addRows];
        if (bulkEmailInput.trim()) {
            const rawTokens = bulkEmailInput
                .split(/[\s,;]+/)
                .map((t) => t.trim().toLowerCase())
                .filter(Boolean);
            const invalid = rawTokens.filter((email) => !EMAIL_REGEX.test(email));
            if (invalid.length > 0) {
                setModalError(`Invalid email format: ${invalid.join(", ")}`);
                return;
            }
            const existingEmails = new Set(
                workingRows.map((r) => r.email.trim().toLowerCase()).filter(Boolean)
            );
            workingRows = workingRows.filter(
                (r) => r.name.trim() || r.email.trim() || r.company.trim()
            );
            for (const email of rawTokens) {
                if (!existingEmails.has(email)) {
                    existingEmails.add(email);
                    workingRows.push({
                        ...createEmptyRow(),
                        name: inferNameFromEmail(email),
                        email,
                    });
                }
            }
            setAddRows(workingRows.length > 0 ? workingRows : [createEmptyRow()]);
            setBulkEmailInput("");
        }

        const nonEmpty = workingRows.filter(
            (r) => r.name.trim() || r.email.trim() || r.company.trim() || r.designation.trim()
        );
        if (nonEmpty.length === 0) {
            setModalError("Please add at least one alumni with a valid email address.");
            return;
        }

        const seenEmails = new Set();
        const normalized = [];
        for (const r of nonEmpty) {
            const email = r.email.trim().toLowerCase();
            if (!EMAIL_REGEX.test(email)) {
                setModalError(`Please enter a valid email address${r.email ? ` (${r.email})` : ""}.`);
                return;
            }
            if (seenEmails.has(email)) {
                setModalError(`Duplicate email in list: ${email}`);
                return;
            }
            seenEmails.add(email);
            normalized.push({
                name: r.name.trim() || inferNameFromEmail(email),
                email,
                graduationYear: r.graduationYear ? Number(r.graduationYear) : null,
                company: r.company.trim() || null,
                designation: r.designation.trim() || null,
            });
        }

        setShowAddModal(false);
        setPreviewData({
            source: "addModal",
            durationHours: addDurationHours,
            recipients: normalized,
        });
    };

    const handleSendFromPreview = async () => {
        if (!previewData || previewData.recipients.length === 0) return;

        try {
            setSendingBulk(true);
            setError("");
            setSuccess("");

            const payload =
                previewData.source === "table"
                    ? {
                          alumniIds: previewData.recipients.map((r) => r.id),
                          durationHours: previewData.durationHours,
                      }
                    : {
                          alumniList: previewData.recipients,
                          durationHours: previewData.durationHours,
                      };

            const res = await api.post("/alumni/bulk-invite", payload);
            setSuccess(
                res.data?.message ||
                    `Invitation sent to ${previewData.recipients.length} alumni.`
            );
            setPreviewData(null);
            setSelectedIds([]);
            await fetchAlumni(search);
        } catch (err) {
            setError(
                err.response?.data?.message || "Unable to send invitation emails."
            );
        } finally {
            setSendingBulk(false);
        }
    };

    const previewFirstName = useMemo(() => {
        const first = previewData?.recipients?.[0]?.name || "Alumni";
        return String(first).trim().split(/\s+/)[0] || "Alumni";
    }, [previewData]);

    const startIndex = filteredAlumni.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
    const endIndex = Math.min(safePage * PAGE_SIZE, filteredAlumni.length);

    return (
        <div className="space-y-5">
            {/* Feedback Alerts */}
            {error && (
                <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <div className="flex items-start gap-2.5">
                        <AlertTriangle size={17} className="mt-0.5 shrink-0" />
                        <span>{error}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setError("")}
                        className="rounded p-0.5 text-red-500 hover:bg-red-100"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}

            {success && (
                <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                    <div className="flex items-start gap-2.5">
                        <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                        <span>{success}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setSuccess("")}
                        className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}

            {/* Top 4-Stat Funnel Strip (matches reference layout) */}
            <div className="grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
                <div className="flex items-center gap-4 px-6 py-5">
                    <div className="text-[#1E3A8A]">
                        <Mail size={20} strokeWidth={1.8} />
                    </div>
                    <div>
                        <p className="text-xl font-bold leading-tight text-slate-900">
                            {kpis.invitationsSent}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">Invitations sent</p>
                    </div>
                </div>

                <div className="flex items-center gap-4 px-6 py-5">
                    <div className="text-[#1E3A8A]">
                        <Eye size={20} strokeWidth={1.8} />
                    </div>
                    <div>
                        <p className="text-xl font-bold leading-tight text-slate-900">
                            {kpis.linksOpened}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">Links opened</p>
                    </div>
                </div>

                <div className="flex items-center gap-4 px-6 py-5">
                    <div className="text-[#1E3A8A]">
                        <FolderOpen size={20} strokeWidth={1.8} />
                    </div>
                    <div>
                        <p className="text-xl font-bold leading-tight text-slate-900">
                            {kpis.ideasSubmitted}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">Ideas submitted</p>
                    </div>
                </div>

                <div className="flex items-center gap-4 px-6 py-5">
                    <div className="text-[#1E3A8A]">
                        <ChartNoAxesColumn size={20} strokeWidth={1.8} />
                    </div>
                    <div>
                        <p className="text-xl font-bold leading-tight text-slate-900">
                            {kpis.conversionRate}%
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">Conversion rate</p>
                    </div>
                </div>
            </div>

            {/* Main Recipients Card */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                {/* Card Header */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900">
                            Select alumni recipients
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                            Choose one or more alumni to receive a personalized invitation.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            type="button"
                            onClick={openAddModal}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                            <Plus size={14} />
                            Add Alumni
                        </button>

                        <button
                            type="button"
                            onClick={handleOpenPreviewEmail}
                            className={`rounded-lg border px-4 py-2 text-xs font-semibold transition ${
                                selectedAlumniList.length > 0
                                    ? "border-[#1E3A8A] bg-[#1E3A8A] text-white hover:bg-[#172f73]"
                                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                        >
                            Preview Email
                            {selectedAlumniList.length > 0
                                ? ` (${selectedAlumniList.length})`
                                : ""}
                        </button>
                    </div>
                </div>

                {/* Search & Filter Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="relative w-72 sm:w-80">
                            <Search
                                size={15}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                                placeholder="Search alumni name, company or email..."
                                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-[#1E3A8A]"
                            />
                        </div>

                        <select
                            value={statusFilter}
                            onChange={(e) => {
                                setStatusFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Filter by invitation status"
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#1E3A8A]"
                        >
                            <option value="">Status: All alumni</option>
                            <option value="NOT_INVITED">Status: Not Invited</option>
                            <option value="INVITATION_SENT">Status: Invitation Sent</option>
                            <option value="LINK_OPENED">Status: Link Opened</option>
                            <option value="IDEA_SUBMITTED">Status: Project Idea Submitted</option>
                        </select>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span>Link validity:</span>
                        <select
                            value={durationHours}
                            onChange={(e) => setDurationHours(Number(e.target.value))}
                            aria-label="Invitation validity duration"
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-[#1E3A8A]"
                        >
                            {DURATION_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Table */}
                {loading ? (
                    <div className="p-12 text-center text-xs text-slate-500">
                        Loading alumni recipients...
                    </div>
                ) : paginatedAlumni.length === 0 ? (
                    <div className="p-12 text-center text-xs text-slate-500">
                        {alumni.length === 0
                            ? 'No alumni records found. Click "Add Alumni" to add recipients.'
                            : "No alumni match your search or status filter."}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] text-left text-xs">
                            <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                <tr>
                                    <th className="w-12 px-6 py-3">
                                        <input
                                            type="checkbox"
                                            checked={allPageSelected}
                                            onChange={toggleSelectAllPage}
                                            aria-label="Select all on this page"
                                            className="h-4 w-4 cursor-pointer rounded accent-[#2563EB]"
                                        />
                                    </th>
                                    <th className="px-4 py-3">Alumni</th>
                                    <th className="px-4 py-3">Email</th>
                                    <th className="px-4 py-3">Company</th>
                                    <th className="px-4 py-3">Graduation</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-6 py-3">Last Contact</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {paginatedAlumni.map((item) => {
                                    const statusKey = item.invitation_status || "NOT_INVITED";
                                    const badge =
                                        STATUS_BADGE_MAP[statusKey] || STATUS_BADGE_MAP.NOT_INVITED;
                                    const isChecked = selectedIds.includes(item.id);

                                    return (
                                        <tr
                                            key={item.id}
                                            onClick={() => toggleSelectOne(item.id)}
                                            className={`cursor-pointer transition hover:bg-slate-50/70 ${
                                                isChecked ? "bg-blue-50/30" : ""
                                            }`}
                                        >
                                            <td
                                                className="px-6 py-3.5"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => toggleSelectOne(item.id)}
                                                    aria-label={`Select ${item.name}`}
                                                    className="h-4 w-4 cursor-pointer rounded accent-[#2563EB]"
                                                />
                                            </td>
                                            <td className="px-4 py-3.5 font-semibold text-slate-800">
                                                {item.name}
                                            </td>
                                            <td className="px-4 py-3.5 text-slate-600">
                                                {item.email}
                                            </td>
                                            <td className="px-4 py-3.5 text-slate-600">
                                                {item.company || "—"}
                                            </td>
                                            <td className="px-4 py-3.5 text-slate-600">
                                                {item.graduation_year || "—"}
                                            </td>
                                            <td className="px-4 py-3.5">
                                                <span
                                                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.pill}`}
                                                >
                                                    <span
                                                        className={`h-1.5 w-1.5 rounded-full ${badge.dot}`}
                                                    />
                                                    {badge.label}
                                                </span>
                                            </td>
                                            <td className="px-6 py-3.5 text-slate-500">
                                                {formatLastContact(item.last_contact_at)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Pagination Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500">
                    <span>
                        Showing {startIndex}-{endIndex} of {filteredAlumni.length} records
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

                        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((num) => (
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
                        ))}

                        <button
                            type="button"
                            disabled={safePage >= totalPages}
                            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                            aria-label="Next page"
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                        >
                            <ChevronRight size={14} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Step 1 Modal: Add Multiple Alumni & Configure Invitation */}
            {showAddModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <form
                        onSubmit={handlePreviewFromAddModal}
                        className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl"
                    >
                        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                            <div>
                                <h2 className="text-lg font-bold text-slate-900">
                                    Add Alumni Recipients
                                </h2>
                                <p className="text-xs text-slate-500">
                                    Add multiple alumni emails at once, then preview & send invitations together.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowAddModal(false)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                            {modalError && (
                                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                                    <span>{modalError}</span>
                                </div>
                            )}

                            {/* Quick Paste Multiple Emails */}
                            <div className="rounded-xl border border-blue-100 bg-[#F7F9FE] p-4">
                                <label
                                    htmlFor="invite-bulk-emails"
                                    className="block text-xs font-semibold text-[#1E3A8A]"
                                >
                                    Add Multiple Emails at Once
                                </label>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                    Paste comma- or newline-separated emails (e.g. ananya.mehta@accenture.com, rohan.kapoor@siemens.com).
                                </p>
                                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                                    <textarea
                                        id="invite-bulk-emails"
                                        rows={2}
                                        value={bulkEmailInput}
                                        onChange={(e) => setBulkEmailInput(e.target.value)}
                                        placeholder="ananya.mehta@accenture.com, rohan.kapoor@siemens.com"
                                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#1E3A8A]"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleAddBulkEmailsToRows}
                                        className="shrink-0 rounded-xl border border-[#1E3A8A] bg-white px-4 py-2 text-xs font-semibold text-[#1E3A8A] transition hover:bg-[#EDF3FF]"
                                    >
                                        + Add Emails
                                    </button>
                                </div>
                            </div>

                            {/* Editable Alumni Rows */}
                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                                        Alumni Recipients ({addRows.length})
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setAddRows((prev) => [...prev, createEmptyRow()])
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-slate-50"
                                    >
                                        <Plus size={13} />
                                        Add Row
                                    </button>
                                </div>

                                <div className="space-y-3">
                                    {addRows.map((row, idx) => (
                                        <div
                                            key={row.key}
                                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
                                        >
                                            <div className="mb-2 flex items-center justify-between">
                                                <span className="text-[11px] font-bold uppercase text-slate-400">
                                                    Alumni #{idx + 1}
                                                </span>
                                                {addRows.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => removeAddRow(row.key)}
                                                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                                                    >
                                                        <Trash2 size={12} />
                                                        Remove
                                                    </button>
                                                )}
                                            </div>

                                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                                                <input
                                                    type="text"
                                                    value={row.name}
                                                    onChange={(e) =>
                                                        updateAddRow(row.key, "name", e.target.value)
                                                    }
                                                    placeholder="Full Name *"
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#1E3A8A]"
                                                />
                                                <input
                                                    type="email"
                                                    value={row.email}
                                                    onChange={(e) =>
                                                        updateAddRow(row.key, "email", e.target.value)
                                                    }
                                                    placeholder="Email Address *"
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#1E3A8A]"
                                                />
                                                <input
                                                    type="number"
                                                    min="1950"
                                                    max="2100"
                                                    value={row.graduationYear}
                                                    onChange={(e) =>
                                                        updateAddRow(
                                                            row.key,
                                                            "graduationYear",
                                                            e.target.value
                                                        )
                                                    }
                                                    placeholder="Grad Year"
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#1E3A8A]"
                                                />
                                                <input
                                                    type="text"
                                                    value={row.company}
                                                    onChange={(e) =>
                                                        updateAddRow(row.key, "company", e.target.value)
                                                    }
                                                    placeholder="Company"
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#1E3A8A]"
                                                />
                                                <input
                                                    type="text"
                                                    value={row.designation}
                                                    onChange={(e) =>
                                                        updateAddRow(
                                                            row.key,
                                                            "designation",
                                                            e.target.value
                                                        )
                                                    }
                                                    placeholder="Designation"
                                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#1E3A8A]"
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Invitation Validity */}
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                                <div>
                                    <p className="text-xs font-semibold text-slate-800">
                                        Invitation Link Validity
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                        Submission deadline: {formatDeadlinePreview(addDurationHours)}
                                    </p>
                                </div>
                                <select
                                    value={addDurationHours}
                                    onChange={(e) => setAddDurationHours(Number(e.target.value))}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-[#1E3A8A]"
                                >
                                    {DURATION_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
                            <button
                                type="button"
                                onClick={() => setShowAddModal(false)}
                                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="inline-flex items-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#172f73]"
                            >
                                <Mail size={15} />
                                Preview Email
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Step 2 Modal: Preview Alumni Invitation (exact KIET email format) */}
            {previewData && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl">
                        {/* Modal Header */}
                        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
                            <div>
                                <h2 className="text-lg font-bold text-slate-900">
                                    Preview Alumni Invitation
                                </h2>
                                <p className="text-xs text-slate-500">
                                    ProjectHub · KIET Department Portal
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setPreviewData(null)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                aria-label="Close preview"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Preview Content */}
                        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
                            {/* Recipients & Subject Summary */}
                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-5 py-3.5 text-xs">
                                <div className="flex flex-wrap gap-3 py-1">
                                    <span className="w-16 shrink-0 font-medium text-slate-400">
                                        To
                                    </span>
                                    <span className="min-w-0 flex-1 font-semibold text-slate-800 break-words">
                                        {previewData.recipients.map((r) => r.email).join(", ")}
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-3 py-1">
                                    <span className="w-16 shrink-0 font-medium text-slate-400">
                                        Subject
                                    </span>
                                    <span className="min-w-0 flex-1 font-semibold text-slate-800">
                                        Invitation to contribute a project idea · KIET MCA
                                    </span>
                                </div>
                            </div>

                            {/* Email Body Card */}
                            <div className="mx-auto max-w-[580px] rounded-lg border border-slate-200 bg-white p-9 sm:p-10">
                                <img
                                    src={kietLogo}
                                    alt="KIET University"
                                    className="mb-6 h-16 w-auto object-contain"
                                />

                                <h3 className="text-[22px] font-medium leading-snug tracking-tight text-[#1E3A8A]">
                                    Help shape the next generation of engineers
                                </h3>

                                <div className="mt-5 space-y-3.5 text-[13.5px] leading-[1.6] text-slate-600">
                                    <p>Dear {previewFirstName},</p>
                                    <p>
                                        The MCA Department at KIET Group of Institutions invites you
                                        to share an industry-oriented project idea with our students.
                                    </p>
                                    <p>
                                        Your experience can help students work on relevant
                                        challenges, develop practical skills and create solutions
                                        with measurable impact.
                                    </p>
                                </div>

                                <div className="mt-7 text-center">
                                    <span className="inline-block rounded-lg bg-[#1E3A8A] px-7 py-3 text-[13.5px] font-semibold text-white">
                                        Submit Project Idea
                                    </span>
                                    <p className="mt-3 text-[11px] text-slate-400">
                                        Unique invitation link · Submission deadline:{" "}
                                        {formatDeadlinePreview(previewData.durationHours)}
                                    </p>
                                </div>

                                <div className="mt-7 text-[13px] leading-[1.6] text-slate-600">
                                    <p>Warm regards,</p>
                                    <p className="font-semibold text-slate-800">
                                        Department Project Coordinator
                                    </p>
                                    <p>KIET Group of Institutions</p>
                                </div>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
                            <button
                                type="button"
                                onClick={() => {
                                    if (previewData.source === "addModal") {
                                        setShowAddModal(true);
                                    }
                                    setPreviewData(null);
                                }}
                                disabled={sendingBulk}
                                className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Back
                            </button>

                            <button
                                type="button"
                                onClick={handleSendFromPreview}
                                disabled={sendingBulk}
                                className="inline-flex items-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#172f73] disabled:opacity-60"
                            >
                                <Mail size={16} />
                                {sendingBulk
                                    ? "Sending..."
                                    : `Send Email to ${previewData.recipients.length} Alumni`}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default EmailInvitations;
