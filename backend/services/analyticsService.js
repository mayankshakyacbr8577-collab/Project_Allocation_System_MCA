import ExcelJS from "exceljs";
import { db } from "../config/db.js";
import { getSystemSettings } from "./adminService.js";

/**
 * Compute comprehensive department-wide analytics for Admin Dashboard & Reports.
 * Optional filter: { batch }
 */
export const getAdminDashboardAnalytics = async ({ batch = "" } = {}) => {
    const cleanBatch = batch ? String(batch).trim() : "";

    const batchWhereStudents = cleanBatch ? " AND sp.batch = ?" : "";
    const batchParamsStudents = cleanBatch ? [cleanBatch] : [];

    const batchWhereAlloc = cleanBatch ? " AND pa.batch = ?" : "";
    const batchParamsAlloc = cleanBatch ? [cleanBatch] : [];

    // Execute all independent analytics queries in parallel to minimize remote DB RTTs
    const [
        [studentCounts],
        [facultyCounts],
        [alumniCounts],
        [projectCounts],
        [allocationCounts],
        [allocationByType],
        [projectsByDomain],
        [facultyLoad],
        [concernCounts],
        [concernsByCategory],
        [batchRows],
        [recentAllocations],
        settings
    ] = await Promise.all([
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN u.account_status = 'ACTIVE' THEN 1 ELSE 0 END) AS active,
                SUM(CASE WHEN u.account_status = 'PENDING_ACTIVATION' THEN 1 ELSE 0 END) AS pending
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             WHERE u.role = 'STUDENT' ${batchWhereStudents}`,
            batchParamsStudents
        ),
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN account_status = 'ACTIVE' THEN 1 ELSE 0 END) AS active
             FROM users
             WHERE role = 'FACULTY'`
        ),
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN invitation_status = 'NOT_INVITED' THEN 1 ELSE 0 END) AS notInvited,
                SUM(CASE WHEN invitation_status = 'INVITATION_SENT' THEN 1 ELSE 0 END) AS invitationSent,
                SUM(CASE WHEN invitation_status = 'LINK_OPENED' THEN 1 ELSE 0 END) AS linkOpened,
                SUM(CASE WHEN invitation_status = 'IDEA_SUBMITTED' THEN 1 ELSE 0 END) AS ideaSubmitted
             FROM alumni`
        ),
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN approval_status = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
                SUM(CASE WHEN approval_status = 'PENDING_REVIEW' THEN 1 ELSE 0 END) AS pendingReview,
                SUM(CASE WHEN approval_status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected,
                SUM(CASE WHEN approval_status = 'APPROVED' AND availability_status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available
             FROM project_ideas
             WHERE deleted_at IS NULL`
        ),
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN pa.status = 'PENDING_APPROVAL' THEN 1 ELSE 0 END) AS pendingApproval,
                SUM(CASE WHEN pa.status = 'ASSIGNED' THEN 1 ELSE 0 END) AS assigned,
                SUM(CASE WHEN pa.status = 'IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgress,
                SUM(CASE WHEN pa.status = 'CHANGED' THEN 1 ELSE 0 END) AS changed,
                SUM(CASE WHEN pa.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
                ROUND(AVG(pa.progress_percent), 1) AS avgProgress
             FROM project_allocations pa
             WHERE 1 = 1 ${batchWhereAlloc}`,
            batchParamsAlloc
        ),
        db.execute(
            `SELECT
                pa.allocation_type AS type,
                COUNT(*) AS count
             FROM project_allocations pa
             WHERE 1 = 1 ${batchWhereAlloc}
             GROUP BY pa.allocation_type`,
            batchParamsAlloc
        ),
        db.execute(
            `SELECT
                COALESCE(lt.label, 'Unassigned') AS domain,
                COUNT(*) AS count
             FROM project_ideas pi
             LEFT JOIN lookup_tags lt ON lt.id = pi.domain_id
             WHERE pi.deleted_at IS NULL
             GROUP BY lt.label
             ORDER BY count DESC`
        ),
        db.execute(
            `SELECT
                u.id,
                u.name,
                u.email,
                COALESCE(fp.designation, 'Faculty') AS designation,
                COALESCE(fp.max_supervision_limit, 10) AS maxLimit,
                COUNT(CASE WHEN pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS') THEN 1 END) AS activeAllocations,
                COUNT(CASE WHEN pa.status = 'COMPLETED' THEN 1 END) AS completedAllocations
             FROM users u
             LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
             LEFT JOIN project_allocations pa ON pa.faculty_id = u.id ${cleanBatch ? "AND pa.batch = ?" : ""}
             WHERE u.role = 'FACULTY' AND u.account_status = 'ACTIVE'
             GROUP BY u.id, u.name, u.email, fp.designation, fp.max_supervision_limit
             ORDER BY activeAllocations DESC, u.name ASC`,
            cleanBatch ? [cleanBatch] : []
        ),
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status IN ('PENDING_REVIEW', 'UNDER_DISCUSSION') THEN 1 ELSE 0 END) AS openCount,
                SUM(CASE WHEN status = 'PENDING_REVIEW' THEN 1 ELSE 0 END) AS pendingReview,
                SUM(CASE WHEN status = 'UNDER_DISCUSSION' THEN 1 ELSE 0 END) AS underDiscussion,
                SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
                SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected
             FROM student_concerns`
        ),
        db.execute(
            `SELECT category, COUNT(*) AS count
             FROM student_concerns
             GROUP BY category
             ORDER BY count DESC`
        ),
        db.execute(
            `SELECT DISTINCT batch FROM student_profiles WHERE batch IS NOT NULL AND batch <> ''
             UNION
             SELECT DISTINCT batch FROM project_allocations WHERE batch IS NOT NULL AND batch <> ''
             ORDER BY batch DESC`
        ),
        db.execute(
            `SELECT
                pa.id,
                pa.allocation_code,
                pa.target_type,
                pa.allocation_type,
                pa.status,
                pa.progress_percent,
                pa.batch,
                DATE_FORMAT(pa.assigned_date, '%Y-%m-%d') AS assigned_date,
                pi.title AS project_title,
                f.name AS faculty_name,
                COALESCE(t.team_name, s.name) AS target_name
             FROM project_allocations pa
             JOIN project_ideas pi ON pi.id = pa.project_id
             LEFT JOIN users f ON f.id = pa.faculty_id
             LEFT JOIN teams t ON t.id = pa.team_id
             LEFT JOIN users s ON s.id = pa.student_id
             WHERE 1 = 1 ${batchWhereAlloc}
             ORDER BY pa.created_at DESC, pa.id DESC
             LIMIT 8`,
            batchParamsAlloc
        ),
        getSystemSettings()
    ]);

    const totalStudents = Number(studentCounts[0]?.total || 0);
    const activeAllocCount =
        Number(allocationCounts[0]?.assigned || 0) +
        Number(allocationCounts[0]?.inProgress || 0) +
        Number(allocationCounts[0]?.completed || 0);

    return {
        filters: {
            batch: cleanBatch || null,
            availableBatches: batchRows.map((b) => b.batch)
        },
        settings,
        kpis: {
            students: {
                total: totalStudents,
                active: Number(studentCounts[0]?.active || 0),
                pending: Number(studentCounts[0]?.pending || 0)
            },
            faculty: {
                total: Number(facultyCounts[0]?.total || 0),
                active: Number(facultyCounts[0]?.active || 0)
            },
            alumni: {
                total: Number(alumniCounts[0]?.total || 0),
                notInvited: Number(alumniCounts[0]?.notInvited || 0),
                invitationSent: Number(alumniCounts[0]?.invitationSent || 0),
                linkOpened: Number(alumniCounts[0]?.linkOpened || 0),
                ideaSubmitted: Number(alumniCounts[0]?.ideaSubmitted || 0)
            },
            projects: {
                total: Number(projectCounts[0]?.total || 0),
                approved: Number(projectCounts[0]?.approved || 0),
                pendingReview: Number(projectCounts[0]?.pendingReview || 0),
                rejected: Number(projectCounts[0]?.rejected || 0),
                available: Number(projectCounts[0]?.available || 0)
            },
            allocations: {
                total: Number(allocationCounts[0]?.total || 0),
                pendingApproval: Number(allocationCounts[0]?.pendingApproval || 0),
                assigned: Number(allocationCounts[0]?.assigned || 0),
                inProgress: Number(allocationCounts[0]?.inProgress || 0),
                changed: Number(allocationCounts[0]?.changed || 0),
                completed: Number(allocationCounts[0]?.completed || 0),
                avgProgress: Number(allocationCounts[0]?.avgProgress || 0),
                activeCount: activeAllocCount
            },
            concerns: {
                total: Number(concernCounts[0]?.total || 0),
                openCount: Number(concernCounts[0]?.openCount || 0),
                pendingReview: Number(concernCounts[0]?.pendingReview || 0),
                underDiscussion: Number(concernCounts[0]?.underDiscussion || 0),
                approved: Number(concernCounts[0]?.approved || 0),
                rejected: Number(concernCounts[0]?.rejected || 0)
            }
        },
        breakdowns: {
            allocationByType: allocationByType.map((r) => ({
                type: r.type,
                count: Number(r.count)
            })),
            projectsByDomain: projectsByDomain.map((r) => ({
                domain: r.domain,
                count: Number(r.count)
            })),
            concernsByCategory: concernsByCategory.map((r) => ({
                category: r.category,
                count: Number(r.count)
            })),
            facultyLoad: facultyLoad.map((f) => {
                const active = Number(f.activeAllocations || 0);
                const max = Number(f.maxLimit || 10);
                return {
                    id: f.id,
                    name: f.name,
                    email: f.email,
                    designation: f.designation,
                    maxLimit: max,
                    activeAllocations: active,
                    completedAllocations: Number(f.completedAllocations || 0),
                    utilizationPercent: max > 0 ? Math.min(Math.round((active / max) * 100), 100) : 0
                };
            })
        },
        recentAllocations
    };
};

