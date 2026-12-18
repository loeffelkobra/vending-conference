-- Vending Summit 2027: Bestellungen und Tickets
-- Zugriff nur serverseitig (Service-Role-Key in Vercel). RLS ist an, es gibt bewusst keine Policies.

create table if not exists public.vs27_orders (
  order_no        text primary key,
  session_id      text unique,
  livemode        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  first_name      text,
  last_name       text,
  email           text,
  phone           text,
  company         text,
  ticket_type     text,              -- basic | vip
  qty             integer not null default 1,
  upsell_qty      integer not null default 0,
  hotel_rooms     integer not null default 0,
  pay_method      text,              -- Anzeige, z. B. "Visa •••• 4242", "Überweisung"
  payment_status  text,              -- Stripe: paid | unpaid
  paid_manually   boolean not null default false,  -- im Admin als bezahlt markiert
  paid_at         timestamptz,
  amount_total    integer not null default 0,      -- Cent, brutto, Erstbestellung
  upsell_total    integer not null default 0,      -- Cent, brutto, Nachkauf
  upsell_status   text,                            -- open / declined / pending (Überweisung offen) / paid
  promo_code      text,                            -- verwendeter Rabattcode
  discount_total  integer not null default 0,      -- Cent, netto, Rabatt durch Code
  ref             text
);

create table if not exists public.vs27_tickets (
  code           text primary key,   -- steht im QR-Code
  order_no       text not null references public.vs27_orders(order_no) on delete cascade,
  idx            integer not null,
  name           text,
  email          text,
  ticket_type    text,
  is_upsell      boolean not null default false,
  created_at     timestamptz not null default now(),
  checked_in_at  timestamptz
);

create index if not exists vs27_tickets_order_idx on public.vs27_tickets(order_no);
create index if not exists vs27_orders_created_idx on public.vs27_orders(created_at desc);

alter table public.vs27_orders  enable row level security;
alter table public.vs27_tickets enable row level security;

-- Nachträglich ergänzt (idempotent):
alter table public.vs27_orders add column if not exists upsell_status text, add column if not exists promo_code text, add column if not exists discount_total integer not null default 0;

-- Dieses Projekt gibt neuen Tabellen standardmäßig keine Rechte für die API-Rollen.
-- Nur der Server (service_role) darf lesen und schreiben; anon/authenticated bekommen nichts.
grant select, insert, update, delete on table public.vs27_orders, public.vs27_tickets to service_role;

-- Import aus anderen Shops (z. B. Ablefy): Herkunft + ID dort, verhindert Doppel-Import
alter table public.vs27_orders add column if not exists source text, add column if not exists external_id text;
create unique index if not exists vs27_orders_source_ext_uidx on public.vs27_orders(source, external_id);

-- Bestellungen ohne Stripe (Überweisung aufs Firmenkonto, 0-€-Gutschein), Storno/Löschen im Admin
alter table public.vs27_orders
  add column if not exists access_token   text,              -- Zugang zur Danke-Seite (?o=...)
  add column if not exists status         text not null default 'active',  -- active | cancelled
  add column if not exists cancelled_at   timestamptz,
  add column if not exists deleted_at     timestamptz,       -- im Admin gelöscht (ausgeblendet, Tickets ungültig)
  add column if not exists vat_id         text,
  add column if not exists street         text,
  add column if not exists zip            text,
  add column if not exists city           text,
  add column if not exists country        text,
  add column if not exists net_ticket     integer,           -- Cent, netto vor Rabatt
  add column if not exists net_hotel      integer,
  add column if not exists vat_ticket     integer,           -- Cent, MwSt. nach Rabatt
  add column if not exists vat_hotel      integer,
  add column if not exists ref_code       text,              -- eigener Empfehlungscode
  add column if not exists invoice_id     text,              -- Stripe-Rechnung nach Zahlungseingang (Überweisung)
  add column if not exists invoice_url    text,
  add column if not exists invoice_pdf    text,
  add column if not exists invoice_number text;
/* Ticket-Mail genau einmal: wer die Spalte zuerst setzt (Webhook oder Danke-Seite), verschickt */
alter table public.vs27_orders add column if not exists tickets_sent_at timestamptz;
create unique index if not exists vs27_orders_access_token_uidx on public.vs27_orders(access_token);
-- payment_status: paid | unpaid (Stripe) | pending (Überweisung, im Admin "Prüfen")
alter table public.vs27_tickets add column if not exists cancelled_at timestamptz;
