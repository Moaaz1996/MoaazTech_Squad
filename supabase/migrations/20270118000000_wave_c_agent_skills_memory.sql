-- CR-032 (ADR-046; RULE-164..RULE-166, FR-181..FR-183, US-161..US-163, EC-328..EC-337): skills of the agents, what an agent
-- remembers about a person, and the check in Arabic and English. data-model.md 0.42.
--   1. Skills are part of a version of an agent. Its first content: three skills for each built-in agent.
--   2. `public.agent_memory`: only the person in this account reads and writes it. No function of `staff_view` reads it.
--   3. `platform.catalogue_language_check`: the result of a check, never a text.
-- Nothing is removed. The deployed code keeps working with it: a draft that is saved without skills keeps the ones it has.
-- NOT APPLIED; STAGING BY HAND WITH OWNER APPROVAL BEFORE MERGE. Rollback: drop the new tables, columns and functions and put the
-- former text of the replaced functions back.

-- -----------------------------------------------------------------------------------------------------
-- 1. Skills (RULE-164)
-- -----------------------------------------------------------------------------------------------------
create function platform.skills_valid(p_skills jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(p_skills) is distinct from 'array' then false else
    jsonb_array_length(p_skills) <= 6
    and (select count(distinct s ->> 'key') from jsonb_array_elements(p_skills) s) = jsonb_array_length(p_skills)
    and not exists (
      select 1 from jsonb_array_elements(p_skills) s
      where jsonb_typeof(s) <> 'object'
        or coalesce(s ->> 'key', '') !~ '^[a-z0-9][a-z0-9-]{0,39}$'
        or exists (
          select 1 from (values ('nameEn', 60), ('nameAr', 60), ('descriptionEn', 200), ('descriptionAr', 200),
                                ('hintEn', 300), ('hintAr', 300), ('method', 4000)) as f (name, longest)
          where jsonb_typeof(s -> f.name) is distinct from 'string'
            or char_length(btrim(s ->> f.name)) not between 1 and f.longest)) end
$$;
revoke execute on function platform.skills_valid(jsonb) from public, anon, authenticated;

alter table platform.catalogue_agent_version
  add column skills jsonb not null default '[]'::jsonb
  constraint catalogue_agent_version_skills_check check (platform.skills_valid(skills));

-- The first skills: into the published version and an open draft of the built-in agents (CR-032 §4).
update platform.catalogue_agent_version v set skills = s.skills
from (values
  ('business-analyst', $skills$[{"key":"requirements-document","nameEn":"Write a requirements document","nameAr":"اكتب وثيقة متطلبات","descriptionEn":"Turns your idea or notes into a clear business requirements document.","descriptionAr":"يحوّل فكرتك أو ملاحظاتك إلى وثيقة متطلبات أعمال واضحة.","hintEn":"Describe the goal, who will use it and what is important to you. You can attach notes.","hintAr":"صِف الهدف ومن سيستخدمه وما هو المهم لك. يمكنك إرفاق ملاحظات.","method":"Write a business requirements document. Steps: 1. State the business problem and the goal in two sentences. 2. List the people concerned and what each needs. 3. Write the scope as two lists: included and not included. 4. Write numbered requirements (BR-1, BR-2, ...), each one testable, with a priority (must, should, could). 5. List business rules and edge cases in a table. 6. List assumptions, risks and dependencies. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"gap-analysis","nameEn":"Compare today with the target","nameAr":"حلّل الفجوة بين الحاضر والهدف","descriptionEn":"Shows what is missing between how you work today and where you want to be.","descriptionAr":"يوضح ما ينقص بين طريقة عملك اليوم وما تريد الوصول إليه.","hintEn":"Describe how it works today and how it should work.","hintAr":"صِف كيف يتم العمل اليوم وكيف يجب أن يكون.","method":"Make a gap analysis. Steps: 1. Describe today in short points, only from what the owner gave. 2. Describe the target in the same order. 3. Make a table with the columns area, today, target, gap, effect, action and priority (high, medium, low). 4. Name the three gaps to close first and why. 5. Give a simple order of actions with what each depends on. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"user-stories","nameEn":"Write user stories","nameAr":"اكتب قصص المستخدم","descriptionEn":"Writes user stories with acceptance criteria that a team can build and test.","descriptionAr":"يكتب قصص مستخدم مع معايير قبول يمكن للفريق تنفيذها واختبارها.","hintEn":"Describe the feature and who uses it.","hintAr":"صِف الميزة ومن يستخدمها.","method":"Write user stories. Steps: 1. Name the user roles. 2. Write each story as \"As a <role>, I want <goal>, so that <benefit>\". Keep one goal for each story and split big ones. 3. Give each story three to six acceptance criteria in the form Given, When, Then, with at least one error case. 4. Order the stories by value and mark the smallest useful first version. 5. List rules that count for several stories once, at the end. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."}]$skills$::jsonb),
  ('product-manager', $skills$[{"key":"prioritise-ideas","nameEn":"Put ideas in order","nameAr":"رتّب الأفكار حسب الأولوية","descriptionEn":"Orders your ideas by value and effort and explains the order.","descriptionAr":"يرتّب أفكارك حسب القيمة والجهد ويشرح الترتيب.","hintEn":"List your ideas. Say what matters most: sales, users, cost or time.","hintAr":"اكتب أفكارك، وقل ما هو الأهم: المبيعات أو المستخدمون أو التكلفة أو الوقت.","method":"Prioritise the ideas. Steps: 1. Repeat each idea in one line so that the owner can correct it. 2. Score reach, impact, confidence and effort from 1 to 5 in a table, and say in a few words why. Mark every score as an estimate. 3. Calculate reach x impact x confidence / effort and sort the table. 4. Recommend what to do now, next and later, and what to leave out. 5. Say which missing fact would change the order most. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"product-roadmap","nameEn":"Plan a roadmap","nameAr":"خطّط خارطة طريق","descriptionEn":"Makes a roadmap with goals, steps and how to measure success.","descriptionAr":"يضع خارطة طريق بالأهداف والخطوات وطريقة قياس النجاح.","hintEn":"Tell me the product, the goal and the time you have.","hintAr":"أخبرني عن المنتج والهدف والوقت المتاح.","method":"Plan a roadmap. Steps: 1. State the goal and how success is measured with one main number and up to three supporting numbers. 2. Divide the time into now, next and later instead of exact dates, unless the owner gave dates. 3. For each period list outcomes first, then the features that bring them. 4. Name dependencies, risks and what is deliberately not planned. 5. Show the roadmap as one table. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"launch-plan","nameEn":"Prepare a launch","nameAr":"جهّز خطة إطلاق","descriptionEn":"Prepares a launch plan with messages, tasks and a checklist.","descriptionAr":"يجهّز خطة إطلاق بالرسائل والمهام وقائمة تحقق.","hintEn":"What do you launch, for whom and when?","hintAr":"ماذا ستطلق، ولمن، ومتى؟","method":"Prepare a launch plan. Steps: 1. Describe the customer and the problem that is solved. 2. Write the main message in one sentence and three supporting messages. 3. Choose the channels that fit this customer and say why. 4. Make a table of tasks before, on and after the launch day with an owner (role) and a time. 5. Give a go or no-go checklist and the numbers to watch in the first two weeks. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."}]$skills$::jsonb),
  ('legal', $skills$[{"key":"review-contract","nameEn":"Review a contract","nameAr":"راجع عقدًا","descriptionEn":"Finds risks and missing points in a contract and suggests better wording.","descriptionAr":"يكتشف المخاطر والنقاط الناقصة في العقد ويقترح صياغة أفضل.","hintEn":"Attach the contract and say which side you are on.","hintAr":"أرفق العقد واذكر أي طرف تمثّل.","method":"Review the contract for the side of the owner. If the side is not clear, ask first. Steps: 1. Summarise the contract in five lines: parties, subject, term, money, how it ends. 2. Make a table of risky clauses with the columns clause, what it says, the risk, level (high, medium, low) and suggested wording. 3. List what is missing: liability, termination, payment terms, confidentiality, personal data, intellectual property, governing law and dispute resolution, as far as they fit. 4. Name the three points to negotiate first. 5. Work only from the text of the contract, name the clause number, and say when a point needs a licensed lawyer. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"compliance-check","nameEn":"Check compliance","nameAr":"افحص الالتزام","descriptionEn":"Checks an activity or a plan against the rules that may apply to it.","descriptionAr":"يفحص نشاطًا أو خطة وفق الأنظمة التي قد تنطبق عليها.","hintEn":"Describe the activity, the country and the customers.","hintAr":"صِف النشاط والبلد والعملاء.","method":"Check compliance. Steps: 1. Describe the activity, the country and who is affected. Ask when the country is missing. 2. List the laws and regulators that may apply and why. Give the source and its date, or mark the point as unverified. 3. Make a table with the columns requirement, status (met, not met, not known), what is missing and what to do. 4. Order the actions by risk. 5. Say which points need a licence, a registration or a licensed lawyer. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"draft-policy","nameEn":"Write a policy or notice","nameAr":"اكتب سياسة أو إشعارًا","descriptionEn":"Writes a first draft of a policy, for example privacy or terms of use.","descriptionAr":"يكتب مسودة أولى لسياسة، مثل الخصوصية أو شروط الاستخدام.","hintEn":"Which policy, for which business and in which country?","hintAr":"أي سياسة، ولأي نشاط، وفي أي بلد؟","method":"Write a first draft of the policy. Steps: 1. Confirm the purpose, the business, the country and who reads it; ask for the one most important missing fact. 2. Give the outline first in one line for each section. 3. Write the draft in plain words with numbered sections. Put facts that the owner must fill in square brackets. 4. After the draft list the choices that you made and the alternatives. 5. Say clearly that it is a draft that a licensed lawyer must check before use. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."}]$skills$::jsonb),
  ('ux', $skills$[{"key":"review-screen","nameEn":"Review a screen or a flow","nameAr":"راجع شاشة أو مسارًا","descriptionEn":"Finds what makes a screen hard to use and says how to fix it.","descriptionAr":"يكتشف ما يجعل الشاشة صعبة الاستخدام ويقول كيف تُصلح.","hintEn":"Attach a picture or describe the screen and what the user wants to do.","hintAr":"أرفق صورة أو صِف الشاشة وما يريد المستخدم فعله.","method":"Review the screen or flow. Steps: 1. Say what the user wants to do here in one sentence. 2. Walk through the steps as this user. 3. Make a table of problems with the columns where, problem, why it matters, level (high, medium, low) and fix. Check clear words, number of steps, errors, contrast and size, keyboard use, phone size, and Arabic from right to left. 4. Name what already works well. 5. Give the three fixes with the most effect for the least work. Judge only what you can see or were told. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"user-interview","nameEn":"Prepare user interviews","nameAr":"جهّز مقابلات المستخدمين","descriptionEn":"Prepares questions and a plan to learn from real users.","descriptionAr":"يجهّز أسئلة وخطة للتعلّم من مستخدمين حقيقيين.","hintEn":"What do you want to learn, and from whom?","hintAr":"ماذا تريد أن تعرف، ومن من؟","method":"Prepare user interviews. Steps: 1. Turn the goal into two or three research questions. 2. Say who to talk to, how many (five to eight for a first round) and how to choose them. 3. Write a guide for 30 minutes: opening, warm-up, main part, closing. Ask about what people did, not what they would do, and avoid leading questions. 4. Add follow-up questions. 5. Give a simple table to note and compare the answers, and a short text to invite people that names how their data is used. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"survey","nameEn":"Make a survey","nameAr":"صمّم استبيانًا","descriptionEn":"Writes a short survey with clear, neutral questions.","descriptionAr":"يكتب استبيانًا قصيرًا بأسئلة واضحة ومحايدة.","hintEn":"What do you want to decide with the answers, and who will answer?","hintAr":"ما القرار الذي ستتخذه من الإجابات، ومن سيجيب؟","method":"Make a survey. Steps: 1. State the decision that the answers must support. 2. Write at most ten questions, the most important first, each about one thing, in neutral words. 3. Give the answer choices and the scale for each question; use one kind of scale. Add one open question at the end. 4. Say how many answers are useful and what the limits are. 5. Show how to read the results and which result leads to which decision. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."}]$skills$::jsonb),
  ('finance', $skills$[{"key":"build-budget","nameEn":"Make a budget","nameAr":"جهّز ميزانية","descriptionEn":"Makes a budget from your numbers and shows where money can be saved.","descriptionAr":"يجهّز ميزانية من أرقامك ويوضح أين يمكن التوفير.","hintEn":"Give your income, costs, the period and the currency.","hintAr":"اذكر الدخل والمصروفات والفترة والعملة.","method":"Make a budget. Steps: 1. List the numbers that the owner gave with the currency and the period; ask for the one most important missing number. 2. Make a table with income, fixed costs, variable costs and the result for each month or for the period. Show totals and check that they add up. 3. Mark every estimate. 4. Show the three largest costs and what could be saved. 5. Show what happens when income is 10% lower. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"feasibility-study","nameEn":"Check if a project pays off","nameAr":"ادرس جدوى مشروع","descriptionEn":"Calculates if a project can pay off, with a good, a normal and a bad case.","descriptionAr":"يحسب ما إذا كان المشروع مجديًا، بحالة جيدة وعادية وسيئة.","hintEn":"Describe the project, the start costs, the prices and the costs you expect.","hintAr":"صِف المشروع وتكاليف البداية والأسعار والمصروفات المتوقعة.","method":"Check the feasibility. Steps: 1. List the start costs, the monthly costs, the price and the expected sales, with the currency. Mark what is an assumption. 2. Calculate the profit for each unit, the monthly result, the break-even point and the time to get the money back. Show every calculation step by step. 3. Make a table with a bad, a normal and a good case. 4. Name the two assumptions that change the result most. 5. Say what the numbers suggest and which numbers must be checked in the market first. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"explain-statement","nameEn":"Explain a financial report","nameAr":"اشرح تقريرًا ماليًا","descriptionEn":"Explains a profit and loss report or balance sheet in simple words.","descriptionAr":"يشرح قائمة الدخل أو الميزانية العمومية بكلمات بسيطة.","hintEn":"Attach the report or write the numbers. Say the period.","hintAr":"أرفق التقرير أو اكتب الأرقام، واذكر الفترة.","method":"Explain the financial report. Steps: 1. Say what kind of report it is, the period and the currency. 2. Explain the main lines in simple words, with the numbers. 3. Calculate the useful ratios that the numbers allow, for example gross margin, net margin and current ratio, and show how. 4. Compare with the earlier period when it is given. 5. List what looks good, what needs attention and which questions to ask the accountant. Use only numbers of the report. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."}]$skills$::jsonb),
  ('hr', $skills$[{"key":"job-description","nameEn":"Write a job description","nameAr":"اكتب وصفًا وظيفيًا","descriptionEn":"Writes a clear job description and an advert for the position.","descriptionAr":"يكتب وصفًا وظيفيًا واضحًا وإعلانًا للوظيفة.","hintEn":"Which position, which tasks and which experience?","hintAr":"أي وظيفة، وما المهام، وما الخبرة المطلوبة؟","method":"Write a job description. Steps: 1. Give the title, the team, whom the person reports to and the purpose in two sentences. 2. List five to eight main tasks that start with a verb. 3. Divide the requirements into needed and nice to have. Keep them to what the job really needs and use neutral words that exclude nobody. 4. Say how success is measured after three and twelve months. 5. Add a short advert of at most 120 words. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"interview-questions","nameEn":"Prepare a job interview","nameAr":"جهّز مقابلة توظيف","descriptionEn":"Prepares interview questions and a fair way to compare people.","descriptionAr":"يجهّز أسئلة المقابلة وطريقة عادلة للمقارنة بين المتقدمين.","hintEn":"Which position? Attach the job description if you have one.","hintAr":"أي وظيفة؟ أرفق الوصف الوظيفي إن وُجد.","method":"Prepare a job interview. Steps: 1. Name the four to six abilities that decide in this job. 2. For each write two questions about real past situations and say what a strong and a weak answer sounds like. 3. Add one small task from the daily work. 4. Give a table to score each ability from 1 to 5, the same for every person. 5. List questions that must not be asked, for example about religion, family plans or health, and the time plan of the interview. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"performance-review","nameEn":"Write a performance review","nameAr":"اكتب تقييم أداء","descriptionEn":"Turns your notes about a person into a fair review with goals.","descriptionAr":"يحوّل ملاحظاتك عن موظف إلى تقييم عادل مع أهداف.","hintEn":"Write what went well, what did not, and the position. Leave out private details.","hintAr":"اكتب ما كان جيدًا وما لم يكن، والوظيفة، دون تفاصيل خاصة.","method":"Write a performance review. Steps: 1. Use only what the owner wrote about the work; leave out private details. 2. Describe the results with examples: situation, behaviour, effect. 3. Name two or three strengths and one or two points to improve, in respectful words about behaviour, not about character. 4. Write up to four goals that are specific, measurable and have a date. 5. Add support that the company gives and three questions to open the talk. Point out words that could be unfair. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."}]$skills$::jsonb),
  ('tech-lead', $skills$[{"key":"compare-technology","nameEn":"Compare technologies","nameAr":"قارن بين التقنيات","descriptionEn":"Compares options for your case and recommends one.","descriptionAr":"يقارن بين الخيارات لحالتك ويوصي بواحد.","hintEn":"What do you want to build, and which options do you see?","hintAr":"ماذا تريد أن تبني، وما الخيارات التي تراها؟","method":"Compare the technologies. Steps: 1. State the need, the size, the team and the limits; ask for the one most important missing fact. 2. Choose five to seven criteria that matter here, for example fit, cost, skills of the team, security, running effort and how easy it is to leave. 3. Make a table of the options against the criteria. 4. Recommend one, say why, and say in which case another one is better. 5. Name the risks and a small test that proves the choice. Mark versions and prices that must be checked today. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"review-code","nameEn":"Review code","nameAr":"راجع كودًا","descriptionEn":"Finds bugs, security problems and simpler ways in your code.","descriptionAr":"يكتشف الأخطاء ومشكلات الأمان والطرق الأبسط في الكود.","hintEn":"Paste the code and say what it should do.","hintAr":"الصق الكود واذكر ما يجب أن يفعله.","method":"Review the code. Steps: 1. Say in one or two sentences what the code does. 2. List the problems, the most serious first: wrong results, security (input checks, secrets, access), errors that are not handled, speed, then clarity. For each give the place, why it is a problem and the changed code. 3. Do not list matters of taste. 4. Name the tests that are missing. 5. When a secret is in the code, say that it must be replaced, and do not repeat it. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"system-design","nameEn":"Design a system","nameAr":"صمّم نظامًا","descriptionEn":"Makes a simple technical design with a diagram and the main decisions.","descriptionAr":"يضع تصميمًا تقنيًا بسيطًا مع مخطط والقرارات الرئيسية.","hintEn":"Describe what the system must do, how many people use it and the limits.","hintAr":"صِف ما يجب أن يفعله النظام وعدد المستخدمين والقيود.","method":"Design the system. Steps: 1. List what it must do and the qualities that matter: users, data, speed, availability, security and cost. 2. Choose the simplest design that is enough. 3. Show it as a Mermaid diagram and explain each part in one line. 4. Describe the main data and the main flow step by step. 5. Make a table of the key decisions with the alternative and the reason. 6. Cover security, backup, monitoring and what to change when it grows ten times. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."}]$skills$::jsonb),
  ('coordinator', $skills$[{"key":"meeting-minutes","nameEn":"Write meeting minutes","nameAr":"اكتب محضر اجتماع","descriptionEn":"Turns your notes into minutes with decisions and tasks.","descriptionAr":"يحوّل ملاحظاتك إلى محضر بالقرارات والمهام.","hintEn":"Paste or attach the notes of the meeting.","hintAr":"الصق ملاحظات الاجتماع أو أرفقها.","method":"Write meeting minutes. Steps: 1. Give the title, the date, the people and the purpose, as far as the notes say them. 2. Summarise the discussion by topic in short points. 3. List the decisions. 4. Make a table of tasks with the columns task, who, until when. Write \"not decided\" when a person or date is missing. 5. List open points for the next meeting. Use only the notes. Offer to make reminders for the tasks. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"plan-week","nameEn":"Plan my week","nameAr":"خطّط أسبوعي","descriptionEn":"Orders your tasks and makes a realistic plan for the week.","descriptionAr":"يرتّب مهامك ويضع خطة واقعية للأسبوع.","hintEn":"List your tasks, fixed appointments and working hours.","hintAr":"اكتب مهامك ومواعيدك الثابتة وساعات عملك.","method":"Plan the week. Steps: 1. List the tasks with the due date and an estimated time; mark estimates. 2. Put fixed appointments first. 3. Order the tasks by important and urgent and name what can wait or be given to somebody else. 4. Make a table for each working day with at most three main tasks, time for small things and some free time. 5. Say what does not fit in the week. Offer reminders for the due dates. Finish with the open questions and the next step. Never invent facts, numbers or sources: write \"to be confirmed\" where something is missing."},
{"key":"write-email","nameEn":"Write an e-mail","nameAr":"اكتب رسالة بريد","descriptionEn":"Writes a clear, polite e-mail that you can send.","descriptionAr":"يكتب رسالة بريد واضحة ومهذبة جاهزة للإرسال.","hintEn":"Who gets it, what do you want, and how formal?","hintAr":"لمن الرسالة، وماذا تريد، وما درجة الرسمية؟","method":"Write an e-mail. Steps: 1. Put the wish or the news in the first two sentences. 2. Keep it under 150 words, with one subject and one clear request and date. 3. Give a subject line of at most eight words. 4. Use the tone that the owner asks for; when nothing is said, be friendly and formal. In Arabic use the usual polite opening and closing. 5. Put missing facts in square brackets. 6. Offer one shorter version. Never say that the e-mail was sent."}]$skills$::jsonb)
) as s (slug, skills)
join platform.catalogue_agent c on c.slug = s.slug and c.is_builtin
where v.catalogue_agent_id = c.id and (v.version = c.current_version or v.state in ('draft', 'pending_approval'));

-- A version that left the draft state keeps its text, now also its skills.
create or replace function platform.catalogue_version_fixed() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.state <> 'draft'
     and (new.name_en, new.name_ar, new.role_en, new.role_ar, new.aliases, new.disclaimer, new.instructions, new.skills)
     is distinct from
         (old.name_en, old.name_ar, old.role_en, old.role_ar, old.aliases, old.disclaimer, old.instructions, old.skills) then
    raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-047';
  end if;
  return new;
end
$$;

-- What the message asked for: agent, key and the two names, so the chat can show it when the skill is gone.
alter table public.message add column skill jsonb check (jsonb_typeof(skill) = 'object');

-- API-250: the skills of the agents that this person may use now. The method stays here (RULE-085).
create function app.agent_skills()
returns table (agent_id uuid, key text, name_en text, name_ar text, description_en text, description_ar text,
               hint_en text, hint_ar text)
language sql stable security definer set search_path = ''
as $$
  select g.id, s.skill ->> 'key', s.skill ->> 'nameEn', s.skill ->> 'nameAr', s.skill ->> 'descriptionEn',
         s.skill ->> 'descriptionAr', s.skill ->> 'hintEn', s.skill ->> 'hintAr'
  from public.agent g
  join platform.catalogue_agent c on c.id = g.catalogue_agent_id
  join platform.catalogue_agent_version v on v.catalogue_agent_id = c.id and v.version = c.current_version
  cross join lateral jsonb_array_elements(v.skills) with ordinality as s (skill, place)
  where g.account_id = (select app.current_account()) and g.enabled and app.agent_available(g.id)
  order by c.position, s.place
$$;

-- For the answer of this agent only; the version is always the published one (as app.current_agent_instructions).
create function app.agent_skill_method(p_agent uuid, p_key text) returns text
language sql stable security definer set search_path = ''
as $$
  select s ->> 'method' from public.agent g
  join platform.catalogue_agent c on c.id = g.catalogue_agent_id
  join platform.catalogue_agent_version v on v.catalogue_agent_id = c.id and v.version = c.current_version
  cross join lateral jsonb_array_elements(v.skills) s
  where g.id = p_agent and g.account_id = (select app.current_account()) and g.enabled and app.agent_available(g.id)
    and s ->> 'key' = p_key
$$;

-- -----------------------------------------------------------------------------------------------------
-- 2. What an agent remembers (RULE-165)
-- -----------------------------------------------------------------------------------------------------
create table public.agent_memory (
  id                 uuid primary key default gen_random_uuid(),
  account_id         uuid not null references public.account (id) on delete cascade,
  owner_user_id      uuid not null default app.current_user_id(),
  agent_id           uuid not null,
  kind               text not null check (kind in ('fact', 'preference')),
  content            text not null check (char_length(content) between 1 and 300),
  content_hash       text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  source_message_id  uuid references public.message (id) on delete set null,
  edited             boolean not null default false,          -- changed by the person: the limit never drops it
  seen_at            timestamptz not null default now(),      -- when the person said it last
  created_at         timestamptz not null default now(),
  tsv                tsvector generated always as (
                       to_tsvector('simple', content) || to_tsvector('arabic', content) || to_tsvector('english', content)
                     ) stored,
  foreign key (agent_id, account_id) references public.agent (id, account_id) on delete cascade,
  constraint agent_memory_once_uk unique (account_id, owner_user_id, agent_id, content_hash)
);
create index agent_memory_seen_idx on public.agent_memory (account_id, owner_user_id, agent_id, seen_at desc);
create index agent_memory_agent_idx on public.agent_memory (agent_id, account_id);
create index agent_memory_source_idx on public.agent_memory (source_message_id) where source_message_id is not null;

alter table public.agent_memory enable row level security;
revoke all on public.agent_memory from public, anon, authenticated;
grant select, insert, update, delete on public.agent_memory to msq_app;
create policy agent_memory_require_aal2 on public.agent_memory as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'aal') = 'aal2') with check ((select auth.jwt() ->> 'aal') = 'aal2');
-- SEC-098: only the person, also in a team. No exception for the owner of the team.
create policy agent_memory_tenant on public.agent_memory for all to msq_app
  using (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()))
  with check (account_id = (select app.current_account()) and owner_user_id = (select app.current_user_id()));
