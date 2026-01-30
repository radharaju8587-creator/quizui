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

\echo 'Done.'
