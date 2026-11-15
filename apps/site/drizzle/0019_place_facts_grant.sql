-- open-data venue facts are shared reference data: members read them (search joins them under row security)
GRANT SELECT ON place_facts TO ia_member;
