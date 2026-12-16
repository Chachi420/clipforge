-- One in-app notification to every clipper who hasn't connected Discord.
-- Run AFTER the connect screen is deployed. Safe to run twice: people who
-- already have this notification are skipped.
insert into public.notifications (user_id, type, title, body)
select p.id,
       'connect_discord',
       'Connect your Discord to start earning',
       'You need Discord connected before you can post clips and get paid. It takes one tap and adds you to the Wondeed server.'
from public.profiles p
where p.role = 'clipper'
  and p.discord_id is null
  and coalesce(p.status, 'active') <> 'suspended'
  and not exists (
    select 1 from public.notifications n
    where n.user_id = p.id and n.type = 'connect_discord'
  );
