import { useEffect, useState } from "react";
import { Download, Plus, Search, Upload, Users, X, RefreshCw } from "lucide-react";
import { createDirectoryUser, getDirectory, importDirectory, updateDirectoryUser, exportDirectory } from "../../services/directoryService";
import formatStatusLabel from "../../utils/formatLabel";

const emptyForm = { name: "", email: "", collegeId: "", mobile: "", password: "", batch: "2025-27", department: "MCA Department", course: "MCA", semester: "3", section: "", designation: "", assignedFacultyId: "", status: "ACTIVE" };

export default function DirectoryManagement({ role }) {
    const isStudent = role === "STUDENT";
    const [rows, setRows] = useState([]);
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("");
    const [batch, setBatch] = useState("");
    const [department, setDepartment] = useState("");
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
    const [summary, setSummary] = useState({ total: 0, active: 0, pendingActivation: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [modal, setModal] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [facultyOptions, setFacultyOptions] = useState([]);
    const [batchOptions, setBatchOptions] = useState(["2025-27"]);
    const [saving, setSaving] = useState(false);

    const load = async () => {
        setLoading(true); setError("");
        try { const result = await getDirectory(role, { search, status, batch, department, page, limit: 10 }); setRows(result.users || []); if (result.batches?.length) setBatchOptions(result.batches); setSummary(result.summary || { total: result.pagination?.total || 0, active: 0, pendingActivation: 0 }); setPagination(result.pagination || { page, limit: 10, total: (result.users || []).length, totalPages: 1 }); }
        catch (e) { setError(e.response?.data?.message || "Unable to load directory."); }
        finally { setLoading(false); }
    };
    useEffect(() => {
        let active = true;
        getDirectory(role, { search, status, batch, department, page, limit: 10 })
            .then((result) => {
                if (!active) return;
                setError("");
                setRows(result.users || []);
                if (result.batches?.length) setBatchOptions(result.batches);
                setSummary(result.summary || { total: result.pagination?.total || 0, active: 0, pendingActivation: 0 });
                setPagination(result.pagination || { page, limit: 10, total: (result.users || []).length, totalPages: 1 });
            })
            .catch((e) => {
                if (!active) return;
                setError(e.response?.data?.message || "Unable to load directory.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [role, search, status, batch, department, page]);

    useEffect(() => {
        if (!isStudent) return;
        let active = true;
        getDirectory("FACULTY", { status: "ACTIVE", limit: 100 })
            .then((res) => {
                if (active) setFacultyOptions(res.users || []);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [isStudent]);

    const openAdd = () => { setEditing(null); setForm(emptyForm); setModal(true); };
    const openEdit = (row) => {
        setEditing(row);
        setForm({
            ...emptyForm,
            ...row,
            password: "",
            department: row.department || row.facultyDepartment || emptyForm.department,
            collegeId: row.collegeId || "",
            assignedFacultyId: row.assignedFacultyId ? String(row.assignedFacultyId) : "",
            status: row.status || "ACTIVE"
        });
        setModal(true);
    };
    const submit = async (e) => {
        e.preventDefault(); setSaving(true); setNotice(""); setError("");
        try {
            let noticeMsg = "Record updated successfully.";
            if (editing) {
                await updateDirectoryUser(role, editing.id, form);
            } else {
                const res = await createDirectoryUser({ ...form, role });
                noticeMsg = res?.message || "Account created.";
            }
            setNotice(noticeMsg);
            setModal(false); await load();
        } catch (e) { setError(e.response?.data?.message || "Unable to save record."); }
        finally { setSaving(false); }
    };
    const importFile = async (e) => {
        const file = e.target.files?.[0]; if (!file) return;
        try { const result = await importDirectory(role, file); setNotice(`${result.summary.created} created, ${result.summary.failed} failed.`); await load(); }
        catch (err) { setError(err.response?.data?.message || "Import failed."); }
        e.target.value = "";
    };
    const exportXlsx = async () => {
        try { await exportDirectory(role); }
        catch (e) { setError(e.response?.data?.message || "Unable to export directory."); }
    };
    const title = isStudent ? "Student Management" : "Faculty Management";

    return <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-blue-700">Directory management</p><h1 className="mt-1 text-2xl font-bold text-[#0B1B5A]">{title}</h1><p className="mt-1 text-sm text-slate-500">Manage MCA {isStudent ? "student records, academic profiles and account access." : "faculty records, designations and supervision information."}</p></div>
            <div className="flex flex-wrap gap-2">
                <button onClick={exportXlsx} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={16}/> Export Excel</button>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Upload size={16}/> Import CSV / Excel<input type="file" accept=".xlsx,.csv" className="hidden" onChange={importFile}/></label>
                <button onClick={openAdd} className="inline-flex items-center gap-2 rounded-xl bg-[#23418F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1b3475]"><Plus size={16}/> Add {isStudent ? "Student" : "Faculty"}</button>
            </div>
        </div>
        {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Total records</p><p className="mt-2 text-3xl font-bold text-slate-900">{summary.total}</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Active accounts</p><p className="mt-2 text-3xl font-bold text-emerald-700">{summary.active}</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Pending activation</p><p className="mt-2 text-3xl font-bold text-amber-600">{summary.pendingActivation}</p></div>
        </div>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
                <div className="relative min-w-[220px] flex-1"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={e=>{ setSearch(e.target.value); setPage(1); }} placeholder="Search name, email or College ID" className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-400"/></div>
                <select value={status} onChange={e=>{ setStatus(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="PENDING_ACTIVATION">Pending Activation</option><option value="ON_LEAVE">On Leave</option><option value="INACTIVE">Inactive</option></select>
                {isStudent ? <select value={batch} onChange={e=>{ setBatch(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="">All batches</option>{batchOptions.map((b)=><option key={b} value={b}>{b}</option>)}</select> : <select value={department} onChange={e=>{ setDepartment(e.target.value); setPage(1); }} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="">All departments</option><option value="MCA Department">MCA Department</option></select>}
                <button onClick={load} className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50" title="Refresh"><RefreshCw size={17}/></button>
            </div>
            {loading ? <div className="p-12 text-center text-sm text-slate-500">Loading directory…</div> : rows.length === 0 ? <div className="p-12 text-center"><Users className="mx-auto text-slate-300" size={30}/><p className="mt-3 font-semibold text-slate-700">No records found</p><p className="mt-1 text-sm text-slate-500">Try another search or add a new record.</p></div> :
            <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>{(isStudent
                    ? [
                        { label: "Name / College ID", cls: "" },
                        { label: "Email", cls: "" },
                        { label: "Academic & Project", cls: "" },
                        { label: "Assigned Faculty", cls: "" },
                        { label: "Status", cls: "" },
                        { label: "Action", cls: "text-right" }
                    ]
                    : [
                        { label: "Name / College ID", cls: "" },
                        { label: "Email", cls: "" },
                        { label: "Department & Designation", cls: "" },
                        { label: "Supervision Load", cls: "" },
                        { label: "Status", cls: "" },
                        { label: "Action", cls: "text-right" }
                    ]
                ).map(col=><th key={col.label} className={`whitespace-nowrap px-5 py-3 align-middle font-semibold ${col.cls}`}>{col.label}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">{rows.map(r=>{
                    const rawStatus = isStudent
                        ? r.allocationStatus || (r.status === "PENDING_ACTIVATION" ? "PENDING_ACTIVATION" : "NOT_SELECTED")
                        : r.status;
                    const statusBadgeClass =
                        rawStatus === "ACTIVE" || rawStatus === "IN_PROGRESS" || rawStatus === "ASSIGNED" || rawStatus === "COMPLETED"
                            ? "bg-emerald-50 text-emerald-700"
                            : rawStatus === "PENDING_ACTIVATION" || rawStatus === "PENDING_APPROVAL" || rawStatus === "ON_LEAVE"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-600";
                    return <tr key={r.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-5 py-4"><p className="font-semibold text-slate-900">{r.name}</p><p className="mt-1 text-xs text-slate-500">{r.collegeId}</p></td>
                    <td className="px-5 py-4 text-slate-600">{r.email}</td>
                    <td className="px-5 py-4 text-slate-600">{isStudent ? <>{r.batch || "—"} · Sem {r.semester || "—"}<p className="text-xs text-slate-400">{r.department || "MCA Department"} · {r.course || "MCA"}</p><p className="text-xs text-slate-400">{r.selectedProject || "No project selected"}</p></> : <>{r.facultyDepartment || "MCA Department"}<p className="text-xs text-slate-400">{r.designation || "Designation not set"}</p></>}</td>
                    <td className="px-5 py-4 text-slate-600">{isStudent ? (r.assignedFacultyName || "No faculty assigned") : `${r.supervisedProjects || 0} projects · ${r.guidedStudents || 0} students guided`}</td>
                    <td className="px-5 py-4 whitespace-nowrap"><span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass}`}>{formatStatusLabel(rawStatus, "Not Selected")}</span></td>
                    <td className="px-5 py-4 text-right whitespace-nowrap"><button onClick={()=>openEdit(r)} className="font-semibold text-blue-700 hover:underline">Edit</button></td>
                </tr>;
                })}</tbody>
            </table></div>}
            {!loading && pagination.totalPages > 1 && <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
                <span>Page {pagination.page} of {pagination.totalPages} · {pagination.total} records</span>
                <div className="flex gap-2">
                    <button disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-50">Previous</button>
                    <button disabled={page >= pagination.totalPages} onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-50">Next</button>
                </div>
            </div>}
        </section>
        {modal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
            <form onSubmit={submit} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
                <div className="mb-5 flex items-center justify-between"><div><h2 className="text-xl font-bold text-slate-900">{editing?"Edit":"Add"} {isStudent?"Student":"Faculty"}</h2><p className="text-sm text-slate-500">Fields marked required must be completed.</p></div><button type="button" onClick={()=>setModal(false)} className="rounded-lg p-2 hover:bg-slate-100"><X size={19}/></button></div>
                <div className="grid gap-4 sm:grid-cols-2">
                    {[["Full name","name"],["Email address","email"],["College ID","collegeId"],["Mobile number","mobile"]].map(([label,key])=><label key={key} className="text-sm font-medium text-slate-700">{label}<input required={["name","email","collegeId"].includes(key)} type={key==="email"?"email":"text"} value={form[key]||""} onChange={e=>setForm({...form,[key]:e.target.value})} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-blue-400"/></label>)}
                    {isStudent ? <>{[["Batch","batch"],["Semester","semester"],["Section","section"],["Department","department"],["Course","course"]].map(([label,key])=><label key={key} className="text-sm font-medium text-slate-700">{label}<input value={form[key]||""} onChange={e=>setForm({...form,[key]:e.target.value})} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-blue-400"/></label>)}<label className="text-sm font-medium text-slate-700">Assigned faculty mentor<select value={form.assignedFacultyId||""} onChange={e=>setForm({...form,assignedFacultyId:e.target.value})} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 outline-none focus:border-blue-400"><option value="">No faculty assigned</option>{facultyOptions.map(f=><option key={f.id} value={f.id}>{f.name} ({f.designation||"Faculty"})</option>)}</select></label></> : <>{[["Department","department"],["Designation","designation"],["Room number","roomNo"],["Extension","extensionNo"]].map(([label,key])=><label key={key} className="text-sm font-medium text-slate-700">{label}<input value={form[key]||""} onChange={e=>setForm({...form,[key]:e.target.value})} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-blue-400"/></label>)}</>}
                    {editing && <label className="text-sm font-medium text-slate-700">Account status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5"><option value="ACTIVE">Active</option><option value="ON_LEAVE">On Leave</option><option value="INACTIVE">Inactive</option><option value="PENDING_ACTIVATION">Pending Activation</option></select></label>}
                    <label className="text-sm font-medium text-slate-700 sm:col-span-2">{editing ? "Set / reset password (optional)" : "Initial password (optional)"}<input type="password" minLength={8} maxLength={72} autoComplete="new-password" placeholder={editing ? "Leave blank to keep existing password (min 8 chars to set/reset)" : "Leave blank to send email activation link (min 8 chars to activate immediately)"} value={form.password||""} onChange={e=>{ const pw=e.target.value; setForm((prev)=>({...prev,password:pw,status:editing && prev.status==="PENDING_ACTIVATION" && pw ? "ACTIVE" : prev.status})); }} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-blue-400"/></label>
                </div>
                {!editing && <p className="mt-4 rounded-xl bg-blue-50 p-3 text-xs text-blue-800">{form.password ? "Entering an initial password activates this account immediately so the user can sign in right away." : "Leave password blank to keep Pending Activation and send an email activation link."}</p>}
                <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={()=>setModal(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold">Cancel</button><button disabled={saving} className="rounded-xl bg-[#23418F] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving?"Saving…":"Save record"}</button></div>
            </form>
        </div>}
    </div>;
}