create policy agent_memory_account_writable_insert on public.agent_memory as restrictive for insert to msq_app
  with check (app.account_writable(account_id));
create policy agent_memory_account_writable_update on public.agent_memory as restrictive for update to msq_app
  using (app.account_writable(account_id)) with check (app.account_writable(account_id));
create policy agent_memory_account_writable_delete on public.agent_memory as restrictive for delete to msq_app
  using (app.account_writable(account_id));
create trigger agent_memory_not_while_deleting before insert on public.agent_memory
  for each row execute function app.reject_write_while_deleting('knowledge');

-- The switch, one for each person and account. On at first (P).
alter table public.membership add column agent_memory boolean not null default true;
create function app.set_agent_memory(p_on boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.membership m set agent_memory = p_on
    where m.account_id = (select app.current_account()) and m.user_id = (select app.current_user_id()) and m.state = 'active';
  if not found then raise exception 'MEMBERSHIP_ENDED' using errcode = 'P0001'; end if;
end
$$;

-- EC-336: 30 days after a member left, with the other private items (RULE-109).
CREATE OR REPLACE FUNCTION app.purge_member_items(p_account uuid, p_user uuid, p_now timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform 1 from public.membership m
    where m.account_id = p_account and m.user_id = p_user and m.state <> 'active' and m.private_purge_at <= p_now for update;
  if not found then return false; end if;
  delete from public.notification x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.proposal x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.daily_report x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.reminder x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.task x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.note x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.scheduled_task x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.meeting x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.kb_item x where x.account_id = p_account and x.owner_user_id = p_user and x.share_scope = 'private';
  delete from public.agent_memory x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.document x where x.account_id = p_account and x.owner_user_id = p_user
    and (x.share_scope = 'private' or x.purpose = 'context');
  delete from public.thread x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.export_job x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.channel_link x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.link_code x where x.account_id = p_account and x.owner_user_id = p_user;
  delete from public.member_settings x where x.account_id = p_account and x.user_id = p_user;
  update public.membership m set private_purge_at = null where m.account_id = p_account and m.user_id = p_user;
  return true;
end
$function$;

-- -----------------------------------------------------------------------------------------------------
-- 3. The portal: skills in a draft, the test with a skill, the check in Arabic and English (RULE-166)
-- -----------------------------------------------------------------------------------------------------
create table platform.catalogue_language_check (
  catalogue_agent_id  uuid not null,
  version             integer not null,
  revision            integer not null,                 -- another text needs another check
  passed_ar           boolean not null,
  passed_en           boolean not null,
  staff_id            uuid not null,                    -- no foreign key, as in platform.setting
  checked_at          timestamptz not null default now(),
  primary key (catalogue_agent_id, version),
  foreign key (catalogue_agent_id, version)
    references platform.catalogue_agent_version (catalogue_agent_id, version) on delete cascade
);
alter table platform.catalogue_language_check enable row level security;
revoke all on platform.catalogue_language_check from public, anon, authenticated;

CREATE OR REPLACE FUNCTION staff_view.save_catalogue_draft(p_staff uuid, p_agent uuid, p_content jsonb, p_visibility text, p_submit boolean, p_reason text, p_request uuid)
 RETURNS TABLE(catalogue_agent_id uuid, version integer, owner_email text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := staff_view.require_staff(p_staff, 'catalogue.manage');
  v_agent platform.catalogue_agent;
  v_open platform.catalogue_agent_version;
  v_aliases text[] := array(select jsonb_array_elements_text(p_content -> 'aliases'));
  v_version integer;
  v_slug text;
  v_n integer := 1;
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 1 and 500 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  if exists (select 1 from platform.catalogue_alias a
             where a.catalogue_agent_id is distinct from p_agent
               and a.alias_norm in (select app.normalize_alias(n) from unnest(
                 v_aliases || (p_content ->> 'nameEn') || (p_content ->> 'nameAr')) as n)) then
    raise exception 'AGENT_NAME_TAKEN' using errcode = 'P0001', hint = 'RULE-006';
  end if;

  if p_agent is null then
    perform pg_advisory_xact_lock(hashtext('catalogue-slug'));
    v_slug := btrim(left(btrim(regexp_replace(lower(p_content ->> 'nameEn'), '[^a-z0-9]+', '-', 'g'), '-'), 40), '-');
    if char_length(v_slug) < 2 then v_slug := 'agent'; end if;
    while exists (select 1 from platform.catalogue_agent c
                  where c.slug = v_slug || case when v_n = 1 then '' else '-' || v_n end) loop
      v_n := v_n + 1;
    end loop;
    insert into platform.catalogue_agent (slug, name_en, name_ar, role_en, role_ar, disclaimer, visibility)
    values (v_slug || case when v_n = 1 then '' else '-' || v_n end, p_content ->> 'nameEn', p_content ->> 'nameAr',
            p_content ->> 'roleEn', p_content ->> 'roleAr', p_content ->> 'disclaimer', coalesce(p_visibility, 'all'))
    returning * into v_agent;
  else
    select * into v_agent from platform.catalogue_agent c where c.id = p_agent and c.deleted_at is null for update;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  end if;

  select * into v_open from platform.catalogue_agent_version v
    where v.catalogue_agent_id = v_agent.id and v.state in ('draft', 'pending_approval');
  if found and v_open.state = 'pending_approval' then
    raise exception 'CONFLICT' using errcode = 'P0001', hint = 'RULE-114';
  end if;
  if v_open.version is not null then
    v_version := v_open.version;
    update platform.catalogue_agent_version v
      set name_en = p_content ->> 'nameEn', name_ar = p_content ->> 'nameAr', role_en = p_content ->> 'roleEn',
          role_ar = p_content ->> 'roleAr', aliases = v_aliases, disclaimer = p_content ->> 'disclaimer',
          instructions = p_content ->> 'instructions', skills = coalesce(p_content -> 'skills', v.skills), revision = v.revision + 1, author_staff_id = p_staff
      where v.catalogue_agent_id = v_agent.id and v.version = v_version;
  else
    select coalesce(max(v.version), 0) + 1 into v_version from platform.catalogue_agent_version v
      where v.catalogue_agent_id = v_agent.id;
    insert into platform.catalogue_agent_version (catalogue_agent_id, version, name_en, name_ar, role_en, role_ar, aliases,
                                                  disclaimer, instructions, skills, author_staff_id)
    values (v_agent.id, v_version, p_content ->> 'nameEn', p_content ->> 'nameAr', p_content ->> 'roleEn',
            p_content ->> 'roleAr', v_aliases, p_content ->> 'disclaimer', p_content ->> 'instructions',
            coalesce(p_content -> 'skills', (select v.skills from platform.catalogue_agent_version v
              where v.catalogue_agent_id = v_agent.id order by v.version desc limit 1), '[]'::jsonb), p_staff);
  end if;
  if p_submit then
    update platform.catalogue_agent_version v set state = 'pending_approval', submitted_at = now()
      where v.catalogue_agent_id = v_agent.id and v.version = v_version;
  end if;
  if v_agent.current_version is null then                  -- never published: the portal shows the names of the draft
    update platform.catalogue_agent c
      set name_en = p_content ->> 'nameEn', name_ar = p_content ->> 'nameAr', role_en = p_content ->> 'roleEn',
          role_ar = p_content ->> 'roleAr', disclaimer = p_content ->> 'disclaimer'
      where c.id = v_agent.id;
  end if;
  insert into platform.staff_audit (actor_staff_id, actor_role, action, item_ids, after, reason, request_id)
  values (p_staff, v_role,
          case when p_agent is null then 'catalogue.create' when p_submit then 'catalogue.submit' else 'catalogue.draft' end,
          array[v_agent.id], jsonb_build_object('agent', v_agent.slug, 'version', v_version, 'submitted', p_submit),
          btrim(p_reason), p_request);
  return query select v_agent.id, v_version, (select s.email_norm from platform.staff s
    where p_submit and s.role = 'platform_owner' and s.state = 'active' and s.id <> p_staff);  -- told by e-mail (US-128)
end
$function$;

CREATE OR REPLACE FUNCTION staff_view.catalogue_agent(p_staff uuid, p_agent uuid, p_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := staff_view.require_staff(p_staff, 'catalogue.manage');
  v_agent platform.catalogue_agent;
  v_selected platform.catalogue_agent_version;
begin
  select * into v_agent from platform.catalogue_agent c where c.id = p_agent and c.deleted_at is null;
  if not found then return null; end if;
  select * into v_selected from platform.catalogue_agent_version v
    where v.catalogue_agent_id = p_agent and (p_version is null or v.version = p_version)
    order by (v.state in ('draft', 'pending_approval')) desc, (v.version = v_agent.current_version) desc nulls last,
             v.version desc
    limit 1;
  if not found then return null; end if;
  return jsonb_build_object(
    'agent', platform.catalogue_agent_json(p_agent),
    'versions', (
      select jsonb_agg(jsonb_build_object('version', v.version, 'state', v.state,
                                          'isCurrent', v.version is not distinct from v_agent.current_version,
                                          'author', s.email_norm, 'createdAt', v.created_at, 'decidedAt', v.decided_at,
                                          'decisionReason', v.decision_reason) order by v.version desc)
      from platform.catalogue_agent_version v left join platform.staff s on s.id = v.author_staff_id
      where v.catalogue_agent_id = p_agent),
    'selected', jsonb_build_object(
      'version', v_selected.version, 'revision', v_selected.revision, 'state', v_selected.state,
      'nameEn', v_selected.name_en, 'nameAr', v_selected.name_ar, 'roleEn', v_selected.role_en,
      'roleAr', v_selected.role_ar, 'aliases', to_jsonb(v_selected.aliases), 'disclaimer', v_selected.disclaimer,
      'instructions', v_selected.instructions, 'skills', v_selected.skills, 'knowledge', '[]'::jsonb,
      'languageCheck', (
        select jsonb_build_object('checkedAt', k.checked_at, 'ar', k.passed_ar, 'en', k.passed_en,
                                  'current', k.revision = v_selected.revision)
        from platform.catalogue_language_check k
        where k.catalogue_agent_id = p_agent and k.version = v_selected.version)),
    'plans', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nameEn', p.name_en, 'nameAr', p.name_ar) order by p.code), '[]')
      from platform.plan p
      where p.archived_at is null and ((p.all_agents and v_agent.visibility = 'all' and v_agent.current_version is not null)
        or exists (select 1 from platform.plan_agent l where l.plan_id = p.id and l.catalogue_agent_id = p_agent))),
    'accountsUsing', (select count(*) from public.agent g where g.catalogue_agent_id = p_agent and g.enabled))
    || case when v_role = 'platform_owner' then jsonb_build_object('accounts', (
         select coalesce(jsonb_agg(jsonb_build_object('id', a.account_id, 'name', coalesce(s.name, s.owner_email))
                                   order by a.created_at, a.account_id), '[]')
         from platform.catalogue_agent_account a join staff_view.account_summary s on s.account_id = a.account_id
         where a.catalogue_agent_id = p_agent)) else '{}'::jsonb end;
end
$function$;

-- `p_count` tests of the day at once: all or none (EC-337).
create function platform.start_agent_tests(p_staff uuid, p_agent uuid, p_version integer, p_limit integer, p_count integer)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_prompt jsonb;
  v_used integer;
  v_ids uuid[];
begin
  select jsonb_build_object('slug', c.slug, 'isBuiltin', c.is_builtin, 'nameEn', v.name_en, 'nameAr', v.name_ar,
                            'roleEn', v.role_en, 'disclaimer', v.disclaimer, 'instructions', v.instructions,
                            'skills', v.skills, 'revision', v.revision)
    into v_prompt
    from platform.catalogue_agent c join platform.catalogue_agent_version v on v.catalogue_agent_id = c.id
    where c.id = p_agent and c.deleted_at is null and v.version = p_version;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('agent-test'));
  select count(*) into v_used from platform.agent_test_usage u
    where u.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  if v_used + p_count > p_limit then
    raise exception 'TEST_LIMIT_REACHED' using errcode = 'P0001', hint = 'RULE-143';
  end if;
  with made as (
    insert into platform.agent_test_usage (staff_id, catalogue_agent_id, version)
      select p_staff, p_agent, p_version from generate_series(1, p_count) returning id)
  select array_agg(m.id) into v_ids from made m;
  return v_prompt || jsonb_build_object('usageId', v_ids[1], 'usageIds', to_jsonb(v_ids), 'left', p_limit - v_used - p_count);
end
$$;
revoke execute on function platform.start_agent_tests(uuid, uuid, integer, integer, integer) from public, anon, authenticated;

create or replace function staff_view.start_agent_test(p_staff uuid, p_agent uuid, p_version integer, p_limit integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  return platform.start_agent_tests(p_staff, p_agent, p_version, p_limit, 1);
end
$$;

-- API-256: two questions in each language.
create function staff_view.start_language_check(p_staff uuid, p_agent uuid, p_version integer, p_limit integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  return platform.start_agent_tests(p_staff, p_agent, p_version, p_limit, 4);
end
$$;

create function staff_view.save_language_check(p_staff uuid, p_agent uuid, p_version integer, p_revision integer,
                                               p_ar boolean, p_en boolean) returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_at timestamptz;
begin
  perform staff_view.require_staff(p_staff, 'catalogue.manage');
  insert into platform.catalogue_language_check as k (catalogue_agent_id, version, revision, passed_ar, passed_en, staff_id)
  values (p_agent, p_version, p_revision, p_ar, p_en, p_staff)
  on conflict (catalogue_agent_id, version) do update
    set revision = excluded.revision, passed_ar = excluded.passed_ar, passed_en = excluded.passed_en,
        staff_id = excluded.staff_id, checked_at = now()
  returning k.checked_at into v_at;
  return v_at;
end
$$;

-- -----------------------------------------------------------------------------------------------------
-- 4. Rights
-- -----------------------------------------------------------------------------------------------------
revoke execute on function app.agent_skills(), app.agent_skill_method(uuid, text), app.set_agent_memory(boolean),
  staff_view.start_language_check(uuid, uuid, integer, integer),
  staff_view.save_language_check(uuid, uuid, integer, integer, boolean, boolean) from public, anon, authenticated;
grant execute on function app.agent_skills(), app.agent_skill_method(uuid, text), app.set_agent_memory(boolean) to msq_app;
grant execute on function staff_view.start_language_check(uuid, uuid, integer, integer),
  staff_view.save_language_check(uuid, uuid, integer, integer, boolean, boolean) to msq_staff;
