-- The stamp trigger (rewritten in 20261115100000_erase_account) asks auth.users whether an item's author still exists.
-- That branch only runs when the author column changes, but once Postgres switches the trigger's query to a generic
-- plan it checks permissions on every table the plan names at start, so ordinary edits by signed-in people failed now
-- and then with "permission denied for table users" (the studio showed "You do not have permission to do that.").
-- The trigger now runs with its owner's rights, like the other functions that read auth tables. A trigger function
-- cannot be called directly, so this widens nothing; auth.uid() still reads the signed-in person from the request.
alter function public.items_stamp() security definer;
