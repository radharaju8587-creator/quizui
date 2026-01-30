-- PostgreSQL schema for QuizUi application
-- Run with: psql -h <host> -U <user> -d <db> -f db/schema.sql

-- Competitions table (stores competition IDs like 'ZDAR-XXXX')
CREATE TABLE IF NOT EXISTS competitions (
  id TEXT PRIMARY KEY,
  title TEXT,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Teams belonging to a competition
CREATE TABLE IF NOT EXISTS teams (
  id BIGSERIAL PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE (competition_id, name)
);

-- Participants (players)
CREATE TABLE IF NOT EXISTS participants (
  id BIGSERIAL PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  team_id BIGINT REFERENCES teams(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Categories for questions
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  title TEXT,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Questions for a competition
CREATE TABLE IF NOT EXISTS questions (
  id BIGSERIAL PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  image_url TEXT,
  position INT DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Options for each question (A-D)
CREATE TABLE IF NOT EXISTS options (
  id BIGSERIAL PRIMARY KEY,
  question_id BIGINT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  label CHAR(1) NOT NULL,
  text TEXT NOT NULL,
  is_correct BOOLEAN DEFAULT FALSE,
  UNIQUE (question_id, label)
);

-- Submissions / answers from participants
CREATE TABLE IF NOT EXISTS submissions (
  id BIGSERIAL PRIMARY KEY,
  participant_id BIGINT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  question_id BIGINT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_id BIGINT REFERENCES options(id),
  remaining_seconds INT,
  submitted_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE (participant_id, question_id)
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_participants_competition ON participants(competition_id);
CREATE INDEX IF NOT EXISTS idx_submissions_question ON submissions(question_id);

-- Optional: Admin users table (simple)
CREATE TABLE IF NOT EXISTS admins (
  id BIGSERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Optional: store uploads metadata
CREATE TABLE IF NOT EXISTS uploads (
  id BIGSERIAL PRIMARY KEY,
  filename TEXT,
  uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  uploader TEXT
);


GRANT USAGE ON SCHEMA public TO "GamesvcUser";
-- If you want all tables in schema:
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO "GamesvcUser";
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO "GamesvcUser";