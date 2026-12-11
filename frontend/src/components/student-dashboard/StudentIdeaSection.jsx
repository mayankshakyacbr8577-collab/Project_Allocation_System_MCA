import { useRef, useState } from "react";
import { Eye, Pencil, X } from "lucide-react";
import TagInput from "../project-ideas/TagInput";
import { submitStudentIdea, updateStudentIdea } from "../../services/studentIdeaService";

const inputClass =
    "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 outline-none transition focus:border-[#23418F] focus:ring-2 focus:ring-blue-100";

const textareaClass =
    "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-700 outline-none transition focus:border-[#23418F] focus:ring-2 focus:ring-blue-100";

const labelClass =
    "mb-1.5 block text-[12px] font-semibold text-slate-700";

const DIFFICULTIES = [
    { value: "EASY", label: "Easy" },
    { value: "INTERMEDIATE", label: "Intermediate" },
    { value: "ADVANCED", label: "Advanced" },
];
const DIFFICULTY_LABELS = {
    EASY: "Easy",
    INTERMEDIATE: "Intermediate",
    ADVANCED: "Advanced",
};

const EMPTY_FORM = {
    title: "",
    description: "",
    category_id: "",
    sdg_id: "",
    domain_id: "",
    custom_domain: "",
    difficulty: "INTERMEDIATE",
    tags: [],
};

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

