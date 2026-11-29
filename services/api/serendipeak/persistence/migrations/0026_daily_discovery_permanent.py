from django.db import migrations

# Daily discoveries are a permanent public record: the trigger refuses every UPDATE and DELETE
# again, with no exception for old dates. TRUNCATE is a statement, not a row change, so test
# flushes still work. Only the function body changes; the trigger that calls it stays as it is.
PERMANENT_FUNCTION = """
CREATE OR REPLACE FUNCTION daily_discovery_reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'daily_discovery rows are immutable'
        USING ERRCODE = 'restrict_violation';
END;
$$;
"""

# The 365-day retention exception this migration removes, restored on reverse.
RETENTION_FUNCTION = """
CREATE OR REPLACE FUNCTION daily_discovery_reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE'
       AND OLD.date < (now() AT TIME ZONE 'UTC')::date - 365 THEN
        RETURN OLD;
    END IF;

    RAISE EXCEPTION 'daily_discovery rows are immutable'
        USING ERRCODE = 'restrict_violation';
END;
$$;
"""


class Migration(migrations.Migration):
    dependencies = [("catalog", "0025_mountain_description")]

    operations = [migrations.RunSQL(PERMANENT_FUNCTION, reverse_sql=RETENTION_FUNCTION)]
