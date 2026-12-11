import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    AlertTriangle,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Eye,
    Mail,
    MoreHorizontal,
    Pencil,
    Plus,
    Search,
    Trash2,
    Upload,
    X,
} from "lucide-react";
import api from "../../services/authService";

const PAGE_SIZE = 5;

const GRADUATION_YEARS = Array.from({ length: 32 }, (_, idx) => 2026 - idx);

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

const INITIAL_FORM = {
    firstName: "",
    lastName: "",
    email: "",
    company: "",
    graduationYear: "2020",
    designation: "",
};

const splitName = (fullName = "") => {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return { firstName: "", lastName: "" };
    if (parts.length === 1) return { firstName: parts[0], lastName: "" };
    return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
};

const formatDate = (value) => {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "—";
    return parsed.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

function AlumniDirectory() {
    const [alumni, setAlumni] = useState([]);
    const [search, setSearch] = useState("");
    const [yearFilter, setYearFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [page, setPage] = useState(1);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [importing, setImporting] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    // Add / Edit Alumni Modal
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState(INITIAL_FORM);
    const [modalError, setModalError] = useState("");

    // Import Alumni Modal
    const [showImportModal, setShowImportModal] = useState(false);
    const [importFile, setImportFile] = useState(null);
    const [importError, setImportError] = useState("");
    const importInputRef = useRef(null);

    // View Details Modal & Actions Dropdown & Delete Confirm
    const [viewTarget, setViewTarget] = useState(null);
    const [openMenuId, setOpenMenuId] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);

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

    useEffect(() => {
        if (!openMenuId) return;
        const closeMenu = () => setOpenMenuId(null);
        document.addEventListener("click", closeMenu);
        return () => document.removeEventListener("click", closeMenu);
    }, [openMenuId]);

    const availableYears = useMemo(() => {
        const years = new Set();
        for (const item of alumni) {
            if (item.graduation_year) years.add(Number(item.graduation_year));
        }
        return [...years].sort((a, b) => b - a);
    }, [alumni]);

    const filteredAlumni = useMemo(() => {
        return alumni.filter((item) => {
            if (
                yearFilter &&
                Number(item.graduation_year) !== Number(yearFilter)
            ) {
                return false;
            }
            if (
                statusFilter &&
                (item.invitation_status || "NOT_INVITED") !== statusFilter
            ) {
                return false;
            }
            return true;
        });
    }, [alumni, yearFilter, statusFilter]);

    const totalPages = Math.max(1, Math.ceil(filteredAlumni.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);

    const paginatedAlumni = useMemo(() => {
        const start = (safePage - 1) * PAGE_SIZE;
        return filteredAlumni.slice(start, start + PAGE_SIZE);
    }, [filteredAlumni, safePage]);

    const startIndex =
        filteredAlumni.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
    const endIndex = Math.min(safePage * PAGE_SIZE, filteredAlumni.length);

    const openAddModal = () => {
        setEditingId(null);
        setForm(INITIAL_FORM);
        setModalError("");
        setShowFormModal(true);
    };

    const openEditModal = (item) => {
        const { firstName, lastName } = splitName(item.name);
        setEditingId(item.id);
        setForm({
            firstName,
            lastName,
            email: item.email || "",
            company: item.company || "",
            graduationYear: item.graduation_year ? String(item.graduation_year) : "2020",
            designation: item.designation || "",
        });
        setModalError("");
        setOpenMenuId(null);
        setShowFormModal(true);
    };

    const handleFormSubmit = async (e) => {
        e.preventDefault();
        setModalError("");
        setError("");
        setSuccess("");

        const fullName = `${form.firstName.trim()} ${form.lastName.trim()}`.trim();
        if (!fullName) {
            setModalError("First name is required.");
            return;
        }
        if (!form.email.trim()) {
            setModalError("Email address is required.");
            return;
        }

        const payload = {
            name: fullName,
            email: form.email.trim().toLowerCase(),
            company: form.company.trim() || null,
            graduationYear: form.graduationYear ? Number(form.graduationYear) : null,
            designation: form.designation.trim() || null,
        };

        try {
            setSaving(true);
            if (editingId) {
                const res = await api.put(`/alumni/${editingId}`, payload);
                setSuccess(res.data?.message || "Alumni record updated.");
            } else {
                const res = await api.post("/alumni", payload);
                setSuccess(res.data?.message || "Alumni record created.");
            }
            setShowFormModal(false);
            setEditingId(null);
            setForm(INITIAL_FORM);
            await fetchAlumni(search);
        } catch (err) {
            setModalError(
                err.response?.data?.message || "Unable to save alumni record."
            );
        } finally {
            setSaving(false);
        }
    };

    const handleSendSingleInvite = async (item) => {
        setOpenMenuId(null);
        setError("");
        setSuccess("");
        try {
            const res = await api.post(`/alumni/${item.id}/invite`, {
                durationHours: 48,
            });
            setSuccess(res.data?.message || `Invitation sent to ${item.email}.`);
            await fetchAlumni(search);
        } catch (err) {
            setError(
                err.response?.data?.message || "Unable to send invitation."
            );
        }
    };

    const handleDeleteConfirm = async () => {
        if (!deleteTarget) return;
        try {
            setSaving(true);
            setError("");
            setSuccess("");
            const res = await api.delete(`/alumni/${deleteTarget.id}`);
            setSuccess(res.data?.message || "Alumni record deleted.");
            setDeleteTarget(null);
            await fetchAlumni(search);
        } catch (err) {
            setError(
                err.response?.data?.message || "Unable to delete alumni record."
            );
        } finally {
            setSaving(false);
        }
    };

    const handleImportSubmit = async (e) => {
        e.preventDefault();
        setImportError("");
        if (!importFile) {
            setImportError("Please select an .xlsx or .csv file.");
            return;
        }

        const data = new FormData();
        data.append("file", importFile);

        try {
            setImporting(true);
            setError("");
            setSuccess("");
            const res = await api.post("/alumni/import", data, {
                headers: { "Content-Type": "multipart/form-data" },
            });
            setSuccess(res.data?.message || "Alumni imported successfully.");
            setShowImportModal(false);
            setImportFile(null);
            if (importInputRef.current) importInputRef.current.value = "";
            await fetchAlumni(search);
        } catch (err) {
            setImportError(
                err.response?.data?.message || "Unable to import alumni file."
            );
        } finally {
            setImporting(false);
        }
    };

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        Alumni Management
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                        Maintain alumni contributors and invitation status.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={() => {
                            setImportFile(null);
                            setImportError("");
                            setShowImportModal(true);
                        }}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
                    >
                        <Upload size={14} />
                        Import Alumni
                    </button>

                    <button
                        type="button"
                        onClick={openAddModal}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#172f73]"
                    >
                        <Plus size={14} />
                        Add Alumni
                    </button>
                </div>
            </div>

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

            {/* Main White Card */}
            <div className="overflow-visible rounded-xl border border-slate-200 bg-white shadow-xs">
                {/* Filter Bar */}
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
                    <div className="relative min-w-[240px] flex-1 max-w-md">
                        <Search
                            size={15}
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Search alumni, email, company..."
                            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-[#1E3A8A]"
                        />
                    </div>

                    <select
                        value={yearFilter}
                        onChange={(e) => {
                            setYearFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by graduation year"
                        className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-[#1E3A8A]"
                    >
                        <option value="">Graduation year: All</option>
                        {availableYears.map((yr) => (
                            <option key={yr} value={yr}>
                                Graduation year: {yr}
                            </option>
                        ))}
                    </select>

                    <select
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by invitation status"
                        className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-[#1E3A8A]"
                    >
                        <option value="">Invitation status: All</option>
                        <option value="NOT_INVITED">Invitation status: Not Invited</option>
                        <option value="INVITATION_SENT">Invitation status: Invitation Sent</option>
                        <option value="LINK_OPENED">Invitation status: Link Opened</option>
                        <option value="IDEA_SUBMITTED">Invitation status: Project Idea Submitted</option>
                    </select>
                </div>

                {/* Table */}
                {loading ? (
                    <div className="p-12 text-center text-xs text-slate-500">
                        Loading alumni records...
                    </div>
                ) : paginatedAlumni.length === 0 ? (
                    <div className="p-12 text-center text-xs text-slate-500">
                        {alumni.length === 0
                            ? 'No alumni registered yet. Click "Add Alumni" to create a record.'
                            : "No alumni match the selected filters."}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[920px] text-left text-xs">
                            <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                <tr>
                                    <th className="px-6 py-3">Alumni Name</th>
                                    <th className="px-4 py-3">Email</th>
                                    <th className="px-4 py-3">Graduation</th>
                                    <th className="px-4 py-3">Company</th>
                                    <th className="px-4 py-3">Designation</th>
                                    <th className="px-4 py-3">Ideas</th>
                                    <th className="px-4 py-3">Invitation Status</th>
                                    <th className="px-6 py-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {paginatedAlumni.map((item) => {
                                    const statusKey = item.invitation_status || "NOT_INVITED";
                                    const badge =
                                        STATUS_BADGE_MAP[statusKey] ||
                                        STATUS_BADGE_MAP.NOT_INVITED;

                                    return (
                                        <tr key={item.id} className="hover:bg-slate-50/70">
                                            <td className="px-6 py-3.5 font-semibold text-slate-900">
                                                {item.name}
                                            </td>
                                            <td className="px-4 py-3.5 text-slate-600">
                                                {item.email}
                                            </td>
                                            <td className="px-4 py-3.5 text-slate-600">
                                                {item.graduation_year || "—"}
                                            </td>
                                            <td className="px-4 py-3.5 text-slate-600">
                                                {item.company || "—"}
                                            </td>
                                            <td className="px-4 py-3.5 text-slate-600">
                                                {item.designation || "—"}
                                            </td>
                                            <td className="px-4 py-3.5 font-medium text-slate-700">
                                                {item.ideas_count ?? 0}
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
                                            <td className="relative px-6 py-3.5">
                                                <div className="flex items-center justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setViewTarget(item)}
                                                        aria-label={`View ${item.name}`}
                                                        className="rounded-md p-1.5 text-[#1E3A8A] transition hover:bg-blue-50"
                                                    >
                                                        <Eye size={16} />
                                                    </button>

                                                    <div
                                                        className="relative"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setOpenMenuId((prev) =>
                                                                    prev === item.id ? null : item.id
                                                                )
                                                            }
                                                            aria-label={`More actions for ${item.name}`}
                                                            className="rounded-md p-1.5 text-[#1E3A8A] transition hover:bg-blue-50"
                                                        >
                                                            <MoreHorizontal size={16} />
                                                        </button>

                                                        {openMenuId === item.id && (
                                                            <div className="absolute right-0 z-30 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        handleSendSingleInvite(item)
                                                                    }
                                                                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                                                                >
                                                                    <Mail size={13} className="text-[#1E3A8A]" />
                                                                    {statusKey === "NOT_INVITED"
                                                                        ? "Send Invitation"
                                                                        : "Resend Invitation"}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openEditModal(item)}
                                                                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                                                                >
                                                                    <Pencil size={13} className="text-slate-500" />
                                                                    Edit Record
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setOpenMenuId(null);
                                                                        setDeleteTarget(item);
                                                                    }}
                                                                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
                                                                >
                                                                    <Trash2 size={13} />
                                                                    Delete Record
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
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
            </div>

            {/* Add / Edit Alumni Modal (matches screenshot) */}
            {showFormModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <form
                        onSubmit={handleFormSubmit}
                        className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl"
                    >
                        {/* Modal Header */}
                        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
                            <div>
                                <h2 className="text-xl font-semibold text-slate-900">
                                    {editingId ? "Edit Alumni" : "Add Alumni"}
                                </h2>
                                <p className="mt-0.5 text-xs text-slate-500">
                                    ProjectHub · KIET Department Portal
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowFormModal(false)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                aria-label="Close modal"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Form Body */}
                        <div className="space-y-4 px-6 py-5">
                            {modalError && (
                                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                                    {modalError}
                                </div>
                            )}

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="alumni-first-name"
                                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                                    >
                                        First Name
                                    </label>
                                    <input
                                        id="alumni-first-name"
                                        type="text"
                                        required
                                        value={form.firstName}
                                        onChange={(e) =>
                                            setForm((prev) => ({
                                                ...prev,
                                                firstName: e.target.value,
                                            }))
                                        }
                                        placeholder="First name"
                                        className="h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#1E3A8A]"
                                    />
                                </div>

                                <div>
                                    <label
                                        htmlFor="alumni-last-name"
                                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                                    >
                                        Last Name
                                    </label>
                                    <input
                                        id="alumni-last-name"
                                        type="text"
                                        value={form.lastName}
                                        onChange={(e) =>
                                            setForm((prev) => ({
                                                ...prev,
                                                lastName: e.target.value,
                                            }))
                                        }
                                        placeholder="Last name"
                                        className="h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#1E3A8A]"
                                    />
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="alumni-email"
                                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                                >
                                    Email Address
                                </label>
                                <input
                                    id="alumni-email"
                                    type="email"
                                    required
                                    value={form.email}
                                    onChange={(e) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            email: e.target.value,
                                        }))
                                    }
                                    placeholder="name@kiet.edu"
                                    className="h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#1E3A8A]"
                                />
                            </div>

                            <div>
                                <label
                                    htmlFor="alumni-company"
                                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                                >
                                    Company
                                </label>
                                <input
                                    id="alumni-company"
                                    type="text"
                                    value={form.company}
                                    onChange={(e) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            company: e.target.value,
                                        }))
                                    }
                                    placeholder="Company name"
                                    className="h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#1E3A8A]"
                                />
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="alumni-grad-year"
                                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                                    >
                                        Graduation Year
                                    </label>
                                    <select
                                        id="alumni-grad-year"
                                        value={form.graduationYear}
                                        onChange={(e) =>
                                            setForm((prev) => ({
                                                ...prev,
                                                graduationYear: e.target.value,
                                            }))
                                        }
                                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none transition focus:border-[#1E3A8A]"
                                    >
                                        <option value="">Select year</option>
                                        {GRADUATION_YEARS.map((yr) => (
                                            <option key={yr} value={String(yr)}>
                                                {yr}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label
                                        htmlFor="alumni-designation"
                                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                                    >
                                        Designation
                                    </label>
                                    <input
                                        id="alumni-designation"
                                        type="text"
                                        value={form.designation}
                                        onChange={(e) =>
                                            setForm((prev) => ({
                                                ...prev,
                                                designation: e.target.value,
                                            }))
                                        }
                                        placeholder="Designation"
                                        className="h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#1E3A8A]"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
                            <button
                                type="button"
                                onClick={() => setShowFormModal(false)}
                                disabled={saving}
                                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={saving}
                                className="rounded-xl bg-[#1E3A8A] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#172f73] disabled:opacity-60"
                            >
                                {saving
                                    ? "Saving..."
                                    : editingId
                                      ? "Save Changes"
                                      : "Create Record"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Import Alumni Modal (.xlsx / .csv) */}
            {showImportModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <form
                        onSubmit={handleImportSubmit}
                        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
                    >
                        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                            <div>
                                <h3 className="text-base font-bold text-slate-900">
                                    Import Alumni
                                </h3>
                                <p className="text-xs text-slate-500">
                                    Upload an Excel (.xlsx) or CSV (.csv) file.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowImportModal(false)}
                                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="mt-4 space-y-3">
                            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center transition hover:border-[#1E3A8A] hover:bg-[#EDF3FF]/40">
                                <Upload size={20} className="text-[#1E3A8A]" />
                                <span className="mt-2 text-xs font-semibold text-slate-700">
                                    {importFile
                                        ? importFile.name
                                        : "Click to choose .xlsx or .csv file"}
                                </span>
                                <span className="mt-1 text-[11px] text-slate-400">
                                    Columns: Name (or First Name, Last Name), Email, Graduation Year, Company, Designation
                                </span>
                                <input
                                    ref={importInputRef}
                                    type="file"
                                    accept=".xlsx,.csv"
                                    className="hidden"
                                    onChange={(e) => {
                                        setImportError("");
                                        setImportFile(e.target.files?.[0] || null);
                                    }}
                                />
                            </label>

                            {importError && (
                                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                                    {importError}
                                </p>
                            )}
                        </div>

                        <div className="mt-5 flex justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={() => setShowImportModal(false)}
                                disabled={importing}
                                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={importing || !importFile}
                                className="rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172f73] disabled:opacity-50"
                            >
                                {importing ? "Importing..." : "Import Records"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* View Alumni Details Modal */}
            {viewTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
                        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                            <div>
                                <h3 className="text-lg font-bold text-slate-900">
                                    {viewTarget.name}
                                </h3>
                                <p className="text-xs text-slate-500">
                                    {viewTarget.email}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setViewTarget(null)}
                                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="mt-3 divide-y divide-slate-100 text-xs">
                            <div className="flex justify-between py-2.5">
                                <span className="text-slate-500">Graduation Year</span>
                                <span className="font-semibold text-slate-900">
                                    {viewTarget.graduation_year || "—"}
                                </span>
                            </div>
                            <div className="flex justify-between py-2.5">
                                <span className="text-slate-500">Company</span>
                                <span className="font-semibold text-slate-900">
                                    {viewTarget.company || "—"}
                                </span>
                            </div>
                            <div className="flex justify-between py-2.5">
                                <span className="text-slate-500">Designation</span>
                                <span className="font-semibold text-slate-900">
                                    {viewTarget.designation || "—"}
                                </span>
                            </div>
                            <div className="flex justify-between py-2.5">
                                <span className="text-slate-500">Submitted Ideas</span>
                                <span className="font-semibold text-slate-900">
                                    {viewTarget.ideas_count ?? 0}
                                </span>
                            </div>
                            <div className="flex justify-between py-2.5">
                                <span className="text-slate-500">Invitation Status</span>
                                <span className="font-semibold text-slate-900">
                                    {(
                                        STATUS_BADGE_MAP[
                                            viewTarget.invitation_status || "NOT_INVITED"
                                        ] || STATUS_BADGE_MAP.NOT_INVITED
                                    ).label}
                                </span>
                            </div>
                            <div className="flex justify-between py-2.5">
                                <span className="text-slate-500">Last Contact</span>
                                <span className="font-semibold text-slate-900">
                                    {formatDate(viewTarget.last_contact_at)}
                                </span>
                            </div>
                        </div>

                        <div className="mt-5 flex justify-end">
                            <button
                                type="button"
                                onClick={() => setViewTarget(null)}
                                className="rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172f73]"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deleteTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
                    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
                        <h3 className="text-lg font-bold text-slate-900">
                            Delete Alumni Record?
                        </h3>
                        <p className="mt-2 text-sm text-slate-600">
                            Are you sure you want to delete{" "}
                            <span className="font-semibold text-slate-900">
                                {deleteTarget.name}
                            </span>{" "}
                            ({deleteTarget.email})? This action cannot be undone.
                        </p>

                        <div className="mt-6 flex justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={() => setDeleteTarget(null)}
                                disabled={saving}
                                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteConfirm}
                                disabled={saving}
                                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                            >
                                {saving ? "Deleting..." : "Delete"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default AlumniDirectory;
