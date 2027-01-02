-- Lu Burguers — Permissões explícitas para o backend BFF (service_role)
-- Execute APOS 001_initial_schema.sql quando `REVOKE ALL ... FROM anon, authenticated, PUBLIC`
-- tiver removido privilégios herdados no schema `public`.
-- `anon`, `authenticated` e `PUBLIC` permanecem com acesso totalmente negado (Zero-Trust BFF).

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;
