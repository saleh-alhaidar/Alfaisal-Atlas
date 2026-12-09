update profiles
set role = 'admin'
where id = (select id from profiles order by created_at limit 1);
