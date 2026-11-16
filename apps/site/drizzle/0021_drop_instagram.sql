-- the Instagram import was removed: drop its (empty) table and scheduler state
DROP TABLE IF EXISTS instagram_posts;--> statement-breakpoint
DELETE FROM app_state WHERE k = 'instagram_connected';
