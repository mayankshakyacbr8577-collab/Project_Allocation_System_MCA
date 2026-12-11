import api from "./authService";

export const getDirectory = async (role, params = {}) =>
    (await api.get(`/users/directory/${role}`, { params })).data;

export const createDirectoryUser = async (payload) =>
    (await api.post("/users", payload)).data;

export const updateDirectoryUser = async (role, id, payload) =>
    (await api.patch(`/users/directory/${role}/${id}`, payload)).data;

export const importDirectory = async (role, file) => {
    const data = new FormData();
    data.append("file", file);
    const endpoint = role === "STUDENT" ? "students" : "faculty";
    return (await api.post(`/users/import/${endpoint}`, data, {
        headers: { "Content-Type": "multipart/form-data" }
    })).data;
};

export const getMyProfile = async () => (await api.get("/users/profile/me")).data;
export const updateMyProfile = async (payload) => (await api.put("/users/profile/me", payload)).data;
export const uploadMyAvatar = async (file) => {
    const data = new FormData();
    data.append("avatar", file);
    return (
        await api.post("/users/profile/me/avatar", data, {
            headers: { "Content-Type": "multipart/form-data" }
        })
    ).data;
};
export const getTeams = async () => (await api.get("/users/teams")).data;
export const createTeam = async (payload) => (await api.post("/users/teams", payload)).data;
export const addTeamMembers = async (teamId, memberIds) =>
    (await api.post(`/users/teams/${teamId}/members`, { memberIds })).data;
export const removeTeamMember = async (teamId, studentId) =>
    (await api.delete(`/users/teams/${teamId}/members/${studentId}`)).data;
export const updateTeamFaculty = async (teamId, assignedFacultyId) =>
    (await api.patch(`/users/teams/${teamId}/faculty`, { assignedFacultyId: assignedFacultyId || null })).data;

export const exportDirectory = async (role) => {
    const response = await api.get(`/users/export/${role}`, { responseType: "blob" });
    const url = URL.createObjectURL(response.data);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${role.toLowerCase()}-directory.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
};
