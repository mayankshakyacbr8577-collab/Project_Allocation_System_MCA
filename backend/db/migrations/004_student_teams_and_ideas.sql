-- Student Team Invitations & Independent Student Project Ideas

CREATE TABLE IF NOT EXISTS team_invitations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    team_id BIGINT NOT NULL,
    invited_by_user_id BIGINT NOT NULL,
    invited_student_id BIGINT NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    status ENUM('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    expires_at DATETIME NOT NULL,
    responded_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ti_team_status (team_id, status),
    INDEX idx_ti_student_status (invited_student_id, status, expires_at),
    CONSTRAINT fk_ti_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT fk_ti_inviter FOREIGN KEY (invited_by_user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ti_invitee FOREIGN KEY (invited_student_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS student_project_ideas (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    idea_code VARCHAR(32) NOT NULL UNIQUE,
    student_id BIGINT NOT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    problem_statement TEXT NOT NULL,
    proposed_solution TEXT NOT NULL,
    technology_stack VARCHAR(500) NOT NULL,
    expected_outcome TEXT NOT NULL,
    deleted_at DATETIME NULL,
    deleted_by_user_id BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_spi_student_active (student_id, deleted_at, created_at),
    INDEX idx_spi_active_created (deleted_at, created_at),
    CONSTRAINT fk_spi_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_spi_deleted_by FOREIGN KEY (deleted_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
