begin;
create function public.genzie_search_posts(credential text, search_text text, start_at integer default 0)
returns jsonb language sql stable security definer set search_path='' as $$
with viewer as (
 select p.id from genzie_wall.sessions s join genzie_wall.people p on p.id=s.person_id
 where s.key=extensions.digest(credential,'sha256') and s.expires>now() and p.active
), matches as (
 select p.id,p.nickname,p.body,p.posted,p.admin_note,p.author_id
 from genzie_wall.posts p
 where p.is_public and length(trim(search_text)) between 1 and 80
 and (strpos(lower(p.nickname),lower(trim(search_text)))>0 or strpos(lower(p.body),lower(trim(search_text)))>0)
 order by p.posted desc,p.id desc
 limit 6 offset greatest(start_at,0)
), cards as (
 select p.id,p.nickname,p.body,p.posted,p.admin_note,f.photo,
 coalesce(av.avatar_data,'') as avatar,
 (select count(*) from genzie_wall.likes l where l.post_id=p.id) as like_count,
 exists(select from genzie_wall.likes l join viewer v on v.id=l.person_id where l.post_id=p.id) as liked,
 (select count(*) from genzie_wall.replies r where r.post_id=p.id) as reply_count
 from matches p
 left join genzie_wall.people av on av.id=p.author_id and av.active
 left join genzie_wall.post_photos f on f.post_id=p.id
)
select jsonb_build_object('posts',coalesce(jsonb_agg(to_jsonb(cards) order by posted desc,id desc),'[]'))
from cards;
$$;
revoke all on function public.genzie_search_posts(text,text,integer) from public,anon,authenticated;
grant execute on function public.genzie_search_posts(text,text,integer) to anon,authenticated;
notify pgrst, 'reload schema';
commit;
