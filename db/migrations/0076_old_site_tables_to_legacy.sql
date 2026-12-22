-- Unit 346. The old site's tables leave this database.
--
-- The owner, 2026-12-21: 옛 테이블하고 파일 백업만 해두고 legacy로 옮겨버려. v1.0
-- removed every page, API and job that read them, so what is left here is 23 tables
-- nothing opens.
--
-- THE ROWS ARE NOT IN THIS FILE'S HANDS. On the running instance they were copied
-- to data/legacy/old_site.sqlite before this ran, with the uploads they name beside
-- it, and the migrate takes its own backup of the whole database first. On a fresh
-- install the tables are empty, because db/schema.sql is frozen and still creates
-- them.
--
-- chips.legacy_run_id goes with them. It said which old run a flow was converted
-- from, so that a second conversion would skip it, and there is no table left to
-- convert. The pairs are in the legacy file as flow_of_run.
--
-- weekly_schedule_settings STAYS. It was the old queue's settings row, and the
-- exposure estimate reads its dwell numbers.
DROP INDEX chips_legacy_run;
ALTER TABLE chips DROP COLUMN legacy_run_id;

DROP TABLE chip_layout_placement_instances;
DROP TABLE chip_layout_exposure_jobs;
DROP TABLE chip_layout_chips;
DROP TABLE chip_layout_pattern_slots;
DROP TABLE chip_layout_pattern_snapshots;
DROP TABLE chip_layout_jobs;
DROP TABLE layout_submissions;
DROP TABLE weekly_queue_week_users;
DROP TABLE weekly_queue_weeks;
DROP TABLE equipment_users;
DROP TABLE ebeam_currents;
DROP TABLE resist_reference_doses;

DROP TABLE chip_run_photos;
DROP TABLE photo_index_conflicts;
DROP TABLE photos;
DROP TABLE pipeline_stage_instances;
DROP TABLE recipe_entries;
DROP TABLE recipe_definitions;
DROP TABLE recipe_events;
DROP TABLE recipe_categories;
DROP TABLE chip_runs;
DROP TABLE projects;
DROP TABLE note_ingestion_state;
