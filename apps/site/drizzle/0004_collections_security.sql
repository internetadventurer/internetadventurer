-- fsq_items: row-level security also applies to the table owner, and ia_member may read and write it.
ALTER TABLE fsq_items FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON fsq_items TO ia_member;