/**
 * Compute Faculty-specific supervision analytics.
 */
export const getFacultyDashboardAnalytics = async (facultyUserId) => {
    const [
        [profileRows],
        [allocRows],
        [guidedRows],
        [concernRows],
        [pendingConcernRows],
        [myIdeasRows],
        [recentAllocations]
    ] = await Promise.all([
        db.execute(
            `SELECT
                u.id,
                u.name,
                u.email,
                COALESCE(fp.designation, 'Faculty') AS designation,
                COALESCE(fp.room_no, '') AS room_no,
                COALESCE(fp.max_supervision_limit, 10) AS max_supervision_limit
             FROM users u
             LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
             WHERE u.id = ?
             LIMIT 1`,
            [facultyUserId]
        ),
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'PENDING_APPROVAL' THEN 1 ELSE 0 END) AS pendingApproval,
                SUM(CASE WHEN status = 'ASSIGNED' THEN 1 ELSE 0 END) AS assigned,
                SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgress,
                SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
                SUM(
                    CASE WHEN YEAR(created_at) = YEAR(CURDATE())
                              AND MONTH(created_at) = MONTH(CURDATE())
                    THEN 1 ELSE 0 END
                ) AS addedThisMonth,
                MAX(batch) AS primaryBatch,
                ROUND(AVG(progress_percent), 1) AS avgProgress
             FROM project_allocations
             WHERE faculty_id = ?`,
            [facultyUserId]
        ),
        db.execute(
            `SELECT COUNT(DISTINCT guided_student_id) AS studentsGuided
             FROM (
                 SELECT pa.student_id AS guided_student_id
                 FROM project_allocations pa
                 WHERE pa.faculty_id = ?
                   AND pa.target_type = 'STUDENT'
                   AND pa.student_id IS NOT NULL
                   AND pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
                 UNION
                 SELECT tm.student_id AS guided_student_id
                 FROM project_allocations pa
                 INNER JOIN team_members tm ON tm.team_id = pa.team_id
                 WHERE pa.faculty_id = ?
                   AND pa.target_type = 'TEAM'
                   AND pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
             ) guided`,
            [facultyUserId, facultyUserId]
        ),
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status IN ('PENDING_REVIEW', 'UNDER_DISCUSSION') THEN 1 ELSE 0 END) AS openCount
             FROM student_concerns
             WHERE faculty_id = ?`,
            [facultyUserId]
        ),
        db.execute(
            `SELECT
                sc.id,
                sc.category,
                sc.reason_summary AS reasonSummary,
                sc.status,
                sc.submitted_at AS submittedAt,
                stu.name AS studentName
             FROM student_concerns sc
             INNER JOIN users stu ON stu.id = sc.student_id
             WHERE sc.faculty_id = ?
               AND sc.status IN ('PENDING_REVIEW', 'UNDER_DISCUSSION')
             ORDER BY sc.submitted_at DESC, sc.id DESC
             LIMIT 6`,
            [facultyUserId]
        ),
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN approval_status = 'APPROVED' THEN 1 ELSE 0 END) AS approved
             FROM project_ideas
             WHERE faculty_id = ? AND deleted_at IS NULL`,
            [facultyUserId]
        ),
        db.execute(
            `SELECT
                pa.id,
                pa.allocation_code,
                pa.target_type,
                pa.status,
                pa.progress_percent,
                pa.batch,
                DATE_FORMAT(pa.assigned_date, '%Y-%m-%d') AS assigned_date,
                pi.title AS project_title,
                COALESCE(t.team_name, s.name) AS target_name
             FROM project_allocations pa
             JOIN project_ideas pi ON pi.id = pa.project_id
             LEFT JOIN teams t ON t.id = pa.team_id
             LEFT JOIN users s ON s.id = pa.student_id
             WHERE pa.faculty_id = ?
             ORDER BY pa.created_at DESC, pa.id DESC
             LIMIT 24`,
            [facultyUserId]
        )
    ]);

    const activeCount =
        Number(allocRows[0]?.pendingApproval || 0) +
        Number(allocRows[0]?.assigned || 0) +
        Number(allocRows[0]?.inProgress || 0);
    const maxLimit = Number(profileRows[0]?.max_supervision_limit || 10);

    return {
        faculty: {
            ...(profileRows[0] || {}),
            max_supervision_limit: maxLimit,
            activeSupervisions: activeCount,
            utilizationPercent: maxLimit > 0 ? Math.min(Math.round((activeCount / maxLimit) * 100), 100) : 0
        },
        kpis: {
            totalAllocations: Number(allocRows[0]?.total || 0),
            pendingApproval: Number(allocRows[0]?.pendingApproval || 0),
            assigned: Number(allocRows[0]?.assigned || 0),
            inProgress: Number(allocRows[0]?.inProgress || 0),
            completed: Number(allocRows[0]?.completed || 0),
            addedThisMonth: Number(allocRows[0]?.addedThisMonth || 0),
            primaryBatch: allocRows[0]?.primaryBatch || "2025-27",
            studentsGuided: Number(guidedRows[0]?.studentsGuided || 0),
            avgProgress: Number(allocRows[0]?.avgProgress || 0),
            openConcerns: Number(concernRows[0]?.openCount || 0),
            totalConcerns: Number(concernRows[0]?.total || 0),
            submittedIdeas: Number(myIdeasRows[0]?.total || 0),
            approvedIdeas: Number(myIdeasRows[0]?.approved || 0)
        },
        recentAllocations,
        pendingConcernsList: pendingConcernRows
    };
};

/**
 * Generate a multi-sheet Department Analytics & Allocations Excel workbook.
 */
export const exportDepartmentReportExcel = async ({ batch = "" } = {}) => {
    const analytics = await getAdminDashboardAnalytics({ batch });
    const cleanBatch = batch ? String(batch).trim() : "";
    const batchWhere = cleanBatch ? " WHERE pa.batch = ?" : "";
    const batchParams = cleanBatch ? [cleanBatch] : [];

    const [allocations] = await db.execute(
        `SELECT
            pa.allocation_code,
            pi.project_code,
            pi.title AS project_title,
            pa.target_type,
            COALESCE(t.team_name, s.name) AS target_name,
            f.name AS faculty_name,
            pa.allocation_type,
            pa.status,
            pa.progress_percent,
            pa.batch,
            DATE_FORMAT(pa.assigned_date, '%Y-%m-%d') AS assigned_date,
            DATE_FORMAT(pa.deadline_date, '%Y-%m-%d') AS deadline_date
         FROM project_allocations pa
         JOIN project_ideas pi ON pi.id = pa.project_id
         LEFT JOIN users f ON f.id = pa.faculty_id
         LEFT JOIN teams t ON t.id = pa.team_id
         LEFT JOIN users s ON s.id = pa.student_id
         ${batchWhere}
         ORDER BY pa.created_at DESC`,
        batchParams
    );

    const [concerns] = await db.execute(
        `SELECT
            sc.id,
            s.name AS student_name,
            f.name AS faculty_name,
            pi.title AS project_title,
            sc.category,
            sc.reason_summary,
            sc.status,
            DATE_FORMAT(sc.submitted_at, '%Y-%m-%d %H:%i') AS submitted_at
         FROM student_concerns sc
         JOIN users s ON s.id = sc.student_id
         LEFT JOIN users f ON f.id = sc.faculty_id
         JOIN project_allocations pa ON pa.id = sc.allocation_id
         JOIN project_ideas pi ON pi.id = pa.project_id
         ORDER BY sc.submitted_at DESC`
    );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Project Allocation System — MCA Department";
    workbook.created = new Date();

    // Sheet 1: Department Summary
    const summarySheet = workbook.addWorksheet("Department Summary");
    summarySheet.columns = [
        { header: "Metric", key: "metric", width: 34 },
        { header: "Value", key: "value", width: 28 }
    ];
    summarySheet.getRow(1).font = { bold: true };

    summarySheet.addRows([
        { metric: "Department", value: analytics.settings.department_name },
        { metric: "Academic Year", value: analytics.settings.academic_year },
        { metric: "Project Coordinator", value: analytics.settings.project_coordinator },
        { metric: "Batch Filter", value: cleanBatch || "All Batches" },
        { metric: "Total Students (Active / Total)", value: `${analytics.kpis.students.active} / ${analytics.kpis.students.total}` },
        { metric: "Total Faculty (Active / Total)", value: `${analytics.kpis.faculty.active} / ${analytics.kpis.faculty.total}` },
        { metric: "Total Alumni", value: analytics.kpis.alumni.total },
        { metric: "Project Ideas (Approved / Total)", value: `${analytics.kpis.projects.approved} / ${analytics.kpis.projects.total}` },
        { metric: "Total Allocations", value: analytics.kpis.allocations.total },
        { metric: "Completed Allocations", value: analytics.kpis.allocations.completed },
        { metric: "Average Milestone Progress (%)", value: analytics.kpis.allocations.avgProgress },
        { metric: "Open Student Concerns", value: analytics.kpis.concerns.openCount }
    ]);

    // Sheet 2: Allocations
    const allocSheet = workbook.addWorksheet("Allocations");
    allocSheet.columns = [
        { header: "Allocation Code", key: "allocation_code", width: 18 },
        { header: "Project Code", key: "project_code", width: 16 },
        { header: "Project Title", key: "project_title", width: 34 },
        { header: "Target Type", key: "target_type", width: 14 },
        { header: "Student / Team", key: "target_name", width: 24 },
        { header: "Faculty", key: "faculty_name", width: 24 },
        { header: "Allocation Type", key: "allocation_type", width: 20 },
        { header: "Status", key: "status", width: 18 },
        { header: "Progress %", key: "progress_percent", width: 12 },
        { header: "Batch", key: "batch", width: 12 },
        { header: "Assigned Date", key: "assigned_date", width: 14 },
        { header: "Deadline", key: "deadline_date", width: 14 }
    ];
    allocSheet.getRow(1).font = { bold: true };
    allocSheet.addRows(
        allocations.map((row) => ({
            ...row,
            faculty_name: row.faculty_name || "No faculty assigned"
        }))
    );

    // Sheet 3: Faculty Load
    const facultySheet = workbook.addWorksheet("Faculty Supervision Load");
    facultySheet.columns = [
        { header: "Faculty Name", key: "name", width: 26 },
        { header: "Email", key: "email", width: 30 },
        { header: "Designation", key: "designation", width: 22 },
        { header: "Active Allocations", key: "activeAllocations", width: 18 },
        { header: "Completed Allocations", key: "completedAllocations", width: 20 },
        { header: "Max Limit", key: "maxLimit", width: 14 },
        { header: "Utilization %", key: "utilizationPercent", width: 14 }
    ];
    facultySheet.getRow(1).font = { bold: true };
    facultySheet.addRows(analytics.breakdowns.facultyLoad);

    // Sheet 4: Student Concerns
    const concernsSheet = workbook.addWorksheet("Student Concerns");
    concernsSheet.columns = [
        { header: "ID", key: "id", width: 10 },
        { header: "Student", key: "student_name", width: 24 },
        { header: "Faculty", key: "faculty_name", width: 24 },
        { header: "Project", key: "project_title", width: 30 },
        { header: "Category", key: "category", width: 20 },
        { header: "Summary", key: "reason_summary", width: 36 },
        { header: "Status", key: "status", width: 18 },
        { header: "Submitted At", key: "submitted_at", width: 18 }
    ];
    concernsSheet.getRow(1).font = { bold: true };
    concernsSheet.addRows(
        concerns.map((row) => ({
            ...row,
            faculty_name: row.faculty_name || "No faculty assigned"
        }))
    );

    return workbook;
};

