-- Custom SQL migration file, put your code below! --
-- Fails only when "users" has rows: the divisor depends on each row, so an empty table (test DB) never evaluates it.
SELECT 1 / (length("email") - length("email")) FROM "users";
