-- =====================================================================================================
-- CR-009 part 2: the in-chat knowledge question (RULE-078; FR-099; US-062; ADR-019; ADR-012 amendment).
-- Design: data-model.md §2.6 (proposal.source_message_id, answer_message_id, choice; origin and source_type
-- `chat`; ops.channel_action kind `kb_question`).
--
-- Additive only: no existing row changes (every new column is null, every widened check still accepts the
-- old values). Applied to staging by hand with the owner's approval (CR-009 D-10). Never edit this file after
-- it has been applied anywhere; add a new migration instead.
-- =====================================================================================================

-- RULE-078: a knowledge question is a proposal with origin `chat`; an item stored from it has source `chat`.
alter table public.proposal drop constraint proposal_origin_check;
alter table public.proposal
  add constraint proposal_origin_check check (origin in ('daily_report', 'correction', 'upload', 'chat'));

alter table public.kb_item drop constraint kb_item_source_type_check;
alter table public.kb_item
  add constraint kb_item_source_type_check
    check (source_type in ('manual', 'daily_report', 'upload', 'correction', 'chat'));

-- The owner's message with the statement (source) and the agent reply that shows the question (answer). A
-- deleted message clears only the link column (`set null` on that column alone; account_id stays).
-- `choice`: the owner's answer, set only when an in-chat question was decided (accepted or rejected).
alter table public.proposal
  add column source_message_id uuid,
  add column answer_message_id uuid,
  add column choice text,
  add constraint proposal_source_message_fk foreign key (source_message_id, account_id)
    references public.message (id, account_id) on delete set null (source_message_id),
  add constraint proposal_answer_message_fk foreign key (answer_message_id, account_id)
    references public.message (id, account_id) on delete set null (answer_message_id),
  add constraint proposal_choice_check check (
    choice is null
    or (choice in ('keep_old', 'use_new', 'keep_both') and origin = 'chat' and status in ('accepted', 'rejected'))
  );

-- The card under a reply lists its questions (Message.knowledgeQuestions); the check runs once per message.
create index proposal_answer_message_idx on public.proposal (answer_message_id, created_at)
  where answer_message_id is not null;
create index proposal_source_message_idx on public.proposal (source_message_id)
  where source_message_id is not null;

-- ADR-012 amendment: the Telegram card of a reply's questions (one row of buttons per line). It stays valid as
-- long as its questions (7 days, RULE-024) instead of one hour.
alter table ops.channel_action drop constraint channel_action_kind_check;
alter table ops.channel_action
  add constraint channel_action_kind_check check (kind in ('reminder', 'tracking', 'kb_question'));
