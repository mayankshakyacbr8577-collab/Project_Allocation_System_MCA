import api from "./authService";

export const emitNotificationsUpdated = () => {
    window.dispatchEvent(new Event("projecthub:notifications-updated"));
};

export const getMyTeamState = async () => {
    const response = await api.get("/student-teams/me");
    return response.data;
};

export const searchStudentCandidates = async (query) => {
    const response = await api.get("/student-teams/candidates", {
        params: { q: query }
    });
    return response.data;
};

export const createStudentTeam = async (payload) => {
    const response = await api.post("/student-teams", payload);
    emitNotificationsUpdated();
    return response.data;
};

export const sendTeamInvitation = async (payload) => {
    const response = await api.post("/student-teams/invitations", payload);
    return response.data;
};

export const respondToTeamInvitation = async (invitationId, action) => {
    const response = await api.post(`/student-teams/invitations/${invitationId}/respond`, {
        action
    });
    emitNotificationsUpdated();
    return response.data;
};

export const cancelSentInvitation = async (invitationId) => {
    const response = await api.delete(`/student-teams/invitations/${invitationId}`);
    return response.data;
};

export const removeTeamMember = async (studentId) => {
    const response = await api.delete(`/student-teams/members/${studentId}`);
    emitNotificationsUpdated();
    return response.data;
};
