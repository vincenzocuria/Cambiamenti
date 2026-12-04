-- Cedolini dei collaboratori (co.co.co.) legati ai corsi.
-- Un cedolino è un compenso erogato (course_payments, direction 'out'): amount = lordo
-- (totale competenze), più netto, ritenute, mese di competenza e il file del cedolino.

-- Nuova categoria di documento: cedolino
alter table public.documents drop constraint if exists documents_category_check;
alter table public.documents add constraint documents_category_check
  check (
    category in (
      'identity', 'module', 'appointment', 'curriculum', 'certificate', 'other', 'generated',
      'report', 'declaration', 'payslip'
    )
  );
alter table public.document_templates drop constraint if exists document_templates_default_category_check;
alter table public.document_templates add constraint document_templates_default_category_check
  check (
    default_category in (
      'identity', 'module', 'appointment', 'curriculum', 'certificate', 'other', 'generated',
      'report', 'declaration', 'payslip'
    )
  );

-- Dati del cedolino sul compenso erogato
alter table public.course_payments add column if not exists period date;
alter table public.course_payments add column if not exists payslip_label text not null default '';
alter table public.course_payments add column if not exists net_amount numeric(12, 2);
alter table public.course_payments add column if not exists irpef numeric(12, 2);
alter table public.course_payments add column if not exists social_security numeric(12, 2);
alter table public.course_payments add column if not exists inail numeric(12, 2);
alter table public.course_payments add column if not exists document_id uuid
  references public.documents (id) on delete set null;
alter table public.course_payments add column if not exists contract_id uuid
  references public.collaboration_contracts (id) on delete set null;
create index if not exists course_payments_document_idx on public.course_payments (document_id);