export default function StudentIdeaSection({
    ideas = [],
    lookups = { categories: [], sdgs: [], domains: [] },
    onIdeasChange,
    onLookupsRefresh,
    onToast,
}) {
    const [editingIdea, setEditingIdea] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [viewingIdea, setViewingIdea] = useState(null);
    const formCardRef = useRef(null);

    const setField = (field, value) => {
        setForm((prev) => ({ ...prev, [field]: value }));
        setErrors((prev) => ({ ...prev, [field]: undefined }));
    };

    const resetForm = () => {
        setEditingIdea(null);
        setForm(EMPTY_FORM);
        setErrors({});
    };

    const openEditForm = (idea) => {
        setEditingIdea(idea);
        setForm({
            title: idea.title || "",
            description: idea.description || "",
            category_id: idea.category_id ? String(idea.category_id) : "",
            sdg_id: idea.sdg_id ? String(idea.sdg_id) : "",
            domain_id: idea.domain_id ? String(idea.domain_id) : "",
            custom_domain: "",
            difficulty: idea.difficulty || "INTERMEDIATE",
            tags: Array.isArray(idea.tags)
                ? [...idea.tags]
                : Array.isArray(idea.technologyStack)
                  ? [...idea.technologyStack]
                  : [],
        });
        setErrors({});
        formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    const validate = () => {
        const next = {};
        if (!form.title.trim() || form.title.trim().length < 3) {
            next.title = "Project Title must be at least 3 characters.";
        }
        if (!form.description.trim() || form.description.trim().length < 10) {
            next.description = "Description must be at least 10 characters.";
        }
        if (!form.category_id) {
            next.category_id = "Category is required.";
        }
        if (!form.sdg_id) {
            next.sdg_id = "SDG is required.";
        }
        if (!form.domain_id) {
            next.domain_id = "Domain is required.";
        } else if (form.domain_id === "OTHER" && !form.custom_domain.trim()) {
            next.custom_domain = "Please specify the custom domain.";
        }
        if (!DIFFICULTIES.some((d) => d.value === form.difficulty)) {
            next.difficulty = "Invalid difficulty.";
        }
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submitting || !validate()) return;

        const payload = {
            title: form.title.trim(),
            description: form.description.trim(),
            category_id: Number(form.category_id),
            sdg_id: Number(form.sdg_id),
            domain_id:
                form.domain_id === "OTHER" ? "OTHER" : Number(form.domain_id),
            custom_domain:
                form.domain_id === "OTHER"
                    ? form.custom_domain.trim()
                    : undefined,
            difficulty: form.difficulty,
            tags: form.tags,
        };

        try {
            setSubmitting(true);
            if (editingIdea) {
                const res = await updateStudentIdea(editingIdea.id, payload);
                const updated = res.idea;
                onIdeasChange?.((prev) =>
                    prev.map((item) => (item.id === updated.id ? updated : item))
                );
                onToast?.(res.message || "Project idea updated successfully.");
            } else {
                const res = await submitStudentIdea(payload);
                const created = res.idea;
                onIdeasChange?.((prev) => [created, ...prev]);
                onToast?.(res.message || "Project idea submitted successfully.");
            }
            if (form.domain_id === "OTHER") {
                onLookupsRefresh?.();
            }
            resetForm();
        } catch (err) {
            onToast?.(
                err.response?.data?.message || "Unable to save project idea.",
                "error"
            );
        } finally {
            setSubmitting(false);
        }
    };

    const selectOptions = (items) =>
        (items || []).map((item) => (
            <option key={item.id} value={item.id}>
                {item.name}
            </option>
        ));

    return (
        <div className="space-y-6">
            {/* Project Form Matching Standard ProjectHub Format */}
            <div
                ref={formCardRef}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
            >
                <div className="border-b border-slate-100 px-6 py-5">
                    <h2 className="text-[17px] font-bold text-slate-900">
                        {editingIdea
                            ? `Update Your Project Idea (${editingIdea.ideaCode})`
                            : "Submit Your Project Idea"}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                        {editingIdea
                            ? "Modify the details below. Updates sync directly to Browse Projects."
                            : "Fill in the details below. Your project idea will appear directly in Browse Projects."}
                    </p>
                </div>

                <form onSubmit={handleSubmit}>
                    <div className="space-y-5 px-6 py-6">
                        {/* Project Title */}
                        <div>
                            <label htmlFor="si-title" className={labelClass}>
                                Project Title <span className="text-red-500">*</span>
                            </label>
                            <input
                                id="si-title"
                                type="text"
                                maxLength={200}
                                value={form.title}
                                onChange={(e) => setField("title", e.target.value)}
                                placeholder="e.g. AI-Powered Attendance System"
                                className={inputClass}
                            />
                            {errors.title && (
                                <p className="mt-1 text-[11px] text-red-600">
                                    {errors.title}
                                </p>
                            )}
                        </div>

                        {/* Description */}
                        <div>
                            <label htmlFor="si-description" className={labelClass}>
                                Description <span className="text-red-500">*</span>
                            </label>
                            <textarea
                                id="si-description"
                                rows={4}
                                value={form.description}
                                onChange={(e) =>
                                    setField("description", e.target.value)
                                }
                                placeholder="Describe the project idea, goals and expected outcome..."
                                className={textareaClass}
                            />
                            {errors.description && (
                                <p className="mt-1 text-[11px] text-red-600">
                                    {errors.description}
                                </p>
                            )}
                        </div>

                        {/* Category, SDG, Domain */}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div>
                                <label htmlFor="si-category" className={labelClass}>
                                    Category <span className="text-red-500">*</span>
                                </label>
                                <select
                                    id="si-category"
                                    value={form.category_id}
                                    onChange={(e) =>
                                        setField("category_id", e.target.value)
                                    }
                                    className={inputClass}
                                >
                                    <option value="">Select category</option>
                                    {selectOptions(lookups.categories)}
                                </select>
                                {errors.category_id && (
                                    <p className="mt-1 text-[11px] text-red-600">
                                        {errors.category_id}
                                    </p>
                                )}
                            </div>

                            <div>
                                <label htmlFor="si-sdg" className={labelClass}>
                                    SDG <span className="text-red-500">*</span>
                                </label>
                                <select
                                    id="si-sdg"
                                    value={form.sdg_id}
                                    onChange={(e) =>
                                        setField("sdg_id", e.target.value)
                                    }
                                    className={inputClass}
                                >
                                    <option value="">Select SDG</option>
                                    {selectOptions(lookups.sdgs)}
                                </select>
                                {errors.sdg_id && (
                                    <p className="mt-1 text-[11px] text-red-600">
                                        {errors.sdg_id}
                                    </p>
                                )}
                            </div>

                            <div>
                                <label htmlFor="si-domain" className={labelClass}>
                                    Domain <span className="text-red-500">*</span>
                                </label>
                                <select
                                    id="si-domain"
                                    value={form.domain_id}
                                    onChange={(e) =>
                                        setField("domain_id", e.target.value)
                                    }
                                    className={inputClass}
                                >
                                    <option value="">Select domain</option>
                                    {selectOptions(lookups.domains)}
                                    <option value="OTHER">Other</option>
                                </select>
                                {errors.domain_id && (
                                    <p className="mt-1 text-[11px] text-red-600">
                                        {errors.domain_id}
                                    </p>
                                )}
                            </div>
                        </div>

                        {form.domain_id === "OTHER" && (
                            <div>
                                <label
                                    htmlFor="si-custom-domain"
                                    className={labelClass}
                                >
                                    Custom Domain <span className="text-red-500">*</span>
                                </label>
                                <input
                                    id="si-custom-domain"
                                    type="text"
                                    maxLength={100}
                                    value={form.custom_domain}
                                    onChange={(e) =>
                                        setField("custom_domain", e.target.value)
                                    }
                                    placeholder="Enter custom domain (e.g. Cybersecurity)"
                                    className={inputClass}
                                />
                                {errors.custom_domain && (
                                    <p className="mt-1 text-[11px] text-red-600">
                                        {errors.custom_domain}
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Difficulty */}
                        <div>
                            <label htmlFor="si-difficulty" className={labelClass}>
                                Difficulty <span className="text-red-500">*</span>
                            </label>
                            <select
                                id="si-difficulty"
                                value={form.difficulty}
                                onChange={(e) =>
                                    setField("difficulty", e.target.value)
                                }
                                className={inputClass}
                            >
                                {DIFFICULTIES.map((d) => (
                                    <option key={d.value} value={d.value}>
                                        {d.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* Tech Stack Tags */}
                        <div>
                            <span className={labelClass}>Tech Stack Tags</span>
                            <TagInput
                                tags={form.tags}
                                onChange={(tags) => setField("tags", tags)}
                            />
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">
                        {editingIdea && (
                            <button
                                type="button"
                                onClick={resetForm}
                                className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                        )}
                        <button
                            type="submit"
                            disabled={submitting}
                            className="rounded-lg bg-[#23418F] px-6 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#1b3577] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {submitting
                                ? "Submitting..."
                                : editingIdea
                                  ? "Update Project"
                                  : "Submit"}
                        </button>
                    </div>
                </form>
            </div>

            {/* Student's Submitted Ideas Listing */}
            {ideas.length > 0 && (
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="text-base font-bold text-slate-900">
                                Your Submitted Project Ideas
                            </h3>
                            <p className="text-xs text-slate-500">
                                View or update your active submissions anytime.
                            </p>
                        </div>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
                            {ideas.length} submitted
                        </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {ideas.map((idea) => {
                            const tags = idea.tags || idea.technologyStack || [];
                            const badges = [
                                idea.categoryName,
                                idea.sdgCode || idea.sdgName,
                                idea.domainName,
                                DIFFICULTY_LABELS[idea.difficulty] || null,
                            ].filter(Boolean);

                            return (
                                <article
                                    key={idea.id}
                                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300"
                                >
                                    <div>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="rounded-md bg-[#EDF3FF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E3A8A]">
                                                {idea.ideaCode}
                                            </span>
                                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                                                Published
                                            </span>
                                        </div>

                                        <h4 className="mt-2.5 text-sm font-bold text-slate-900">
                                            {idea.title}
                                        </h4>
                                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                                            {idea.description}
                                        </p>

                                        {badges.length > 0 && (
                                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                                                {badges.map((item) => (
                                                    <span
                                                        key={item}
                                                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600"
                                                    >
                                                        {item}
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        {tags.length > 0 && (
                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                {tags.map((tech) => (
                                                    <span
                                                        key={tech}
                                                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                                                    >
                                                        {tech}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                                        <span className="text-[11px] text-slate-400">
                                            Submitted{" "}
                                            {formatSubmittedDate(idea.submittedAt)}
                                        </span>

                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setViewingIdea(idea)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-50"
                                            >
                                                <Eye size={13} />
                                                View
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => openEditForm(idea)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-[#EDF3FF] px-2.5 py-1 text-[11.5px] font-semibold text-[#1E3A8A] hover:bg-blue-100"
                                            >
                                                <Pencil size={13} />
                                                Edit
                                            </button>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </section>
            )}

            {/* View Idea Details Modal */}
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
                                <div className="flex items-center gap-2">
                                    <span className="rounded-md bg-[#EDF3FF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E3A8A]">
                                        {viewingIdea.ideaCode}
                                    </span>
                                    <span className="text-xs text-slate-500">
                                        Submitted{" "}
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
                                aria-label="Close idea details"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm">
                            <div>
                                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                    Description
                                </h4>
                                <p className="mt-1 whitespace-pre-wrap text-slate-700">
                                    {viewingIdea.description}
                                </p>
                            </div>

                            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs sm:grid-cols-4">
                                <div>
                                    <p className="text-slate-400">Category</p>
                                    <p className="mt-0.5 font-semibold text-slate-800">
                                        {viewingIdea.categoryName || "—"}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-slate-400">SDG</p>
                                    <p className="mt-0.5 font-semibold text-slate-800">
                                        {viewingIdea.sdgCode ||
                                            viewingIdea.sdgName ||
                                            "—"}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-slate-400">Domain</p>
                                    <p className="mt-0.5 font-semibold text-slate-800">
                                        {viewingIdea.domainName || "—"}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-slate-400">Difficulty</p>
                                    <p className="mt-0.5 font-semibold text-slate-800">
                                        {DIFFICULTY_LABELS[viewingIdea.difficulty] ||
                                            viewingIdea.difficulty ||
                                            "Intermediate"}
                                    </p>
                                </div>
                            </div>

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

                            {(viewingIdea.tags?.length > 0 ||
                                viewingIdea.technologyStack?.length > 0) && (
                                <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                        Tech Stack Tags
                                    </h4>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                        {(
                                            viewingIdea.tags ||
                                            viewingIdea.technologyStack
                                        ).map((tech) => (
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

                        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
                            <button
                                type="button"
                                onClick={() => setViewingIdea(null)}
                                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Close
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const target = viewingIdea;
                                    setViewingIdea(null);
                                    openEditForm(target);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#23418F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1b3577]"
                            >
                                <Pencil size={13} />
                                Edit Project
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
