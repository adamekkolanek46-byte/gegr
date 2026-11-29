create table genzie_wall.site_settings (
id boolean primary key default true check(id),
closed boolean not null default false,
updated_at timestamptz not null default now()
);
alter table genzie_wall.site_settings enable row level security;
revoke all on genzie_wall.site_settings from public,anon,authenticated;
insert into genzie_wall.site_settings(id) values(true);
CREATE OR REPLACE FUNCTION genzie_wall.handle(op text, credential text, input_text text, request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  k bytea:=extensions.digest(credential,'sha256');
  s genzie_wall.sessions%rowtype;
  g genzie_wall.gate%rowtype;
  val text:=btrim(input_text);
  token text;
  person genzie_wall.people%rowtype;
  digits text;
 deadline timestamptz;
 payload jsonb;
 target_post uuid;
 target_body text;
 affected integer;
 image_bytes bytea;
begin
  if credential is null or length(credential)>128 or length(input_text)>(case when op='set_avatar' then 70000 when op='reply' then 4000 else 500 end) then return '{"error":"invalid"}'; end if;

  if op in ('site_status','site_set') then
    select p.* into person from genzie_wall.people p
      join genzie_wall.sessions ss on ss.person_id=p.id
      where ss.key=k and ss.expires>now() and p.active and p.admin
      and (p.suspended_until is null or p.suspended_until<=now());
    if op='site_set' then
      if person.id is null then return '{"error":"denied"}'; end if;
      if val is null or val not in ('open','closed') then return '{"error":"invalid"}'; end if;
      update genzie_wall.site_settings set closed=(val='closed'),updated_at=now() where id;
    end if;
    return jsonb_build_object('closed',(select closed from genzie_wall.site_settings where id),
      'admin',person.id is not null);
  end if;
  if op not in ('admin_login','logout') and (select closed from genzie_wall.site_settings where id)
    and not exists(select from genzie_wall.sessions ss join genzie_wall.people p on p.id=ss.person_id
      where ss.key=k and ss.expires>now() and p.active and p.admin
      and (p.suspended_until is null or p.suspended_until<=now())) then
    return '{"error":"maintenance"}';
  end if;
  if op in ('login','admin_login') then
      select * into strict g from genzie_wall.gate for update;
      if g.since<now()-interval '15 minutes' then
        update genzie_wall.gate set since=now(),tries=0 where id;
        g.tries:=0;
      end if;
      if g.tries>=8 then return '{"error":"limited"}'; end if;
      select * into person from genzie_wall.people where active and admin=(op='admin_login') and code_hash=extensions.hmac(credential,g.secret,'sha256');
      if not found then
        update genzie_wall.gate set tries=tries+1 where id;
        return '{"error":"bad_code"}';
      end if;
    if not person.admin and person.code_cipher is null then
      update genzie_wall.people set code_cipher=extensions.pgp_sym_encrypt(credential,g.secret,'cipher-algo=aes256') where id=person.id;
    end if;
    delete from genzie_wall.sessions where expires<=now();
    token:=encode(extensions.gen_random_bytes(32),'hex');
    insert into genzie_wall.sessions(key,nick,person_id,expires) values(extensions.digest(token,'sha256'),person.nick,person.id,now()+interval '7 days');
    return jsonb_build_object('session',token,'nickname',person.nick,'admin',person.admin);
  end if;
  if op='entry' then
    select p.* into person from genzie_wall.people p join genzie_wall.sessions ss on ss.person_id=p.id where ss.key=k and ss.expires>now() and p.active;
    return jsonb_build_object('posts',(
      select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) from (
        select p.id,p.nickname,p.body,p.posted,p.admin_note,
coalesce((select av.avatar_data from genzie_wall.people av where av.id=p.author_id and av.active),'') as avatar,
          (select count(*) from genzie_wall.likes l where l.post_id=p.id) as like_count,
          exists(select from genzie_wall.likes l where l.post_id=p.id and l.person_id=person.id) as liked,
          (select count(*) from genzie_wall.replies r where r.post_id=p.id) as reply_count
        from genzie_wall.posts p where p.is_public and p.id=request_id
      ) c
    ));
  end if;
  if op='highlights' then
    return jsonb_build_object('posts',(
      with counts as (
        select p.id,p.nickname,p.body,p.posted,p.admin_note,
coalesce((select av.avatar_data from genzie_wall.people av where av.id=p.author_id and av.active),'') as avatar,
          (select count(*) from genzie_wall.likes l where l.post_id=p.id) as like_count,
          (select count(*) from genzie_wall.replies r where r.post_id=p.id) as reply_count
        from genzie_wall.posts p where p.is_public
      ), chosen as (
        select (select id from counts order by posted desc,id desc limit 1) as newest,
               (select id from counts order by like_count desc,reply_count desc,posted desc,id desc limit 1) as popular
      ), cards as (
        select c.*,false as liked,
          case when c.id=selection.newest and c.id=selection.popular then 'both' when c.id=selection.newest then 'latest' else 'popular' end as featured
        from counts c cross join chosen selection where c.id=selection.newest or c.id=selection.popular
      )
      select coalesce(jsonb_agg(to_jsonb(cards) order by case when featured in ('latest','both') then 0 else 1 end),'[]'::jsonb) from cards
    ));
  end if;
  if op='timeline' then
    if val is null or val !~ '^[0-9]{1,7}$' then return '{"error":"invalid"}';end if;
    select p.* into person from genzie_wall.people p join genzie_wall.sessions ss on ss.person_id=p.id where ss.key=k and ss.expires>now() and p.active;
    return jsonb_build_object('me',case when person.id is null then null else jsonb_build_object('id',person.id,'nickname',person.nick,'avatar',person.avatar_data,'admin',person.admin,'suspended_until',case when person.suspended_until>now() then person.suspended_until else null end) end,'posts',genzie_wall.feed_cards(person.id,6,val::int));
  end if;
  if op='thread' then
    if val is null or val !~ '^[0-9]{1,7}$' then return '{"error":"invalid"}';end if;
    if not exists(select from genzie_wall.posts where id=request_id and is_public) then return '{"error":"not_found"}';end if;
    return jsonb_build_object('replies',(select coalesce(jsonb_agg(to_jsonb(r) order by posted,id),'[]'::jsonb) from (select rr.id,rr.nickname,rr.body,rr.posted,coalesce((select av.avatar_data from genzie_wall.people av where av.id=rr.person_id and av.active),'') as avatar from genzie_wall.replies rr where rr.post_id=request_id order by rr.posted desc,rr.id desc limit 50 offset val::int) r));
  end if;
  if op='feed' then
    select p.* into person from genzie_wall.people p join genzie_wall.sessions ss on ss.person_id=p.id where ss.key=k and ss.expires>now() and p.active;
    if person.suspended_until>now() then return jsonb_build_object('error','suspended','until',person.suspended_until); end if;
    return jsonb_build_object('posts',(select coalesce(jsonb_agg(to_jsonb(p) order by posted desc,id desc),'[]'::jsonb) from
      (select id,nickname,body,posted from genzie_wall.posts where is_public order by posted desc,id desc limit 6) p));
  end if;
  select * into s from genzie_wall.sessions where key=k and expires>now() for update;
  if not found then return '{"error":"expired"}'; end if;
  select * into person from genzie_wall.people where active and id=s.person_id;
  if not found then return '{"error":"expired"}'; end if;
  if person.suspended_until>now() and op<>'logout' then return jsonb_build_object('error','suspended','until',person.suspended_until); end if;
  case op
    when 'remove_post' then
      if not person.admin then return '{"error":"denied"}'; end if;
      delete from genzie_wall.posts where id=request_id and is_public;
      get diagnostics affected=row_count;
      return jsonb_build_object('ok',true,'removed',affected);
    when 'suspend','restore' then
      if not person.admin then return '{"error":"denied"}'; end if;
      if op='suspend' then
        begin deadline:=val::timestamptz; exception when others then return '{"error":"invalid"}'; end;
        if deadline is null or not isfinite(deadline) or deadline<=now() then return '{"error":"invalid"}'; end if;
      end if;
      update genzie_wall.people set suspended_until=deadline where id=request_id and active and not admin;
      if not found then return '{"error":"invalid"}'; end if;
    when 'moderate' then
      if not person.admin then return '{"error":"denied"}'; end if;
      if val is null or val !~ '^[0-9]{1,7}$' then return '{"error":"invalid"}'; end if;
      return jsonb_build_object('posts',genzie_wall.feed_cards(person.id,20,val::int));

    when 'like','unlike','note' then
      if op='note' and not person.admin then return '{"error":"denied"}';end if;
      perform 1 from genzie_wall.posts where id=request_id and is_public for update;
      if not found then return '{"error":"not_found"}';end if;
      if op='like' then
        insert into genzie_wall.likes(post_id,person_id) values(request_id,person.id) on conflict do nothing;
      elsif op='unlike' then
        delete from genzie_wall.likes where post_id=request_id and person_id=person.id;
      else
        if val is null then return '{"error":"invalid"}';end if;
        update genzie_wall.posts set admin_note=val where id=request_id;
      end if;
    when 'reply' then
      begin payload:=val::jsonb;target_post:=(payload->>'post_id')::uuid;target_body:=btrim(payload->>'body');exception when others then return '{"error":"invalid"}';end;
      if target_post is null or request_id is null or target_body is null or length(target_body) not between 1 and 500 then return '{"error":"invalid"}';end if;
      if exists(select from genzie_wall.replies where id=request_id and person_id=person.id) then return '{"ok":true}';end if;
      perform 1 from genzie_wall.posts where id=target_post and is_public for update;
      if not found then return '{"error":"not_found"}';end if;
      if s.last_post>now()-interval '3 seconds' then return '{"error":"slow"}';end if;
      insert into genzie_wall.replies(id,post_id,person_id,nickname,body) values(request_id,target_post,person.id,person.nick,target_body);
      update genzie_wall.sessions set last_post=now() where key=k;
    when 'remove_reply' then
      if not person.admin then return '{"error":"denied"}';end if;
      delete from genzie_wall.replies where id=request_id;
      get diagnostics affected=row_count;
      return jsonb_build_object('ok',true,'removed',affected);
    when 'profiles' then
      return jsonb_build_object('me',person.id,'profiles',(select coalesce(jsonb_agg(to_jsonb(p) order by nick),'[]'::jsonb) from (select id,nick,bio,color,avatar_data as avatar from genzie_wall.people where active and not admin) p));
    when 'set_avatar' then
      if val is null then return '{"error":"invalid"}';end if;
      if val<>'' then
        if val !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then return '{"error":"invalid_image"}';end if;
        begin image_bytes:=decode(substr(val,24),'base64');exception when others then return '{"error":"invalid_image"}';end;
        if octet_length(image_bytes) not between 100 and 50000 or substring(image_bytes from 1 for 3)<>decode('ffd8ff','hex') or substring(image_bytes from octet_length(image_bytes)-1 for 2)<>decode('ffd9','hex') then return '{"error":"invalid_image"}';end if;
      end if;
      update genzie_wall.people set avatar_data=val where id=person.id;
    when 'edit_profile' then
      if person.admin or val is null or length(val)>160 or split_part(val,'|',1) not in ('granat','las','wino','śliwka') or position('|' in val)=0 then return '{"error":"invalid"}'; end if;
      update genzie_wall.people set color=split_part(val,'|',1), bio=substr(val,position('|' in val)+1) where id=person.id;
    when 'show_code' then
      if not person.admin then return '{"error":"denied"}'; end if;
      select * into person from genzie_wall.people where id=request_id and active and not admin;
      if not found then return '{"error":"invalid"}'; end if;
      if person.code_cipher is null then return '{"error":"code_unavailable"}'; end if;
      select * into strict g from genzie_wall.gate;
      return jsonb_build_object('code',extensions.pgp_sym_decrypt(person.code_cipher,g.secret));
    when 'accounts' then
      if not person.admin then return '{"error":"denied"}'; end if;
      return jsonb_build_object('people',(select coalesce(jsonb_agg(to_jsonb(p) order by nick),'[]'::jsonb) from (select id,nick,suspended_until from genzie_wall.people where active and not admin) p));
    when 'issue' then
      if not person.admin then return '{"error":"denied"}'; end if;
      if val is null or length(val) not between 1 and 24 then return '{"error":"invalid"}'; end if;
      select * into strict g from genzie_wall.gate for update;
      if exists(select from genzie_wall.people where lower(nick)=lower(val) and active) then return '{"error":"taken"}'; end if;
      loop
        digits:=lpad((('x'||encode(extensions.gen_random_bytes(6),'hex'))::bit(48)::bigint % 1000000000000)::text,12,'0');
        exit when not exists(select from genzie_wall.people where code_hash=extensions.hmac(digits,g.secret,'sha256'));
      end loop;
      insert into genzie_wall.people(nick,code_hash,code_cipher) values(val,extensions.hmac(digits,g.secret,'sha256'),extensions.pgp_sym_encrypt(digits,g.secret,'cipher-algo=aes256'));
      return jsonb_build_object('code',digits);
    when 'revoke' then
      if not person.admin then return '{"error":"denied"}'; end if;
      update genzie_wall.people set active=false where id::text=val and not admin;

    when 'list' then
      return jsonb_build_object('nickname',s.nick,'admin',person.admin,'posts',(select coalesce(jsonb_agg(to_jsonb(p) order by posted desc,id desc),'[]'::jsonb) from (select id,nickname,body,posted from genzie_wall.posts where is_public order by posted desc,id desc limit 6) p));
    when 'post' then
      if val is null or length(val)=0 or request_id is null then return '{"error":"invalid"}'; end if;
      if exists(select from genzie_wall.posts where id=request_id and owner_key=k) then return '{"ok":true}'; end if;
      if s.last_post>now()-interval '3 seconds' then return '{"error":"slow"}'; end if;
      insert into genzie_wall.posts(id,owner_key,nickname,body,is_public,author_id) values(request_id,k,s.nick,val,true,person.id);
      update genzie_wall.sessions set last_post=now() where key=k;
    when 'logout' then delete from genzie_wall.sessions where key=k;
    else return '{"error":"invalid"}';
  end case;
  return '{"ok":true}';
end $function$
;
notify pgrst,'reload schema';
