import { useCallback, useEffect, useState } from "react";
import { Eye, FolderOpen, Loader2, Search, Trash2, X } from "lucide-react";
import ConfirmModal from "./ConfirmModal";
import { deleteStudentIdea, getStudentIdeas } from "../../services/studentIdeaService";

const formatSubmittedDate = (value) => {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "—";
    return parsed.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
};

export default function StudentIdeasModerationTable({ onToast }) {
    const [ideas, setIdeas] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [viewingIdea, setViewingIdea] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const loadIdeas = useCallback(async (searchTerm = "") => {
        try {
            setError("");
            const res = await getStudentIdeas(
                searchTerm.trim() ? { search: searchTerm.trim() } : {}
            );
            setIdeas(res.ideas || []);
        } catch (err) {
            setError(
                err.response?.data?.message || "Unable to load student submitted ideas."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const delay = search ? 220 : 0;
        const timer = setTimeout(() => {
            loadIdeas(search);
        }, delay);
        return () => clearTimeout(timer);
    }, [search, loadIdeas]);

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        try {
            setDeleting(true);
            const res = await deleteStudentIdea(deleteTarget.id);
            setIdeas((prev) => prev.filter((item) => item.id !== deleteTarget.id));
            setDeleteTarget(null);
            if (viewingIdea?.id === deleteTarget.id) setViewingIdea(null);
            onToast?.(res.message || "Student project idea deleted.");
        } catch (err) {
            onToast?.(
                err.response?.data?.message || "Unable to delete student project idea.",
                "error"
            );
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {/* Search Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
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
                            setLoading(true);
                        }}
                        placeholder="Search student ideas by title, ID, tech stack, or student..."
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[12.5px] text-slate-700 outline-none focus:border-[#1E3A8A] focus:ring-2 focus:ring-blue-100"
                    />
                </div>
                <span className="text-xs font-medium text-slate-500">
                    {ideas.length} active student submission{ideas.length === 1 ? "" : "s"}
                </span>
            </div>

            {loading ? (
                <div className="flex items-center justify-center gap-2 px-6 py-20 text-slate-500">
                    <Loader2 size={18} className="animate-spin" />
                    <span className="text-[13px]">Loading student project ideas...</span>
                </div>
            ) : error ? (
                <div className="px-6 py-16 text-center">
                    <FolderOpen size={28} className="mx-auto text-slate-300" />
                    <p className="mt-2 text-sm font-semibold text-slate-700">{error}</p>
                    <button
                        type="button"
                        onClick={() => {
                            setLoading(true);
                            loadIdeas(search);
                        }}
                        className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-[#1E3A8A] hover:bg-slate-50"
                    >
                        Retry
                    </button>
                </div>
            ) : ideas.length === 0 ? (
                <div className="px-6 py-16 text-center">
                    <p className="text-sm font-semibold text-slate-700">
                        No student project ideas found
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                        Ideas submitted independently by students will appear here.
                    </p>
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[920px] text-left text-[13px]">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                <th className="px-5 py-3">Idea ID</th>
                                <th className="px-5 py-3">Project Title</th>
                                <th className="px-5 py-3">Student</th>
                                <th className="px-5 py-3">Team</th>
                                <th className="px-5 py-3">Technology Stack</th>
                                <th className="px-5 py-3">Submitted On</th>
                                <th className="px-5 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {ideas.map((idea) => (
                                <tr key={idea.id} className="hover:bg-slate-50/60">
                                    <td className="whitespace-nowrap px-5 py-3.5">
                                        <button
                                            type="button"
                                            onClick={() => setViewingIdea(idea)}
                                            className="inline-flex rounded-md bg-[#EDF3FF] px-2.5 py-1 font-mono text-[11.5px] font-semibold text-[#1E3A8A] hover:bg-blue-100"
                                        >
                                            {idea.ideaCode}
                                        </button>
                                    </td>
                                    <td className="max-w-[260px] px-5 py-3.5">
                                        <button
                                            type="button"
                                            onClick={() => setViewingIdea(idea)}
                                            className="block w-full truncate text-left font-semibold text-slate-800 hover:text-[#1E3A8A]"
                                            title={idea.title}
                                        >
                                            {idea.title}
                                        </button>
                                    </td>
                                    <td className="px-5 py-3.5">
                                        <p className="font-semibold text-slate-800">
                                            {idea.studentName}
                                        </p>
                                        <p className="text-[11px] text-slate-500">
                                            {idea.studentCollegeId}
                                            {idea.studentBatch ? ` · ${idea.studentBatch}` : ""}
                                        </p>
                                    </td>
                                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-600">
                                        {idea.teamName || "Individual"}
                                    </td>
                                    <td className="max-w-[240px] px-5 py-3.5">
                                        <div className="flex flex-wrap gap-1">
                                            {idea.technologyStack?.slice(0, 4).map((tech) => (
                                                <span
                                                    key={tech}
                                                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                                                >
                                                    {tech}
                                                </span>
                                            ))}
                                            {idea.technologyStack?.length > 4 && (
                                                <span className="text-[11px] text-slate-400">
                                                    +{idea.technologyStack.length - 4}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                                        {formatSubmittedDate(idea.submittedAt)}
                                    </td>
                                    <td className="whitespace-nowrap px-5 py-3.5">
                                        <div className="flex items-center justify-end gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setViewingIdea(idea)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 hover:bg-slate-50"
                                            >
                                                <Eye size={13} />
                                                View
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDeleteTarget(idea)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-red-700 hover:bg-red-100"
                                            >
                                                <Trash2 size={13} />
                                                Delete
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* View Student Idea Details Modal */}
            {viewingIdea && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) setViewingIdea(null);
                    }}
                >
                    <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
                        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-md bg-[#EDF3FF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E3A8A]">
                                        {viewingIdea.ideaCode}
                                    </span>
                                    <span className="text-xs text-slate-500">
                                        Submitted by <strong>{viewingIdea.studentName}</strong> ({viewingIdea.studentCollegeId}) ·{" "}
                                        {formatSubmittedDate(viewingIdea.submittedAt)}
                                    </span>
                                </div>
                                <h3 className="mt-2 text-lg font-bold text-slate-900">
                                    {viewingIdea.title}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setViewingIdea(null)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                                aria-label="Close details"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm">
                            <div>
                                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Project Description
                                </h4>
                                <p className="mt-1 whitespace-pre-wrap text-slate-700">
                                    {viewingIdea.description}
                                </p>
                            </div>
                            {(viewingIdea.categoryName || viewingIdea.sdgName || viewingIdea.domainName || viewingIdea.difficulty) && (
                                <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs sm:grid-cols-4">
                                    <div>
                                        <p className="text-slate-400">Category</p>
                                        <p className="mt-0.5 font-semibold text-slate-800">{viewingIdea.categoryName || "—"}</p>
                                    </div>
                                    <div>
                                        <p className="text-slate-400">SDG</p>
                                        <p className="mt-0.5 font-semibold text-slate-800">{viewingIdea.sdgCode || viewingIdea.sdgName || "—"}</p>
                                    </div>
                                    <div>
                                        <p className="text-slate-400">Domain</p>
                                        <p className="mt-0.5 font-semibold text-slate-800">{viewingIdea.domainName || "—"}</p>
                                    </div>
                                    <div>
                                        <p className="text-slate-400">Difficulty</p>
                                        <p className="mt-0.5 font-semibold text-slate-800">{viewingIdea.difficulty || "Intermediate"}</p>
                                    </div>
                                </div>
                            )}
                            {viewingIdea.problemStatement && (
                                <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                        Problem Statement
                                    </h4>
                                    <p className="mt-1 whitespace-pre-wrap text-slate-700">
                                        {viewingIdea.problemStatement}
                                    </p>
                                </div>
                            )}
                            {viewingIdea.proposedSolution && (
                                <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                        Proposed Solution
                                    </h4>
                                    <p className="mt-1 whitespace-pre-wrap text-slate-700">
                                        {viewingIdea.proposedSolution}
                                    </p>
                                </div>
                            )}
                            {viewingIdea.technologyStack?.length > 0 && (
                                <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                        Technology Stack
                                    </h4>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                        {viewingIdea.technologyStack.map((tech) => (
                                            <span
                                                key={tech}
                                                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                                            >
                                                {tech}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {viewingIdea.expectedOutcome && (
                                <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                        Expected Outcome
                                    </h4>
                                    <p className="mt-1 whitespace-pre-wrap text-slate-700">
                                        {viewingIdea.expectedOutcome}
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="flex justify-between gap-2 border-t border-slate-100 px-6 py-4">
                            <button
                                type="button"
                                onClick={() => setDeleteTarget(viewingIdea)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                            >
                                <Trash2 size={14} />
                                Delete Unsuitable Idea
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewingIdea(null)}
                                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <ConfirmModal
                open={Boolean(deleteTarget)}
                title="Delete student project idea?"
                message={`Remove "${deleteTarget?.title}" (${deleteTarget?.ideaCode}) submitted by ${deleteTarget?.studentName}? It will be removed immediately from active listings.`}
                confirmLabel="Delete Idea"
                confirmStyle="bg-red-600 hover:bg-red-700"
                loading={deleting}
                onConfirm={handleConfirmDelete}
                onCancel={() => setDeleteTarget(null)}
            />
        </div>
    );
}
