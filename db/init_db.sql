-- Safe drop script for the `quizui` database
-- Usage: run as a superuser (e.g. postgres):
-- psql -U postgres -f db/drop_db.sql

\echo 'Terminating connections to quizui (if any)'
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = 'quizui'
  AND pid <> pg_backend_pid();

\echo 'Dropping database quizui (if exists)'
DROP DATABASE IF EXISTS quizui;

\echo 'Note: role "GamesvcUser" will not be dropped by default.'
-- To also drop the role, uncomment the following line and run as superuser:
-- DROP ROLE IF EXISTS "GamesvcUser";

\echo 'Done. Dropping database quizui (if exists)'
-- db/init_db.sql
-- Create database and user for QuizUi application (idempotent)
-- This script uses psql meta-commands; run with psql as a superuser (e.g. postgres):
-- psql -U postgres -f db/init_db.sql

-- Create role if it does not exist
SELECT 'CREATE ROLE "GamesvcUser" WITH LOGIN PASSWORD ''GamePwd'';' 
	WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'GamesvcUser');
\gexec

-- Create database if it does not exist (CREATE DATABASE cannot run inside a transaction,
-- so we generate the SQL and execute it with \gexec)
SELECT 'CREATE DATABASE quizui OWNER "GamesvcUser";' 
	WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'quizui');
\gexec

-- Grant privileges (safe to run even if the DB already exists)
GRANT ALL PRIVILEGES ON DATABASE quizui TO "GamesvcUser";

-- Connect to the new database and create the schema
\connect quizui
\echo 'Loading schema.sql into quizui'
\i schema.sql

\echo 'Database and schema setup complete.'
