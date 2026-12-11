import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Compass, UsersRound } from "lucide-react";
import Toast from "../../components/project-ideas/Toast";
import StudentTeamSection from "../../components/student-dashboard/StudentTeamSection";
import {
    emitNotificationsUpdated,
    getMyTeamState,
} from "../../services/studentTeamService";

function StudentTeamPage() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [teamState, setTeamState] = useState(null);
    const [toast, setToast] = useState(null);

    const showToast = useCallback((message, type = "success") => {
        setToast({ message, type });
    }, []);

    const loadTeamState = useCallback(async () => {
        try {
            const res = await getMyTeamState();
            setTeamState(res || null);
            setError("");
        } catch (err) {
            setError(
                err.response?.data?.message || "Unable to load your team details."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;

        const initTeam = async () => {
            try {
                const res = await getMyTeamState();
                if (cancelled) return;
                setTeamState(res || null);
                setError("");
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.message ||
                            "Unable to load your team details."
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        initTeam();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const handleSync = () => {
            getMyTeamState()
                .then((res) => setTeamState(res || null))
                .catch(() => {});
        };

        window.addEventListener("projecthub:notifications-updated", handleSync);
        return () =>
            window.removeEventListener("projecthub:notifications-updated", handleSync);
    }, []);

    const handleStateChange = async (nextState) => {
        if (nextState) {
            setTeamState(nextState);
        }
        emitNotificationsUpdated();
        await loadTeamState();
    };

    if (loading) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                Loading your team formation workspace...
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

    const team = teamState?.team || null;
    const isLeader = teamState?.role === "LEADER";
    const maxTeamSize = Number(teamState?.settings?.maxTeamSize || 4);

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EDF3FF] text-[#1E3A8A]">
                        <UsersRound size={22} />
                    </div>
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-[#0B1B5A]">
                            Team Formation
                        </h1>
                        <p className="mt-0.5 text-sm text-slate-500">
                            {team
                                ? `Managing "${team.teamName}" (${team.memberCount}/${maxTeamSize} members).`
                                : `Create your team (up to ${maxTeamSize} members) or respond to incoming team invitations.`}
                        </p>
                    </div>
                </div>

                {(!team || isLeader) && !team?.hasActiveAllocation && (
                    <Link
                        to="/student/projects"
                        className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-[#EDF3FF] px-4 py-2 text-xs font-semibold text-[#1E3A8A] transition hover:bg-blue-100"
                    >
                        <Compass size={15} />
                        Browse Projects
                        <ArrowRight size={13} />
                    </Link>
                )}
            </div>

            <StudentTeamSection
                teamState={teamState}
                onStateChange={handleStateChange}
                onToast={showToast}
            />

            <Toast toast={toast} onClose={() => setToast(null)} />
        </div>
    );
}

export default StudentTeamPage;
