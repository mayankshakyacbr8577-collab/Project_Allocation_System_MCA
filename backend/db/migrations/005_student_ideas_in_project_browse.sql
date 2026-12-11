-- Bridge student_project_ideas into project_ideas so submitted student ideas appear in Browse Projects.
-- Statements are executed idempotently by backend/scripts/runMigrations.js via information_schema checks.
ALTER TABLE project_ideas
    MODIFY COLUMN contributor_type ENUM('ALUMNI', 'FACULTY', 'ADMIN', 'STUDENT') NOT NULL;
