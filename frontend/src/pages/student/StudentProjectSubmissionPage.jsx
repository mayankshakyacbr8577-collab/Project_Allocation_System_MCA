import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Toast from "../../components/project-ideas/Toast";
import StudentIdeaSection from "../../components/student-dashboard/StudentIdeaSection";
import { getLookupTags } from "../../services/projectService";
import { getStudentIdeas } from "../../services/studentIdeaService";

function StudentProjectSubmissionPage() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [ideas, setIdeas] = useState([]);
    const [lookups, setLookups] = useState({ categories: [], sdgs: [], domains: [] });
    const [toast, setToast] = useState(null);

    const showToast = useCallback((message, type = "success") => {
        setToast({ message, type });
    }, []);

    const refreshAll = useCallback(async () => {
        try {
            const [ideasRes, lookupRes] = await Promise.all([
                getStudentIdeas(),
                getLookupTags().catch(() => ({ data: { categories: [], sdgs: [], domains: [] } })),
            ]);
            setIdeas(ideasRes.ideas || []);
            if (lookupRes?.data) {
                setLookups(lookupRes.data);
            }
        } catch {
            // non-fatal background refresh
        }
    }, []);

    useEffect(() => {
        let cancelled = false;

        const loadPage = async () => {
            try {
                const [ideasRes, lookupRes] = await Promise.all([
                    getStudentIdeas(),
                    getLookupTags().catch(() => ({
                        data: { categories: [], sdgs: [], domains: [] },
                    })),
                ]);
                if (cancelled) return;
                setIdeas(ideasRes.ideas || []);
                setLookups(
                    lookupRes?.data || { categories: [], sdgs: [], domains: [] }
                );
                setError("");
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.message ||
                            "Unable to load project submission form."
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadPage();
        return () => {
            cancelled = true;
        };
    }, []);

    if (loading) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                Loading project idea submission form...
            </div>
        );
    }

    if (error) {
        return (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
                {error}
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-4xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                    Submitted ideas appear immediately in Browse Projects for teams and students.
                </p>
                <Link
                    to="/student/projects"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-[#EDF3FF] px-3.5 py-1.5 text-xs font-semibold text-[#1E3A8A] transition hover:bg-blue-100"
                >
                    Browse Projects
                    <ArrowRight size={13} />
                </Link>
            </div>

            <StudentIdeaSection
                ideas={ideas}
                lookups={lookups}
                onIdeasChange={setIdeas}
                onLookupsRefresh={refreshAll}
                onToast={showToast}
            />

            <Toast toast={toast} onClose={() => setToast(null)} />
        </div>
    );
}

export default StudentProjectSubmissionPage;
