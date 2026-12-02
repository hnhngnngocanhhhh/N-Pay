alter table npay.invites add column closed_at timestamptz;

-- A group whose last coordinator already left cannot admit a new member.
update npay.invites i set closed_at = now()
from npay.groups g
where g.id = i.group_id and i.accepted_at is null
  and g.state->'members'->(g.state->>'owner')->>'status' <> 'active';
