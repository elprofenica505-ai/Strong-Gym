-- 00103: amplía el conocimiento del asistente ARM a ~10 preguntas por
-- idioma. Aditiva e idempotente: no toca datos existentes ni migraciones
-- anteriores (00101 sigue siendo la fuente histórica). Cada inserción se
-- guarda si no existe la pregunta, así se puede aplicar sin dobles.

begin;
set local lock_timeout = '5s';

-- ------------------------------------------------- idioma español (5 nuevas)
do $$
begin
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Cómo me anotaro para una clase?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Cómo me anotaro para una clase?',
            'anotaro registro inscribirse apuntarme como me apunto',
            'Agenda tu clase por WhatsApp o completá el formulario de la portada. Te confirmamos el día, la hora y el lugar para tu primera clase gratuita.',
            60);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Qué debo llevar a la clase?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Qué debo llevar a la clase?',
            'que llevar traje ropa zapatos toalla agua',
            'Ropa cómoda para moverte, zapatos deportivos, toalla y agua. Para boxeo lleva guantes; si no tienes, te prestamos los primeros días.',
            70);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Tienen entrenadores o profes?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Tienen entrenadores o profes?',
            'entrenadores profes trainers coaches instructor',
            'Sí: un equipo de entrenadores certificados en boxeo, bailoterapia y pesas, que te guían en cada clase y tu rutina.',
            80);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Cómo puedo pagar?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Cómo puedo pagar?',
            'pagar pago metodo forma manera paga',
            'Aceptamos transferencia, efectivo y tarjeta. Te coordinamos el pago por WhatsApp según el plan que elijas.',
            90);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'es' and question = '¿Cómo contacto por WhatsApp?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('es', '¿Cómo contacto por WhatsApp?',
            'whatsapp contacto llamar telefono mensaje',
            'Escríbele por WhatsApp al equipo de Strong Gym: te responden enseguida para aclarar horarios, precios y reservar tu clase.',
            100);
  end if;
end $$;

-- ------------------------------------------------- idioma inglés (5 nuevas)
do $$
begin
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'How do I sign up for a class?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'How do I sign up for a class?',
            'sign up register enroll how join book',
            'Book your class on WhatsApp or fill in the homepage form. We confirm the day, time and place for your free first class.',
            60);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'What should I bring to class?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'What should I bring to class?',
            'bring what wear clothes shoes towel water',
            'Comfortable clothes to move in, sports shoes, a towel and water. For boxing, bring gloves; if you do not have any, we lend them for the first days.',
            70);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'Do you have trainers?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'Do you have trainers?',
            'trainers coaches instructors',
            'Yes: a team of certified trainers in boxing, dance cardio and weights who guide you in every class and your routine.',
            80);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'How can I pay?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'How can I pay?',
            'pay payment method',
            'We accept transfer, cash and card. We arrange the payment on WhatsApp according to the plan you choose.',
            90);
  end if;
  if not exists (
    select 1 from public.arm_knowledge
    where locale = 'en' and question = 'How do I contact you on WhatsApp?'
  ) then
    insert into public.arm_knowledge (locale, question, keywords, answer, sort)
    values ('en', 'How do I contact you on WhatsApp?',
            'whatsapp contact call message',
            'Message the Strong Gym team on WhatsApp: they reply right away to clarify hours, prices and book your class.',
            100);
  end if;
end $$;

commit;
