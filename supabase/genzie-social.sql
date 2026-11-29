begin;
create table genzie_wall.post_photos (
 post_id uuid primary key references genzie_wall.posts on delete cascade,
 photo text not null
);
create table genzie_wall.albums (
 id uuid primary key,
 owner_id uuid not null references genzie_wall.people on delete cascade,
 title text not null,
 friends_only boolean not null,
 photos jsonb not null
);
create index on genzie_wall.albums(owner_id);
create table genzie_wall.friendships (
 first_id uuid references genzie_wall.people on delete cascade,
 second_id uuid references genzie_wall.people on delete cascade,
 sender uuid not null,
 accepted boolean not null default false,
 primary key(first_id,second_id),
 check(first_id<second_id and sender in (first_id,second_id))
);
create index on genzie_wall.friendships(second_id);
alter table genzie_wall.post_photos enable row level security;
alter table genzie_wall.albums enable row level security;
alter table genzie_wall.friendships enable row level security;
revoke all on genzie_wall.post_photos,genzie_wall.albums,genzie_wall.friendships from public,anon,authenticated;

create function genzie_wall.valid_social_photo(photo text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(length(photo) between 100 and 300000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$',false)
$$;

create function public.genzie_social(op text, credential text, input_text text default '', request_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor genzie_wall.people%rowtype;
 result jsonb;
 payload jsonb;
 photo text;
 caption text;
 first_person uuid;
 second_person uuid;
begin
 if op in ('timeline','entry','highlights','moderate') then
   result := public.genzie_board(op,credential,input_text,request_id);
   if jsonb_typeof(result->'posts') = 'array' then
     result := jsonb_set(result,'{posts}',(
       select coalesce(jsonb_agg(case when f.photo is null then item else item || jsonb_build_object('photo',f.photo) end order by ord),'[]')
       from jsonb_array_elements(result->'posts') with ordinality p(item,ord)
       left join genzie_wall.post_photos f on f.post_id=(p.item->>'id')::uuid
     ));
   end if;
   return result;
 end if;
 select p.* into actor from genzie_wall.people p
 join genzie_wall.sessions s on s.person_id=p.id
 where s.key=extensions.digest(credential,'sha256') and s.expires>now() and p.active;
 if actor.id is null then return '{"error":"expired"}'; end if;
 if op in ('albums','album_open') then
   return jsonb_build_object('me',actor.id,'albums',(
     select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'owner',p.nick,
       'mine',a.owner_id=actor.id,'friendsOnly',a.friends_only,'count',jsonb_array_length(a.photos),
       'photos',case when op='album_open' then a.photos else null end) order by a.title,a.id),'[]')
     from genzie_wall.albums a join genzie_wall.people p on p.id=a.owner_id and p.active
     where (op='albums' or a.id=request_id)
       and (a.owner_id=actor.id or not a.friends_only or exists(
         select from genzie_wall.friendships f where f.first_id=least(a.owner_id,actor.id)
         and f.second_id=greatest(a.owner_id,actor.id) and f.accepted
       ))
   ));
 end if;
 if op='friends' then
   return jsonb_build_object('people',(
     select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'nick',p.nick,'state',
       case when f.accepted then 'friend' when f.sender=actor.id then 'sent'
       when f.sender=p.id then 'received' else 'none' end) order by p.nick),'[]')
     from genzie_wall.people p left join genzie_wall.friendships f
       on f.first_id=least(p.id,actor.id) and f.second_id=greatest(p.id,actor.id)
     where p.active and not p.admin and p.id<>actor.id
   ));
 end if;
 if actor.suspended_until>now() then return '{"error":"suspended"}'; end if;
 case op
 when 'photo_post' then
   if request_id is null or length(input_text)>304000 then return '{"error":"invalid"}'; end if;
   payload:=input_text::jsonb;
   photo:=payload->>'photo';
   caption:=coalesce(nullif(trim(payload->>'body'),''),'Zdjęcie');
   if not genzie_wall.valid_social_photo(photo) then return '{"error":"invalid_image"}'; end if;
   result:=public.genzie_board('post',credential,caption,request_id);
   if result ? 'error' then return result; end if;
   insert into genzie_wall.post_photos(post_id,photo)
     select id,photo from genzie_wall.posts where id=request_id and author_id=actor.id
     on conflict do nothing;
   return result;
 when 'album_create' then
   if request_id is null or length(input_text)>2410000 then return '{"error":"invalid"}'; end if;
   payload:=input_text::jsonb;
   caption:=trim(payload->>'title');
   if coalesce(length(caption),0) not between 1 and 80
     or jsonb_typeof(payload->'photos') is distinct from 'array'
     or jsonb_typeof(payload->'friendsOnly') is distinct from 'boolean' then return '{"error":"invalid"}'; end if;
   if jsonb_array_length(payload->'photos') not between 1 and 8 or exists(
      select from jsonb_array_elements_text(payload->'photos') as candidate(value)
      where not genzie_wall.valid_social_photo(candidate.value)
   ) then return '{"error":"invalid_image"}'; end if;
   perform pg_advisory_xact_lock(hashtextextended(actor.id::text,17));
   if exists(select from genzie_wall.albums where id=request_id and owner_id=actor.id) then return '{"ok":true}'; end if;
   if (select count(*) from genzie_wall.albums where owner_id=actor.id)>=20 then return '{"error":"album_limit"}'; end if;
   insert into genzie_wall.albums values(request_id,actor.id,caption,(payload->>'friendsOnly')::boolean,payload->'photos');
 when 'album_visibility' then
   if input_text not in ('friends','members') then return '{"error":"invalid"}'; end if;
   update genzie_wall.albums set friends_only=(input_text='friends') where id=request_id and owner_id=actor.id;
 when 'album_delete' then
   delete from genzie_wall.albums where id=request_id and owner_id=actor.id;
 when 'friend_request','friend_accept','friend_remove' then
   if request_id is null or request_id=actor.id or not exists(
     select from genzie_wall.people where id=request_id and active and not admin
   ) then return '{"error":"invalid"}'; end if;
   first_person:=least(actor.id,request_id);
   second_person:=greatest(actor.id,request_id);
   case op
     when 'friend_request' then
       insert into genzie_wall.friendships(first_id,second_id,sender)
       values(first_person,second_person,actor.id) on conflict do nothing;
     when 'friend_accept' then
       update genzie_wall.friendships set accepted=true
       where first_id=first_person and second_id=second_person and sender=request_id;
     else
       delete from genzie_wall.friendships where first_id=first_person and second_id=second_person;
   end case;
 else return '{"error":"invalid"}';
 end case;
 return '{"ok":true}';
exception when invalid_text_representation or unique_violation then
 return '{"error":"invalid"}';
end;
$$;
revoke all on function public.genzie_social(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.genzie_social(text,text,text,uuid) to anon,authenticated;
notify pgrst, 'reload schema';
commit;
