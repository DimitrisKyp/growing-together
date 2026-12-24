-- An event always has an admin, and somebody it is for. This runs whenever a person stops being part of an event or loses
-- their role, for whatever reason: leaving, being removed, or deleting their account.
CREATE FUNCTION keep_event_admin() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  event record;
  next_admin uuid;
BEGIN
  -- Locked, so that two admins who leave at the same moment do it one after the other. Not found while the event itself
  -- is being deleted.
  SELECT id, title, stage INTO event FROM public.events WHERE id = OLD.event_id AND stage <> 'cancelled' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF NOT EXISTS (SELECT FROM public.event_people WHERE event_id = event.id AND role = 'admin') THEN
    -- Whoever joined first. A celebrant only if there is nobody else, because an admin has work to do.
    SELECT user_id INTO next_admin FROM public.event_people
      WHERE event_id = event.id AND role = 'member'
      ORDER BY is_celebrant, joined_at, user_id LIMIT 1;
    IF FOUND THEN
      UPDATE public.event_people SET role = 'admin' WHERE event_id = event.id AND user_id = next_admin;
      -- From users: when several accounts are deleted together, this one may be gone already.
      INSERT INTO public.event_notices (user_id, event_id, title, kind)
        SELECT id, event.id, event.title, 'made_admin' FROM public.users WHERE id = next_admin;
    END IF;
  END IF;

  -- Nobody to plan it, or nobody to plan it for. A completed event is deleted soon anyway.
  IF event.stage = 'planning' AND (
    NOT EXISTS (SELECT FROM public.event_people WHERE event_id = event.id AND role IS NOT NULL)
    OR NOT EXISTS (SELECT FROM public.event_people WHERE event_id = event.id AND is_celebrant)
  ) THEN
    UPDATE public.events SET stage = 'cancelled' WHERE id = event.id;
    DELETE FROM public.event_notices WHERE event_id = event.id;
    INSERT INTO public.event_notices (user_id, event_id, title, kind)
      SELECT person.user_id, event.id, event.title, 'cancelled'
      FROM public.event_people person JOIN public.users ON users.id = person.user_id
      WHERE person.event_id = event.id AND person.role IS NOT NULL;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER keep_event_admin AFTER DELETE OR UPDATE OF role ON event_people FOR EACH ROW EXECUTE FUNCTION keep_event_admin();
