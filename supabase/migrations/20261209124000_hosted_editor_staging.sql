begin;

create table public.sn_editor_projects (
  id uuid primary key,
  name text not null,
  preview_url text not null,
  target jsonb not null,
  preview_text text not null,
  source text not null,
  text_value text not null,
  revision uuid not null default gen_random_uuid(),
  check (octet_length(source) <= 524288)
);

create table public.sn_editor_members (
  project_id uuid not null references public.sn_editor_projects(id),
  actor_id uuid not null references auth.users(id) on delete cascade,
  primary key (project_id, actor_id)
);

create table public.sn_editor_drafts (
  project_id uuid not null,
  actor_id uuid not null,
  id uuid not null,
  base_revision uuid not null,
  source text not null,
  text_value text not null,
  primary key (project_id, actor_id),
  foreign key (project_id, actor_id) references public.sn_editor_members on delete cascade,
  check (octet_length(source) <= 524288)
);

create table public.sn_editor_receipts (
  project_id uuid not null references public.sn_editor_projects(id),
  actor_id uuid not null,
  operation_id uuid not null,
  action text not null check (action in ('stage', 'save', 'undo')),
  request_hash bytea not null,
  revision uuid,
  prior_source text,
  prior_text text,
  primary key (project_id, actor_id, operation_id)
);

create index sn_editor_revision_receipts on public.sn_editor_receipts (project_id, revision) where revision is not null;

alter table public.sn_editor_projects enable row level security;
alter table public.sn_editor_members enable row level security;
alter table public.sn_editor_drafts enable row level security;
alter table public.sn_editor_receipts enable row level security;

revoke all on public.sn_editor_projects, public.sn_editor_members, public.sn_editor_drafts, public.sn_editor_receipts from public, anon, authenticated;
grant select, insert, update, delete on public.sn_editor_projects, public.sn_editor_members, public.sn_editor_drafts, public.sn_editor_receipts to service_role;

create function public.sn_editor_command(
  p_actor uuid, p_project uuid, p_action text, p_operation uuid default null,
  p_request jsonb default null, p_source text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  project public.sn_editor_projects%rowtype;
  draft public.sn_editor_drafts%rowtype;
  receipt public.sn_editor_receipts%rowtype;
  next_revision uuid;
  command_hash bytea;
begin
  if p_action not in ('read', 'stage', 'save', 'undo') then
    return jsonb_build_object('code', 'INVALID');
  end if;

  -- Hold the membership for the duration of a command so revocation and a
  -- final write cannot cross. Always acquire locks in the same order.
  perform 1 from public.sn_editor_members
    where project_id = p_project and actor_id = p_actor for key share;
  if not found then return jsonb_build_object('code', 'NOT_FOUND'); end if;

  if p_action = 'read' then
    select * into project from public.sn_editor_projects where id = p_project for share;
  else
    select * into project from public.sn_editor_projects where id = p_project for update;
  end if;
  select * into draft from public.sn_editor_drafts where project_id = p_project and actor_id = p_actor;

  if p_action = 'read' then
    return jsonb_build_object('project', to_jsonb(project), 'draft', case when draft.id is not null then to_jsonb(draft) end,
      'completed', exists (select 1 from public.sn_editor_receipts
        where project_id = p_project and actor_id = p_actor and operation_id = p_operation),
      'canUndo', exists (select 1 from public.sn_editor_receipts
        where project_id = p_project and actor_id = p_actor and action = 'save' and revision = project.revision));
  end if;

  if p_operation is null or p_request is null then return jsonb_build_object('code', 'INVALID'); end if;
  command_hash := sha256(convert_to(p_request::text, 'UTF8'));
  select * into receipt from public.sn_editor_receipts
    where project_id = p_project and actor_id = p_actor and operation_id = p_operation;
  if found then
    if receipt.action <> p_action or receipt.request_hash <> command_hash then
      return jsonb_build_object('code', 'OPERATION_REUSED');
    end if;
    return jsonb_build_object('operationId', p_operation, 'revision', receipt.revision);
  end if;

  if project.revision::text is distinct from p_request->>'baseRevision' then
    return jsonb_build_object('code', 'SOURCE_CHANGED');
  end if;

  if p_action = 'stage' then
    if draft.id::text is distinct from p_request->>'draftId' then
      return jsonb_build_object('code', 'DRAFT_CHANGED');
    end if;
    if p_source is null or nullif(p_request->>'value', '') is null then
      return jsonb_build_object('code', 'INVALID');
    end if;
    insert into public.sn_editor_drafts (project_id, actor_id, id, base_revision, source, text_value)
      values (p_project, p_actor, p_operation, project.revision, p_source, p_request->>'value')
      on conflict (project_id, actor_id) do update set id = excluded.id, base_revision = excluded.base_revision,
        source = excluded.source, text_value = excluded.text_value;
  elsif p_action = 'save' then
    if draft.id is null or draft.id::text is distinct from p_request->>'draftId' then
      return jsonb_build_object('code', 'DRAFT_CHANGED');
    end if;
    if draft.base_revision <> project.revision then return jsonb_build_object('code', 'SOURCE_CHANGED'); end if;
    next_revision := gen_random_uuid();
    update public.sn_editor_projects set source = draft.source, text_value = draft.text_value, revision = next_revision where id = p_project;
    delete from public.sn_editor_drafts where project_id = p_project and actor_id = p_actor;
  else
    if draft.id is not null then return jsonb_build_object('code', 'DRAFT_CHANGED'); end if;
    select * into receipt from public.sn_editor_receipts
      where project_id = p_project and actor_id = p_actor and action = 'save' and revision = project.revision;
    if not found then return jsonb_build_object('code', 'UNDO_UNAVAILABLE'); end if;
    next_revision := gen_random_uuid();
    update public.sn_editor_projects set source = receipt.prior_source, text_value = receipt.prior_text, revision = next_revision where id = p_project;
  end if;

  insert into public.sn_editor_receipts (project_id, actor_id, operation_id, action, request_hash, revision, prior_source, prior_text)
    values (p_project, p_actor, p_operation, p_action, command_hash, next_revision,
      case when p_action = 'save' then project.source end,
      case when p_action = 'save' then project.text_value end);
  return jsonb_build_object('operationId', p_operation, 'revision', next_revision);
end;
$$;

revoke all on function public.sn_editor_command(uuid, uuid, text, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.sn_editor_command(uuid, uuid, text, uuid, jsonb, text) to service_role;

commit;
