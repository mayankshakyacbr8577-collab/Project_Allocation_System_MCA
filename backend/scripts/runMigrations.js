import "../config/env.js";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";
import {
    buildMilestoneSeedRows,
    computeAllocationProgress,
    MILESTONE_STAGES
} from "../utils/allocationHelper.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const runMigrations = async () => {
    const dbName = process.env.DB_NAME || "projectallocationDB";
    const useSsl =
        process.env.DB_SSL === "true" ||
        (process.env.DB_HOST &&
            process.env.DB_HOST !== "localhost" &&
            process.env.DB_HOST !== "127.0.0.1");

    let connection;
    try {
        connection = await mysql.createConnection({
            host: process.env.DB_HOST,
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            port: Number(process.env.DB_PORT) || 3306,
            ssl: useSsl ? { minVersion: "TLSv1.2", rejectUnauthorized: true } : undefined,
            multipleStatements: true
        });

        await connection.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
        await connection.query(`USE \`${dbName}\``);

        const sqlPath = path.resolve(__dirname, "../db/migrations/001_init_schema.sql");
        const sql = await fs.readFile(sqlPath, "utf8");

        await connection.query(sql);

        const [membershipIndex] = await connection.query(
            `SELECT 1 FROM information_schema.statistics
             WHERE table_schema = ? AND table_name = 'team_members' AND index_name = 'uq_team_members_student' LIMIT 1`,
            [dbName]
        );
        if (!membershipIndex.length) {
            const [duplicates] = await connection.query(
                `SELECT student_id FROM team_members GROUP BY student_id HAVING COUNT(*) > 1 LIMIT 1`
            );
            if (duplicates.length) {
                throw new Error("Cannot enforce one team per student: team_members contains duplicate student memberships. Resolve duplicates and rerun migrations.");
            }
            const migrationPath = path.resolve(__dirname, "../db/migrations/002_one_team_per_student.sql");
            await connection.query(await fs.readFile(migrationPath, "utf8"));
        }

        const [alumniExpiryCol] = await connection.query(
            `SELECT 1 FROM information_schema.columns
             WHERE table_schema = ? AND table_name = 'alumni' AND column_name = 'invite_expires_at' LIMIT 1`,
            [dbName]
        );
        if (!alumniExpiryCol.length) {
            await connection.query(
                `ALTER TABLE alumni ADD COLUMN invite_expires_at DATETIME NULL AFTER invite_token`
            );
        }

        const [difficultyCol] = await connection.query(
            `SELECT COLUMN_TYPE AS columnType
             FROM information_schema.columns
             WHERE table_schema = ? AND table_name = 'project_ideas' AND column_name = 'difficulty' LIMIT 1`,
            [dbName]
        );
        if (difficultyCol.length && !String(difficultyCol[0].columnType || "").includes("EASY")) {
            await connection.query(
                `ALTER TABLE project_ideas MODIFY COLUMN difficulty ENUM('EASY', 'INTERMEDIATE', 'ADVANCED') NOT NULL DEFAULT 'INTERMEDIATE'`
            );
        }

        const [allocFacultyCol] = await connection.query(
            `SELECT IS_NULLABLE AS isNullable
             FROM information_schema.columns
             WHERE table_schema = ? AND table_name = 'project_allocations' AND column_name = 'faculty_id' LIMIT 1`,
            [dbName]
        );
        const [concernFacultyCol] = await connection.query(
            `SELECT IS_NULLABLE AS isNullable
             FROM information_schema.columns
             WHERE table_schema = ? AND table_name = 'student_concerns' AND column_name = 'faculty_id' LIMIT 1`,
            [dbName]
        );
        if (
            allocFacultyCol[0]?.isNullable === "NO" ||
            concernFacultyCol[0]?.isNullable === "NO"
        ) {
            const nullableMigrationPath = path.resolve(
                __dirname,
                "../db/migrations/003_nullable_faculty.sql"
            );
            await connection.query(await fs.readFile(nullableMigrationPath, "utf8"));
        }

        const [legacyMilestones] = await connection.query(
            `SELECT DISTINCT allocation_id
             FROM allocation_milestones
             WHERE title IN ('Requirements & research', 'System design review', 'Prototype demonstration', 'Final evaluation')`
        );
        if (legacyMilestones.length > 0) {
            const allocIds = legacyMilestones.map((r) => r.allocation_id);
            const placeholders = allocIds.map(() => "?").join(",");
            const [allocRows] = await connection.query(
                `SELECT id, status, assigned_date, deadline_date
                 FROM project_allocations
                 WHERE id IN (${placeholders})`,
                allocIds
            );
            for (const alloc of allocRows) {
                const [existing] = await connection.query(
                    `SELECT stage_order, status, DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date, DATE_FORMAT(completed_at, '%Y-%m-%d') AS completed_at
                     FROM allocation_milestones
                     WHERE allocation_id = ?
                     ORDER BY stage_order ASC`,
                    [alloc.id]
                );
                const seeded = buildMilestoneSeedRows({
                    assignedDate: alloc.assigned_date,
                    deadlineDate: alloc.deadline_date,
                    pendingApproval: alloc.status === "PENDING_APPROVAL"
                });
                const stage1 = existing.find((m) => m.stage_order === 1);
                const stage2 = existing.find((m) => m.stage_order === 2);
                const updatedRows = seeded.map((stage) => {
                    if (stage.stageOrder === 1 && stage1) {
                        return {
                            ...stage,
                            status: stage1.status,
                            dueDate: stage1.due_date || stage.dueDate,
                            completedAt: stage1.completed_at || stage.completedAt
                        };
                    }
                    if (stage.stageOrder === 2 && stage2) {
                        return {
                            ...stage,
                            dueDate: stage2.due_date || stage.dueDate
                        };
                    }
                    return stage;
                });

                await connection.query(
                    `DELETE FROM allocation_milestones WHERE allocation_id = ?`,
                    [alloc.id]
                );
                const valPlaceholders = updatedRows.map(() => "(?, ?, ?, ?, ?, ?)").join(", ");
                const valParams = updatedRows.flatMap((m) => [
                    alloc.id,
                    m.stageOrder,
                    m.title,
                    m.dueDate,
                    m.completedAt,
                    m.status
                ]);
                await connection.query(
                    `INSERT INTO allocation_milestones
                        (allocation_id, stage_order, title, due_date, completed_at, status)
                     VALUES ${valPlaceholders}`,
                    valParams
                );

                const { progressPercent, nextStatus } = computeAllocationProgress(
                    updatedRows.map((m) => ({ status: m.status })),
                    alloc.status
                );
                await connection.query(
                    `UPDATE project_allocations SET progress_percent = ?, status = ? WHERE id = ?`,
                    [progressPercent, nextStatus, alloc.id]
                );
            }
            console.log(`Upgraded ${allocRows.length} allocation(s) to ${MILESTONE_STAGES.length}-stage milestone schedule.`);
        }

        const studentTeamsMigrationPath = path.resolve(
            __dirname,
            "../db/migrations/004_student_teams_and_ideas.sql"
        );
        await connection.query(await fs.readFile(studentTeamsMigrationPath, "utf8"));

        const [teamNameIndex] = await connection.query(
            `SELECT 1 FROM information_schema.statistics
             WHERE table_schema = ? AND table_name = 'teams' AND index_name = 'uq_teams_name' LIMIT 1`,
            [dbName]
        );
        if (!teamNameIndex.length) {
            const [dupNames] = await connection.query(
                `SELECT team_name FROM teams GROUP BY team_name HAVING COUNT(*) > 1 LIMIT 1`
            );
            if (!dupNames.length) {
                await connection.query(
                    `ALTER TABLE teams ADD UNIQUE KEY uq_teams_name (team_name)`
                );
            }
        }

        const [inviteExpiryCol] = await connection.query(
            `SELECT 1 FROM information_schema.columns
             WHERE table_schema = ? AND table_name = 'system_settings' AND column_name = 'team_invitation_expiry_hours' LIMIT 1`,
            [dbName]
        );
        if (!inviteExpiryCol.length) {
            await connection.query(
                `ALTER TABLE system_settings ADD COLUMN team_invitation_expiry_hours INT NOT NULL DEFAULT 72 AFTER max_team_size`
            );
        }

        // Extend project_ideas for direct student submissions visible in Browse Projects
        const [contribCol] = await connection.query(
            `SELECT COLUMN_TYPE AS columnType
             FROM information_schema.columns
             WHERE table_schema = ? AND table_name = 'project_ideas' AND column_name = 'contributor_type' LIMIT 1`,
            [dbName]
        );
        if (contribCol.length && !String(contribCol[0].columnType || "").includes("STUDENT")) {
            await connection.query(
                `ALTER TABLE project_ideas MODIFY COLUMN contributor_type ENUM('ALUMNI', 'FACULTY', 'ADMIN', 'STUDENT') NOT NULL`
            );
        }

        const addColumnIfMissing = async (tableName, columnName, ddl) => {
            const [cols] = await connection.query(
                `SELECT 1 FROM information_schema.columns
                 WHERE table_schema = ? AND table_name = ? AND column_name = ? LIMIT 1`,
                [dbName, tableName, columnName]
            );
            if (!cols.length) {
                await connection.query(`ALTER TABLE ${tableName} ADD COLUMN ${ddl}`);
            }
        };

        const addFkIfMissing = async (tableName, constraintName, ddl) => {
            const [fks] = await connection.query(
                `SELECT 1 FROM information_schema.table_constraints
                 WHERE table_schema = ? AND table_name = ? AND constraint_name = ? LIMIT 1`,
                [dbName, tableName, constraintName]
            );
            if (!fks.length) {
                await connection.query(`ALTER TABLE ${tableName} ADD CONSTRAINT ${constraintName} ${ddl}`);
            }
        };

        await addColumnIfMissing("project_ideas", "student_id", "student_id BIGINT NULL AFTER faculty_id");
        await addColumnIfMissing("project_ideas", "problem_statement", "problem_statement TEXT NULL AFTER description");
        await addColumnIfMissing("project_ideas", "proposed_solution", "proposed_solution TEXT NULL AFTER problem_statement");
        await addColumnIfMissing("project_ideas", "expected_outcome", "expected_outcome TEXT NULL AFTER proposed_solution");
        await addColumnIfMissing("project_ideas", "deleted_at", "deleted_at DATETIME NULL");
        await addColumnIfMissing("project_ideas", "deleted_by_user_id", "deleted_by_user_id BIGINT NULL AFTER deleted_at");
        await addColumnIfMissing("student_project_ideas", "project_id", "project_id BIGINT NULL AFTER student_id");
        await addColumnIfMissing("student_project_ideas", "category_id", "category_id INT NULL AFTER project_id");
        await addColumnIfMissing("student_project_ideas", "sdg_id", "sdg_id INT NULL AFTER category_id");
        await addColumnIfMissing("student_project_ideas", "domain_id", "domain_id INT NULL AFTER sdg_id");
        for (const colName of ["category_id", "sdg_id", "domain_id"]) {
            const [colInfo] = await connection.query(
                `SELECT DATA_TYPE AS dataType
                 FROM information_schema.columns
                 WHERE table_schema = ? AND table_name = 'student_project_ideas' AND column_name = ? LIMIT 1`,
                [dbName, colName]
            );
            if (colInfo[0] && String(colInfo[0].dataType).toLowerCase() !== "int") {
                await connection.query(
                    `ALTER TABLE student_project_ideas MODIFY COLUMN ${colName} INT NULL`
                );
            }
        }
        await addColumnIfMissing(
            "student_project_ideas",
            "difficulty",
            "difficulty ENUM('EASY', 'INTERMEDIATE', 'ADVANCED') NOT NULL DEFAULT 'INTERMEDIATE' AFTER domain_id"
        );

        await addFkIfMissing(
            "project_ideas",
            "fk_pi_student",
            "FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE SET NULL"
        );
        await addFkIfMissing(
            "project_ideas",
            "fk_pi_deleted_by",
            "FOREIGN KEY (deleted_by_user_id) REFERENCES users(id) ON DELETE SET NULL"
        );
        await addFkIfMissing(
            "student_project_ideas",
            "fk_spi_project",
            "FOREIGN KEY (project_id) REFERENCES project_ideas(id) ON DELETE SET NULL"
        );
        await addFkIfMissing(
            "student_project_ideas",
            "fk_spi_category",
            "FOREIGN KEY (category_id) REFERENCES lookup_tags(id) ON DELETE SET NULL"
        );
        await addFkIfMissing(
            "student_project_ideas",
            "fk_spi_sdg",
            "FOREIGN KEY (sdg_id) REFERENCES lookup_tags(id) ON DELETE SET NULL"
        );
        await addFkIfMissing(
            "student_project_ideas",
            "fk_spi_domain",
            "FOREIGN KEY (domain_id) REFERENCES lookup_tags(id) ON DELETE SET NULL"
        );

        // Backfill any pre-existing active student_project_ideas rows into project_ideas so they appear in Browse Projects
        const [unlinkedIdeas] = await connection.query(
            `SELECT id, idea_code, student_id, title, description, problem_statement, proposed_solution, technology_stack, expected_outcome, created_at
             FROM student_project_ideas
             WHERE deleted_at IS NULL AND project_id IS NULL`
        );
        for (const idea of unlinkedIdeas) {
            const [existingProj] = await connection.query(
                `SELECT id FROM project_ideas WHERE project_code = ? LIMIT 1`,
                [idea.idea_code]
            );
            let linkedProjectId = existingProj[0]?.id || null;
            if (!linkedProjectId) {
                const [ins] = await connection.query(
                    `INSERT INTO project_ideas
                        (project_code, title, description, problem_statement, proposed_solution, expected_outcome,
                         contributor_type, student_id, difficulty, approval_status, availability_status, allow_multiple_teams, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, 'STUDENT', ?, 'INTERMEDIATE', 'APPROVED', 'AVAILABLE', FALSE, ?)`,
                    [
                        idea.idea_code,
                        idea.title,
                        idea.description,
                        idea.problem_statement,
                        idea.proposed_solution,
                        idea.expected_outcome,
                        idea.student_id,
                        idea.created_at
                    ]
                );
                linkedProjectId = ins.insertId;
            }
            const tags = String(idea.technology_stack || "")
                .split(",")
                .map((t) => t.trim().slice(0, 50))
                .filter(Boolean)
                .slice(0, 15);
            for (const tag of [...new Set(tags)]) {
                await connection.query(
                    `INSERT IGNORE INTO project_tech_tags (project_id, tech_name) VALUES (?, ?)`,
                    [linkedProjectId, tag]
                );
            }
            await connection.query(
                `UPDATE student_project_ideas SET project_id = ? WHERE id = ?`,
                [linkedProjectId, idea.id]
            );
        }

        const [tables] = await connection.query("SHOW TABLES");
        const tableNames = tables.map((row) => Object.values(row)[0]);
        console.log(`Migration succeeded on '${dbName}'. Tables (${tableNames.length}):`);
        console.log(tableNames.join(", "));
    } catch (error) {
        console.error("Migration failed:", error.message);
        process.exitCode = 1;
    } finally {
        if (connection) await connection.end();
    }
};

runMigrations();
