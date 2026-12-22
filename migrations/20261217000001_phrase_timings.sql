-- Per-word and per-chunk audio spans for the build-up feature: {"words": [...], "chunks": [...], "estimated": bool}.
-- Null for phrases saved before word timings existed.
alter table public.phrases add column timings jsonb;
